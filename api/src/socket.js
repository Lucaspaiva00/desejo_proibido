// src/socket.js
import { maskContacts } from "./utils/antiContato.js";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma.js";
import { settleVideoCall } from "./services/videoBilling.js";
import { creatorCanBroadcast } from "./utils/creator.js";


function getUserIdFromToken(token) {
  try {
    if (!token) return null;
    const secret = process.env.JWT_SECRET;
    if (!secret) return null;

    const decoded = jwt.verify(token, secret);
    const id = decoded?.id || decoded?.userId || decoded?.sub;
    return id ? String(id) : null;
  } catch {
    return null;
  }
}

export function registerSockets(io) {
  // ============================
  // Helpers internos (_dp)
  // ============================
  const userSockets = new Map();   // userId -> Set(socketId)
  const connectedParticipants = new Map();
  const billingTimers = new Map(); // sessaoId -> intervalId
  const liveHosts = new Map();      // liveId -> Set(socketId)
  const liveViewers = new Map();    // liveId -> Set(socketId)

  // ✅ PRESENÇA (online/offline real)
  const onlineUsers = new Map();   // userId -> { online: true, lastSeen: Date, updatedAt: ms }
  const PRESENCE_TIMEOUT_MS = Number(process.env.PRESENCE_TIMEOUT_MS || 30000);

  function nowISO() {
    return new Date().toISOString();
  }

  function markOnline(userId) {
    const key = String(userId);
    onlineUsers.set(key, { online: true, lastSeen: null, updatedAt: Date.now() });

    io.emit("presence:update", { userId: key, online: true, at: nowISO() });
  }

  function markOfflineIfNoSockets(userId) {
    const key = String(userId);
    const set = userSockets.get(key);

    // só marca offline se não tem mais nenhum socket conectado
    if (set && set.size > 0) return;

    onlineUsers.set(key, { online: false, lastSeen: new Date(), updatedAt: Date.now() });

    io.emit("presence:update", { userId: key, online: false, at: nowISO() });
  }

  function presenceSnapshot(userIds = []) {
    const out = [];
    for (const id of userIds) {
      const key = String(id);
      const p = onlineUsers.get(key);
      out.push({
        userId: key,
        online: !!p?.online,
        lastSeen: p?.lastSeen ? new Date(p.lastSeen).toISOString() : null,
      });
    }
    return out;
  }

  function addUserSocket(userId, socketId) {
    const key = String(userId);
    if (!userSockets.has(key)) userSockets.set(key, new Set());
    userSockets.get(key).add(socketId);

    // ✅ marcou online
    markOnline(key);
  }

  function removeUserSocket(userId, socketId) {
    const key = String(userId);
    const set = userSockets.get(key);
    if (!set) return;
    set.delete(socketId);
    if (set.size === 0) userSockets.delete(key);

    // ✅ marca offline (se realmente ficou sem sockets)
    markOfflineIfNoSockets(key);
  }

  function emitToUser(userId, event, payload) {
    const key = String(userId);
    const set = userSockets.get(key);
    if (!set) return;
    for (const sid of set) {
      io.to(sid).emit(event, payload);
    }
  }

  function stopBillingTimer(id) {
    const timer = billingTimers.get(String(id));
    if (timer) clearInterval(timer);
    billingTimers.delete(String(id));
  }
  async function finalizeSession(id, motivo = "FINALIZADA") {
    stopBillingTimer(id);
    connectedParticipants.delete(String(id));
    const result = await settleVideoCall(prisma, String(id), true);
    const session = result.session;
    if (!result.changed) return;
    for (const uid of [session.usuarioId, session.alvoId]) emitToUser(uid, "call:ended", { sessaoId: session.id, motivo });
    if (result.balance !== undefined) emitToUser(session.usuarioId, "wallet:update", { saldoCreditos: result.balance });
  }
  function startBillingTimer(id) {
    if (billingTimers.has(String(id))) return;
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const result = await settleVideoCall(prisma, String(id));
        if (result.balance !== undefined) emitToUser(result.session.usuarioId, "wallet:update", { saldoCreditos: result.balance });
        if (result.ended) {
          stopBillingTimer(id);
          connectedParticipants.delete(String(id));
          for (const uid of [result.session.usuarioId, result.session.alvoId]) emitToUser(uid, "call:ended", { sessaoId: String(id), motivo: "SALDO_INSUFICIENTE" });
        } else if (!result.changed) stopBillingTimer(id);
      } catch (error) { console.error("Erro na cobrança da chamada", error?.code || error?.message); }
      finally { busy = false; }
    }, 1000);
    timer.unref?.();
    billingTimers.set(String(id), timer);
  }
  async function authorizedCall(socket, payload) {
    if (!socket.data.authenticated || !payload?.sessaoId) return null;
    const session = await prisma.sessaoLigacao.findUnique({ where: { id: String(payload.sessaoId) } });
    if (!session || session.tipo !== "VIDEO" || ![session.usuarioId, session.alvoId].includes(socket.data.userId)) return null;
    if (payload.roomId && payload.roomId !== session.roomId) return null;
    return session;
  }


  // ============================
  // Live rooms / WebRTC 1:N
  // ============================
  function liveRoom(liveId) {
    return `live:${liveId}`;
  }

  function mapAdd(map, liveId, socketId) {
    const key = String(liveId);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(socketId);
  }

  function mapDelete(map, liveId, socketId) {
    const key = String(liveId);
    const set = map.get(key);
    if (!set) return;
    set.delete(socketId);
    if (set.size === 0) map.delete(key);
  }

  function inMap(map, liveId, socketId) {
    return !!map.get(String(liveId))?.has(socketId);
  }

  function livePeersCanSignal(liveId, fromSocketId, toSocketId) {
    const hostToViewer = inMap(liveHosts, liveId, fromSocketId) && inMap(liveViewers, liveId, toSocketId);
    const viewerToHost = inMap(liveViewers, liveId, fromSocketId) && inMap(liveHosts, liveId, toSocketId);
    return hostToViewer || viewerToHost;
  }

  async function viewerCount(liveId) {
    return prisma.liveViewer.count({ where: { liveId: String(liveId), saiuEm: null } });
  }

  // expõe helpers pro controller usar
  io._dp = {
    emitToUser,
    startBillingTimer,
    finalizeSession,
    stopBillingTimer,

    // ✅ presence helpers (se quiser usar em controller depois)
    presenceSnapshot,
  };

  // ============================
  // Presence cleanup (timeout)
  // ============================
  setInterval(() => {
    const now = Date.now();
    for (const [uid, p] of onlineUsers.entries()) {
      if (!p?.online) continue;

      // se está online, mas não tem sockets, corrige
      const set = userSockets.get(uid);
      if (!set || set.size === 0) {
        markOfflineIfNoSockets(uid);
        continue;
      }

      // se está online mas sem ping muito tempo, derruba (protege mobile/aba dormindo)
      const age = now - (p.updatedAt || now);
      if (age > PRESENCE_TIMEOUT_MS) {
        // mantém como online se ainda existe socket (pq socket vivo), senão offline
        if (!set || set.size === 0) markOfflineIfNoSockets(uid);
      }
    }
  }, Math.max(5000, Math.floor(PRESENCE_TIMEOUT_MS / 2))).unref?.();

  const bootTime = new Date();
  prisma.sessaoLigacao.updateMany({ where: { tipo: "VIDEO", status: { in: ["TOCANDO", "ATIVA"] }, iniciadoEm: { lt: bootTime } }, data: { status: "FINALIZADA", finalizadoEm: bootTime } }).catch(() => {});
  const expiry = setInterval(async () => {
    try {
      const expired = await prisma.sessaoLigacao.findMany({ where: { tipo: "VIDEO", OR: [
        { status: "TOCANDO", iniciadoEm: { lt: new Date(Date.now() - 45000) } },
        { status: "ATIVA", conectouEm: null, aceitouEm: { lt: new Date(Date.now() - 30000) } },
      ] }, select: { id: true } });
      for (const session of expired) await finalizeSession(session.id, "TEMPO_ESGOTADO");
    } catch {}
  }, 3000);
  expiry.unref?.();
  const shutdownCalls = () => { clearInterval(expiry); for (const id of billingTimers.keys()) stopBillingTimer(id); };
  io.engine.on("close", shutdownCalls);

  // ============================
  // Socket connection
  // ============================
  io.use(async (socket, next) => {
    try {
      const userId = getUserIdFromToken(socket.handshake.auth?.token || socket.handshake.query?.token);
      if (!userId) return next(new Error("Sessão inválida"));
      const user = await prisma.usuario.findUnique({ where: { id: userId }, select: { ativo: true, banGlobal: true } });
      if (!user?.ativo || (user.banGlobal?.ativo && (!user.banGlobal.ate || user.banGlobal.ate > new Date()))) return next(new Error("Acesso bloqueado"));
      socket.data.userId = userId;
      socket.data.authenticated = true;
      next();
    } catch { next(new Error("Falha ao autenticar conexão")); }
  });
  io.on("connection", async (socket) => {
    try {
      const userId = socket.data.userId;
      if (userId) {
        addUserSocket(userId, socket.id);
        socket.data.userId = String(userId);

        // ✅ manda um snapshot inicial pra quem acabou de entrar (opcional)
        socket.emit("presence:me", { userId: String(userId), online: true, at: nowISO() });
      }

      socket.on("disconnect", async () => {
        const uid = socket.data.userId;
        if (uid) removeUserSocket(uid, socket.id);
        if (socket.data.callId) await finalizeSession(socket.data.callId, "DESCONECTADO").catch(() => {});

        for (const [liveId, set] of [...liveViewers.entries()]) {
          if (!set.has(socket.id)) continue;
          mapDelete(liveViewers, liveId, socket.id);
          if (uid) {
            await prisma.liveViewer.updateMany({
              where: { liveId, viewerId: String(uid), saiuEm: null },
              data: { saiuEm: new Date() },
            }).catch(() => {});
          }
          const viewersOnline = await viewerCount(liveId).catch(() => 0);
          io.to(liveRoom(liveId)).emit("live:viewers:update", { liveId, viewersOnline });
          for (const hostSid of liveHosts.get(String(liveId)) || []) {
            io.to(hostSid).emit("live:viewer:left", { liveId, viewerSocketId: socket.id, viewerId: uid || null });
          }
        }

        for (const [liveId, set] of [...liveHosts.entries()]) {
          if (!set.has(socket.id)) continue;
          mapDelete(liveHosts, liveId, socket.id);
          socket.to(liveRoom(liveId)).emit("live:host:offline", { liveId });
        }
      });

      // ============================
      // ✅ Presence events (front usa isso)
      // ============================
      socket.on("presence:ping", () => {
        const uid = socket.data.userId;
        if (!uid) return;
        const p = onlineUsers.get(uid) || {};
        onlineUsers.set(uid, { ...p, online: true, lastSeen: null, updatedAt: Date.now() });
      });

      // retorna status atual de uma lista
      socket.on("presence:watch", ({ userIds }) => {
        const arr = Array.isArray(userIds) ? userIds : [];
        socket.emit("presence:list", presenceSnapshot(arr));
      });

      // retorna quem está online (snapshot simples)
      socket.on("presence:who", ({ userIds }) => {
        const arr = Array.isArray(userIds) ? userIds : [];
        socket.emit("presence:list", presenceSnapshot(arr));
      });

      // ============================
      // Rooms
      // ============================
      socket.on("joinRoom", async (payload = {}, ack = () => {}) => {
        try {
          const session = payload.sessaoId ? await authorizedCall(socket, payload) : await prisma.sessaoLigacao.findFirst({ where: { roomId: String(payload.roomId || ""), tipo: "VIDEO", status: { in: ["TOCANDO", "ATIVA"] }, OR: [{ usuarioId: userId }, { alvoId: userId }] } });
          if (!session || !["TOCANDO", "ATIVA"].includes(session.status)) return ack({ ok: false, error: "Sem acesso à chamada" });
          await socket.join(session.roomId);
          socket.data.callId = session.id;
          ack({ ok: true, status: session.status });
          // The receiver must have its peer/media ready before SDP negotiation.
          const room = io.sockets.adapter.rooms.get(session.roomId);
          const receiverReady = [...(room || [])].some((id) => io.sockets.sockets.get(id)?.data.userId === session.alvoId);
          if (session.status === "ATIVA" && receiverReady) emitToUser(session.usuarioId, "call:ready", { sessaoId: session.id });
        } catch { ack({ ok: false, error: "Não foi possível entrar na chamada" }); }
      });

      // ============================
      // LIVE: host/viewer + signaling + chat
      // ============================
      socket.on("live:host:join", async ({ liveId } = {}, ack = () => {}) => {
        try {
          const uid = socket.data.userId;
          if (!socket.data.authenticated || !uid || !liveId) return ack({ ok: false, error: "Não autenticado" });

          const live = await prisma.live.findUnique({
            where: { id: String(liveId) },
            select: {
              hostId: true,
              status: true,
              host: {
                select: {
                  ativo: true,
                  creatorStatus: true,
                  perfil: { select: { genero: true, nascimento: true, verificado: true } },
                },
              },
            },
          });
          if (!live || live.status !== "ATIVA" || live.hostId !== String(uid)) {
            return ack({ ok: false, error: "Live inválida para esta host" });
          }
          if (!creatorCanBroadcast(live.host)) {
            return ack({ ok: false, error: "Conta de criadora não está autorizada a transmitir" });
          }

          mapAdd(liveHosts, liveId, socket.id);
          socket.data.liveHostId = String(liveId);
          socket.join(liveRoom(liveId));

          const existingViewers = [...(liveViewers.get(String(liveId)) || [])];
          ack({ ok: true, liveId: String(liveId), viewersSockets: existingViewers });
          for (const viewerSocketId of existingViewers) {
            socket.emit("live:viewer:joined", { liveId: String(liveId), viewerSocketId });
          }
        } catch (e) {
          ack({ ok: false, error: e?.message || "Erro ao conectar host" });
        }
      });

      socket.on("live:viewer:join", async ({ liveId } = {}, ack = () => {}) => {
        try {
          const uid = socket.data.userId;
          if (!socket.data.authenticated || !uid || !liveId) return ack({ ok: false, error: "Não autenticado" });

          const [live, viewer] = await Promise.all([
            prisma.live.findUnique({ where: { id: String(liveId) }, select: { status: true, hostId: true } }),
            prisma.liveViewer.findUnique({
              where: { liveId_viewerId: { liveId: String(liveId), viewerId: String(uid) } },
              select: { saiuEm: true },
            }),
          ]);
          if (!live || live.status !== "ATIVA" || !viewer || viewer.saiuEm) {
            return ack({ ok: false, error: "Entre na live pela API antes de conectar o vídeo" });
          }

          mapAdd(liveViewers, liveId, socket.id);
          socket.data.liveViewerId = String(liveId);
          socket.join(liveRoom(liveId));

          for (const hostSocketId of liveHosts.get(String(liveId)) || []) {
            io.to(hostSocketId).emit("live:viewer:joined", {
              liveId: String(liveId),
              viewerSocketId: socket.id,
              viewerId: String(uid),
            });
          }

          ack({ ok: true, liveId: String(liveId), hostOnline: (liveHosts.get(String(liveId))?.size || 0) > 0 });
        } catch (e) {
          ack({ ok: false, error: e?.message || "Erro ao conectar espectador" });
        }
      });

      socket.on("live:offer", ({ liveId, viewerSocketId, sdp } = {}) => {
        if (!liveId || !viewerSocketId || !sdp) return;
        if (!inMap(liveHosts, liveId, socket.id) || !inMap(liveViewers, liveId, viewerSocketId)) return;
        io.to(viewerSocketId).emit("live:offer", { liveId: String(liveId), hostSocketId: socket.id, sdp });
      });

      socket.on("live:answer", ({ liveId, hostSocketId, sdp } = {}) => {
        if (!liveId || !hostSocketId || !sdp) return;
        if (!inMap(liveViewers, liveId, socket.id) || !inMap(liveHosts, liveId, hostSocketId)) return;
        io.to(hostSocketId).emit("live:answer", { liveId: String(liveId), viewerSocketId: socket.id, sdp });
      });

      socket.on("live:ice", ({ liveId, targetSocketId, candidate } = {}) => {
        if (!liveId || !targetSocketId || !candidate) return;
        if (!livePeersCanSignal(liveId, socket.id, targetSocketId)) return;
        io.to(targetSocketId).emit("live:ice", {
          liveId: String(liveId),
          fromSocketId: socket.id,
          candidate,
        });
      });

      socket.on("live:chat", async ({ liveId, texto } = {}, ack = () => {}) => {
        try {
          const uid = socket.data.userId;
          const msg = maskContacts(String(texto || "").trim().slice(0, 500));
          if (!socket.data.authenticated || !uid || !liveId || !msg) return ack({ ok: false });
          const permitido = inMap(liveHosts, liveId, socket.id) || inMap(liveViewers, liveId, socket.id);
          if (!permitido) return ack({ ok: false, error: "Fora da live" });

          const u = await prisma.usuario.findUnique({
            where: { id: String(uid) },
            select: { perfil: { select: { nome: true } } },
          });
          const payload = {
            liveId: String(liveId),
            userId: String(uid),
            nome: u?.perfil?.nome || "Usuário",
            texto: msg,
            criadoEm: new Date().toISOString(),
          };
          io.to(liveRoom(liveId)).emit("live:chat", payload);
          ack({ ok: true });
        } catch (e) {
          ack({ ok: false, error: e?.message || "Erro no chat" });
        }
      });

      socket.on("live:leave", async ({ liveId } = {}, ack = () => {}) => {
        try {
          const uid = socket.data.userId;
          const id = String(liveId || "");
          if (!id) return ack({ ok: false });

          const wasViewer = inMap(liveViewers, id, socket.id);
          const wasHost = inMap(liveHosts, id, socket.id);
          mapDelete(liveViewers, id, socket.id);
          mapDelete(liveHosts, id, socket.id);
          socket.leave(liveRoom(id));

          if (wasViewer && uid) {
            await prisma.liveViewer.updateMany({
              where: { liveId: id, viewerId: String(uid), saiuEm: null },
              data: { saiuEm: new Date() },
            });
            const viewersOnline = await viewerCount(id);
            io.to(liveRoom(id)).emit("live:viewers:update", { liveId: id, viewersOnline });
            for (const hostSid of liveHosts.get(id) || []) {
              io.to(hostSid).emit("live:viewer:left", { liveId: id, viewerSocketId: socket.id, viewerId: String(uid) });
            }
          }
          if (wasHost) socket.to(liveRoom(id)).emit("live:host:offline", { liveId: id });
          ack({ ok: true });
        } catch (e) {
          ack({ ok: false, error: e?.message || "Erro ao sair da live" });
        }
      });

      for (const event of ["call:ready", "call:offer", "call:answer", "call:ice"]) {
        socket.on(event, async (payload = {}, ack = () => {}) => {
          try {
            const session = await authorizedCall(socket, payload);
            if (!session || session.status !== "ATIVA") return ack({ ok: false, error: "Sem acesso à chamada" });
            if ((event === "call:offer" && session.usuarioId !== userId) || (event === "call:answer" && session.alvoId !== userId)) return ack({ ok: false });
            const other = session.usuarioId === userId ? session.alvoId : session.usuarioId;
            emitToUser(other, event, { sessaoId: session.id, ...(event === "call:ice" ? { candidate: payload.candidate } : event === "call:ready" ? {} : { sdp: payload.sdp }) });
            ack({ ok: true });
          } catch { ack({ ok: false }); }
        });
      }
      socket.on("call:connected", async (payload = {}, ack = () => {}) => {
        try {
          const session = await authorizedCall(socket, payload);
          if (!session || session.status !== "ATIVA") return ack({ ok: false });
          const participants = connectedParticipants.get(session.id) || new Set();
          participants.add(userId); connectedParticipants.set(session.id, participants);
          if (participants.has(session.usuarioId) && participants.has(session.alvoId)) {
            await prisma.sessaoLigacao.updateMany({ where: { id: session.id, status: "ATIVA", conectouEm: null }, data: { conectouEm: new Date() } });
            startBillingTimer(session.id);
          }
          ack({ ok: true });
        } catch { ack({ ok: false }); }
      });
      socket.on("call:hangup", async (payload = {}, ack = () => {}) => {
        try {
          const session = await authorizedCall(socket, payload);
          if (!session) return ack({ ok: false });
          await finalizeSession(session.id); ack({ ok: true });
        } catch { ack({ ok: false }); }
      });

    } catch (e) {
      console.error("socket connection error:", e?.message || e);
    }
  });
  return shutdownCalls;
}
