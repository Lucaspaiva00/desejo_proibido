// src/controllers/conversa.controller.js
import { maskContacts } from "../utils/antiContato.js";
import { prisma } from "../prisma.js";
import { getOrCreateTranslation } from "../services/translate.service.js";
import { buildPublicUrl } from "../utils/cloudinary.js";
import { canSendInChat } from "../utils/wallet.js";

const CHAT_UNLOCK_CREDITS = Number(process.env.CHAT_UNLOCK_CREDITS || 10);

// ==============================
// Wallet helpers (local)
// ==============================
async function ensureWallet(userId) {
    return prisma.wallet.upsert({
        where: { userId },
        update: {},
        create: { userId, saldoCreditos: 0 },
    });
}

async function getSaldoCreditos(userId) {
    await ensureWallet(userId);
    const w = await prisma.wallet.findUnique({ where: { userId } });
    return w?.saldoCreditos ?? 0;
}

async function isChatLiberadoParaUsuario(conversaId, userId) {
    const tx = await prisma.walletTx.findFirst({
        where: { userId, origem: "CHAT_UNLOCK", tipo: "DEBIT", refId: conversaId },
        select: { id: true },
    });
    return !!tx;
}

async function alreadyUnlockedMedia(userId, mensagemId) {
    const tx = await prisma.walletTx.findFirst({
        where: {
            userId,
            origem: "MIDIA_UNLOCK",
            tipo: "DEBIT",
            refId: String(mensagemId),
        },
        select: { id: true },
    });
    return !!tx;
}

function assertParteDaConversa(conv, userId) {
    const match = conv?.match;
    if (!match) return false;
    return match.usuarioAId === userId || match.usuarioBId === userId;
}

function shouldTranslateMessage(m) {
    const tipo = m?.tipo || "TEXTO";
    return tipo === "TEXTO";
}

function splitPath(p) {
    const s = String(p || "").trim();
    if (!s) return { publicId: null, format: null };
    const lastDot = s.lastIndexOf(".");
    if (lastDot <= 0) return { publicId: s, format: null };
    return { publicId: s.slice(0, lastDot), format: s.slice(lastDot + 1) };
}

/**
 * ✅ Mapeia mensagem p/ front
 * - TEXTO: tradução
 * - FOTO: thumbUrl e mediaUrl só se autor OU desbloqueou
 * - AUDIO: audioUrl só se autor OU desbloqueou
 * - APAGADA: retorna placeholder sem mídia
 */
async function mapMensagemParaUsuario(m, idiomaDestino, viewerId) {
    const tipo = m.tipo || "TEXTO";
    const foiApagada = !!m.foiApagada;

    if (foiApagada) {
        return {
            ...m,
            texto: "Mensagem apagada",
            textoOriginal: "Mensagem apagada",
            textoExibido: "Mensagem apagada",
            thumbUrl: null,
            mediaUrl: null,
            audioUrl: null,
            locked: false,
            custoMoedas: null,
        };
    }

    const original = maskContacts((m.textoOriginal ?? m.texto ?? "").trim());
    const idiomaOriginal = m.idiomaOriginal || "pt";

    let textoExibido = maskContacts(m.texto ?? original);

    if (shouldTranslateMessage(m) && original && idiomaDestino && idiomaDestino !== idiomaOriginal) {
        const t = await getOrCreateTranslation({
            mensagemId: m.id,
            idiomaDestino,
            textoOriginal: original,
            idiomaOriginal,
        });
        if (t) textoExibido = maskContacts(t);
    }

    let thumbUrl = null;
    let mediaUrl = null;
    let audioUrl = null;

    const custoMoedas = (m.custoMoedas ?? null);

    let locked = !!m.bloqueada;
    if (String(m.autorId) === String(viewerId)) locked = false;

    if (tipo === "FOTO") {
        const { publicId: tId, format: tFmt } = splitPath(m.thumbPath);

        if (tId) {
            thumbUrl = buildPublicUrl({
                publicId: tId,
                resourceType: "image",
                format: tFmt || "jpg",
                transformation: "e_blur:2000,q_30"
            });
        }

        const canSeeOriginal = !locked || (await alreadyUnlockedMedia(viewerId, m.id));

        if (canSeeOriginal) {
            locked = false;
            const { publicId, format } = splitPath(m.mediaPath);

            if (publicId) {
                mediaUrl = buildPublicUrl({
                    publicId,
                    resourceType: "image",
                    format: format || "jpg",
                });
            }
        } else {
            mediaUrl = null;
            locked = true;
        }
    }

    if (tipo === "AUDIO") {
        const canHearOriginal = !locked || (await alreadyUnlockedMedia(viewerId, m.id));

        if (canHearOriginal) {
            locked = false;
            const { publicId, format } = splitPath(m.mediaPath);
            if (publicId) {
                audioUrl = buildPublicUrl({
                    publicId,
                    resourceType: "video",
                    format: format || "mp3",
                    transformation: "",
                });
            }
        } else {
            locked = true;
        }
    }

    return {
        ...m,
        mediaPath: locked ? null : m.mediaPath,
        thumbPath: locked ? null : m.thumbPath,
        texto: maskContacts(m.texto ?? original),
        textoOriginal: original,
        idiomaOriginal,
        textoExibido,
        thumbUrl: locked ? null : thumbUrl,
        mediaUrl,
        audioUrl,
        locked,
        custoMoedas,
    };
}

// ==============================
// LISTAR CONVERSAS
// ==============================
export async function listarConversas(req, res) {
    const userId = req.usuario.id;
    const idiomaDestino = req.query?.lang || req.usuario?.idioma || req.lang || "pt";

    const conversas = await prisma.conversa.findMany({
        where: {
            match: {
                OR: [
                    { usuarioAId: userId },
                    { usuarioBId: userId }
                ]
            },

            conversaOcultas: {
                none: {
                    usuarioId: userId
                }
            }
        },

        orderBy: {
            atualizadoEm: "desc"
        },

        include: {
            match: true
        }
    });

    const conversaIds = conversas.map((c) => c.id);
    if (conversaIds.length === 0) return res.json([]);

    const ultimas = await prisma.mensagem.findMany({
        where: { conversaId: { in: conversaIds } },
        orderBy: { criadoEm: "desc" },
        distinct: ["conversaId"],
        select: {
            id: true,
            conversaId: true,
            texto: true,
            textoOriginal: true,
            idiomaOriginal: true,
            tipo: true,
            criadoEm: true,
            foiApagada: true,
        },
    });

    const outroIds = conversas.map((c) => {
        const a = c.match.usuarioAId;
        const b = c.match.usuarioBId;
        return a === userId ? b : a;
    });

    const outros = await prisma.usuario.findMany({
        where: { id: { in: outroIds } },
        include: { perfil: true, fotos: true },
    });

    const outroById = new Map();
    for (const u of outros) outroById.set(u.id, u);

    const unlocks = await prisma.walletTx.findMany({
        where: {
            userId,
            origem: "CHAT_UNLOCK",
            tipo: "DEBIT",
            refId: { in: conversaIds },
        },
        select: { refId: true },
    });

    const liberadasSet = new Set(unlocks.map((u) => u.refId));
    const naoLidas = await prisma.mensagem.groupBy({
        by: ["conversaId"],
        where: { conversaId: { in: conversaIds }, autorId: { not: userId }, lidaEm: null },
        _count: { _all: true },
    });
    const naoLidasPorConversa = new Map(naoLidas.map((row) => [row.conversaId, row._count._all]));

    const lastByConversa = new Map();
    for (const m of ultimas) {
        if (m.foiApagada) {
            lastByConversa.set(m.conversaId, {
                texto: "Mensagem apagada",
                textoExibido: "Mensagem apagada",
                criadoEm: m.criadoEm,
            });
            continue;
        }

        const original = maskContacts((m.textoOriginal ?? m.texto ?? "").trim());
        const from = m.idiomaOriginal || "pt";
        let textoExibido = maskContacts(m.texto ?? original);

        if (m.tipo === "TEXTO" && original && idiomaDestino && idiomaDestino !== from) {
            const t = await getOrCreateTranslation({
                mensagemId: m.id,
                idiomaDestino,
                textoOriginal: original,
                idiomaOriginal: from,
            });
            if (t) textoExibido = maskContacts(t);
        }

        lastByConversa.set(m.conversaId, {
            tipo: m.tipo,
            texto: maskContacts(m.texto ?? original),
            textoExibido,
            criadoEm: m.criadoEm,
        });
    }

    const data = conversas.map((c) => {
        const outroId = c.match.usuarioAId === userId ? c.match.usuarioBId : c.match.usuarioAId;
        const outroRaw = outroById.get(outroId) || null;
        const ultima = lastByConversa.get(c.id) || null;

        const outro = outroRaw
            ? {
                id: outroRaw.id,
                nome: outroRaw.nome || outroRaw.email,
                email: outroRaw.email,
                fotos: outroRaw.fotos,
                perfil: outroRaw.perfil,
                cidade: outroRaw.perfil?.cidade || null,
                estado: outroRaw.perfil?.estado || outroRaw.perfil?.uf || null,
            }
            : null;

        return {
            id: c.id,
            atualizadoEm: c.atualizadoEm,
            chatLiberado: liberadasSet.has(c.id),
            naoLidas: naoLidasPorConversa.get(c.id) || 0,
            outroUsuarioId: outroId,
            outro,
            ultimaMensagem: ultima,
        };
    });

    return res.json(data);
}

// ==============================
// MENSAGENS DA CONVERSA
// ==============================
export async function mensagensDaConversa(req, res) {
    const userId = req.usuario.id;
    const idiomaDestino = req.query?.lang || req.usuario?.idioma || req.lang || "pt";
    const { id: conversaId } = req.params;

    const conv = await prisma.conversa.findUnique({
        where: { id: conversaId },
        include: { match: true },
    });

    if (!conv) return res.status(404).json({ erro: "Conversa não encontrada" });
    if (!assertParteDaConversa(conv, userId)) return res.status(403).json({ erro: "Sem acesso" });

    const mensagens = await prisma.mensagem.findMany({
        where: { conversaId },
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        take: 200,
        select: {
            id: true,
            conversaId: true,
            autorId: true,
            tipo: true,
            texto: true,
            textoOriginal: true,
            idiomaOriginal: true,
            metaJson: true,
            criadoEm: true,
            lidaEm: true,
            mediaPath: true,
            thumbPath: true,
            mediaDuracao: true,
            bloqueada: true,
            custoMoedas: true,
            foiApagada: true,
            apagadaEm: true,
            apagadaPorId: true,
        },
    });

    const mapped = [];
    for (const m of mensagens.reverse()) {
        mapped.push(await mapMensagemParaUsuario(m, idiomaDestino, userId));
    }

    return res.json({ mensagens: mapped, lang: idiomaDestino });
}

// ==============================
// ABRIR/CRIAR CONVERSA POR MATCH
// ==============================
export async function abrirConversaPorMatch(req, res) {
    const userId = req.usuario.id;
    const { matchId } = req.body || {};

    if (!matchId) return res.status(400).json({ erro: "matchId é obrigatório" });

    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return res.status(404).json({ erro: "Match não encontrado" });

    if (match.usuarioAId !== userId && match.usuarioBId !== userId) {
        return res.status(403).json({ erro: "Sem acesso" });
    }

    let conversa = await prisma.conversa.findFirst({ where: { matchId } });

    if (!conversa) {
        conversa = await prisma.conversa.create({ data: { matchId } });
    }

    return res.json(conversa);
}

// ==============================
// STATUS (CRÉDITOS)
// ==============================
export async function statusConversa(req, res) {
    const userId = req.usuario.id;
    const { id: conversaId } = req.params;

    const conv = await prisma.conversa.findUnique({
        where: { id: conversaId },
        include: { match: true },
    });

    if (!conv) return res.status(404).json({ erro: "Conversa não encontrada" });
    if (!assertParteDaConversa(conv, userId)) return res.status(403).json({ erro: "Sem acesso" });

    const chatLiberado = await canSendInChat(conversaId, userId);
    const saldoCreditos = await getSaldoCreditos(userId);

    return res.json({
        chatLiberado,
        custoCreditos: CHAT_UNLOCK_CREDITS,
        saldoCreditos,
    });
}

// ==============================
// LIBERAR CHAT (CRÉDITOS)
// ==============================
export async function liberarChat(req, res) {
    const userId = req.usuario.id;
    const { id: conversaId } = req.params;

    const conv = await prisma.conversa.findUnique({
        where: { id: conversaId },
        include: { match: true },
    });

    if (!conv) return res.status(404).json({ erro: "Conversa não encontrada" });
    if (!assertParteDaConversa(conv, userId)) return res.status(403).json({ erro: "Sem acesso" });

    await ensureWallet(userId);

    const jaLiberado = await isChatLiberadoParaUsuario(conversaId, userId);
    const saldo = await getSaldoCreditos(userId);

    if (jaLiberado) {
        return res.json({ chatLiberado: true, custoCreditos: CHAT_UNLOCK_CREDITS, saldoCreditos: saldo });
    }

    if (CHAT_UNLOCK_CREDITS <= 0) {
        await prisma.walletTx.create({
            data: { userId, tipo: "DEBIT", origem: "CHAT_UNLOCK", valor: 0, refId: conversaId },
        });

        const saldoCreditos = await getSaldoCreditos(userId);
        return res.json({ chatLiberado: true, custoCreditos: 0, saldoCreditos });
    }

    if (saldo < CHAT_UNLOCK_CREDITS) {
        return res.status(402).json({
            code: "CHAT_LOCKED",
            chatLiberado: false,
            erro: "Saldo insuficiente",
            custoCreditos: CHAT_UNLOCK_CREDITS,
            saldoCreditos: saldo,
        });
    }

    await prisma.$transaction(async (tx) => {
        await tx.wallet.update({
            where: { userId },
            data: { saldoCreditos: { decrement: CHAT_UNLOCK_CREDITS } },
        });

        await tx.walletTx.create({
            data: { userId, tipo: "DEBIT", origem: "CHAT_UNLOCK", valor: CHAT_UNLOCK_CREDITS, refId: conversaId },
        });

        await tx.mensagem.create({
            data: {
                conversaId,
                autorId: userId,
                tipo: "SISTEMA",
                texto: "🔓 Chat liberado com créditos.",
                textoOriginal: "🔓 Chat liberado com créditos.",
                idiomaOriginal: String(req.usuario?.idioma || "pt").toLowerCase(),
            },
        });
    });

    const novoSaldo = await getSaldoCreditos(userId);

    return res.json({
        chatLiberado: true,
        custoCreditos: CHAT_UNLOCK_CREDITS,
        saldoCreditos: novoSaldo,
    });
}

// ==============================
// OCULTAR CONVERSA
// ==============================
export async function ocultarConversa(req, res) {

    const userId = req.usuario.id;
    const { id: conversaId } = req.params;

    const conversa = await prisma.conversa.findUnique({
        where: { id: conversaId },
        include: { match: true }
    });

    if (!conversa) {
        return res.status(404).json({
            erro: "Conversa não encontrada"
        });
    }

    if (!assertParteDaConversa(conversa, userId)) {
        return res.status(403).json({
            erro: "Sem acesso"
        });
    }

    await prisma.conversaOculta.upsert({

        where: {
            usuarioId_conversaId: {
                usuarioId: userId,
                conversaId
            }
        },

        update: {},

        create: {
            usuarioId: userId,
            conversaId
        }
    });

    return res.json({
        ok: true
    });
}
export async function marcarMensagensLidas(req, res) {
    try {
        const userId = req.usuario.id;
        const conversaId = req.params.id;
        const ids = req.body?.ids;
        if (!Array.isArray(ids) || ids.length > 200 || ids.some((id) => typeof id !== "string" || !id)) {
            return res.status(400).json({ erro: "Informe até 200 mensagens." });
        }
        const conversa = await prisma.conversa.findUnique({ where: { id: conversaId }, include: { match: true } });
        if (!conversa) return res.status(404).json({ erro: "Conversa não encontrada" });
        if (!assertParteDaConversa(conversa, userId)) return res.status(403).json({ erro: "Sem acesso" });
        await prisma.mensagem.updateMany({
            where: { conversaId, id: { in: ids }, autorId: { not: userId }, lidaEm: null },
            data: { lidaEm: new Date() },
        });
        return res.json({ ok: true });
    } catch {
        return res.status(500).json({ erro: "Erro ao confirmar leitura" });
    }
}
