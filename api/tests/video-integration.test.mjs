import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import os from 'node:os';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import routes from '../src/routes/ligacaoVideo.routes.js';
import { registerSockets } from '../src/socket.js';
import { settleVideoCall } from '../src/services/videoBilling.js';
const url = new URL(process.env.DATABASE_URL || 'http://invalid');
if (process.env.CHAT_INTEGRATION_TEST !== 'true' || !['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw Error('Use um banco local descartável _test.');
let a, b, c, chat, io, server, base, stop, sockets = [];
const prefix = `video-test-${Date.now()}`;
const waitFor = async (fn, limit = 12000) => { const until = Date.now() + limit; while (!await fn()) { if (Date.now() > until) throw Error('Tempo esgotado no teste'); await new Promise((r) => setTimeout(r, 30)); } };
async function request(user, path, body) {
  const result = await fetch(base + '/ligacoes/video' + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${assinarToken({ id: user.id })}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: result.status, data: await result.json() };
}
async function socketFor(user) {
  const socket = connect(base, { path: '/api/socket.io', auth: { token: assinarToken({ id: user.id }) }, transports: ['websocket'], forceNew: true });
  sockets.push(socket); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  return socket;
}
const emit = (socket, event, payload) => new Promise((resolve, reject) => socket.timeout(3000).emit(event, payload, (err, response) => err ? reject(err) : resolve(response)));
before(async () => {
  [a, b, c] = await Promise.all(['a', 'b', 'c'].map((name) => prisma.usuario.create({ data: { email: `${prefix}-${name}@example.invalid`, senhaHash: 'unused', wallet: { create: { saldoCreditos: 100 } } } })));
  const match = await prisma.match.create({ data: { usuarioAId: a.id, usuarioBId: b.id } });
  chat = await prisma.conversa.create({ data: { matchId: match.id } });
  await prisma.walletTx.create({ data: { userId: a.id, tipo: 'DEBIT', origem: 'CHAT_UNLOCK', refId: chat.id, valor: 10 } });
  const app = express(); app.use(express.json()); app.use('/ligacoes/video', routes);
  server = http.createServer(app); io = new Server(server, { path: '/api/socket.io' }); app.set('io', io); stop = registerSockets(io);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  stop?.(); for (const socket of sockets) socket.disconnect();
  await new Promise((resolve) => io.close(resolve));
  await prisma.usuario.deleteMany({ where: { email: { startsWith: prefix } } }); await prisma.$disconnect();
});

test('ligação valida acesso, sinaliza destinatário e protege sala/encerramento', async () => {
  assert.equal((await request(c, '/iniciar', { conversaId: chat.id })).status, 403);
  assert.equal((await request(b, '/iniciar', { conversaId: chat.id })).data.code, 'CHAT_LOCKED');
  const sa = await socketFor(a), sb = await socketFor(b), sc = await socketFor(c);
  const incoming = new Promise((resolve) => sb.once('call:incoming', resolve));
  const starts = await Promise.all([request(a, '/iniciar', { conversaId: chat.id }), request(a, '/iniciar', { conversaId: chat.id })]);
  assert.deepEqual(starts.map((r) => r.status).sort(), [200, 409]);
  const call = starts.find((r) => r.status === 200).data;
  const notice = await prisma.mensagem.findFirst({ where: { conversaId: chat.id, tipo: 'SISTEMA' }, orderBy: { criadoEm: 'desc' } });
  assert.equal(notice.texto, 'Chamada privada iniciada');
  assert.equal(notice.metaJson.evento, 'CHAMADA_PRIVADA_INICIADA');
  assert.equal((await incoming).sessaoId, call.sessaoId);
  assert.equal((await request(b, '/pendentes')).data[0].sessaoId, call.sessaoId);
  assert.equal((await request(c, `/${call.sessaoId}/status`)).status, 403);
  assert.equal((await request(a, `/${call.sessaoId}/aceitar`, {})).status, 403);
  assert.equal((await emit(sc, 'joinRoom', { sessaoId: call.sessaoId, roomId: call.roomId })).ok, false);
  assert.equal((await emit(sc, 'call:hangup', { sessaoId: call.sessaoId })).ok, false);
  await request(b, `/${call.sessaoId}/aceitar`, {});
  assert.equal((await emit(sc, 'call:offer', { sessaoId: call.sessaoId, roomId: call.roomId, sdp: { type: 'offer', sdp: 'fake' } })).ok, false);
  assert.equal((await settleVideoCall(prisma, call.sessaoId, false, new Date(Date.now() + 120000))).session.minutosCobrados, 0);
  const offered = new Promise((resolve) => sb.once('call:offer', resolve));
  assert.equal((await emit(sa, 'call:offer', { sessaoId: call.sessaoId, roomId: call.roomId, sdp: { type: 'offer', sdp: 'test' } })).ok, true);
  assert.equal((await offered).sessaoId, call.sessaoId);
  await emit(sa, 'call:connected', { sessaoId: call.sessaoId });
  assert.equal((await prisma.sessaoLigacao.findUnique({ where: { id: call.sessaoId } })).conectouEm, null);
  await emit(sb, 'call:connected', { sessaoId: call.sessaoId });
  assert.ok((await prisma.sessaoLigacao.findUnique({ where: { id: call.sessaoId } })).conectouEm);
  assert.equal((await request(b, `/${call.sessaoId}/finalizar`, {})).status, 200);
  assert.equal((await prisma.wallet.findUnique({ where: { userId: a.id } })).saldoCreditos, 100);
});

test('recusa, expiração e autenticação inválida não geram cobrança', async () => {
  const bad = connect(base, { path: '/api/socket.io', auth: { userId: a.id }, transports: ['websocket'], reconnection: false });
  const error = await new Promise((resolve) => bad.once('connect_error', resolve)); bad.disconnect(); assert.ok(error);
  const call = (await request(a, '/iniciar', { conversaId: chat.id })).data;
  await request(b, `/${call.sessaoId}/recusar`, {});
  assert.equal((await request(a, `/${call.sessaoId}/aceitar`, {})).status, 403);
  assert.equal((await request(b, `/${call.sessaoId}/aceitar`, {})).status, 409);
  const expired = (await request(a, '/iniciar', { conversaId: chat.id })).data;
  await prisma.sessaoLigacao.update({ where: { id: expired.sessaoId }, data: { iniciadoEm: new Date(Date.now() - 60000) } });
  assert.equal((await request(b, `/${expired.sessaoId}/aceitar`, {})).status, 409);
  await request(a, `/${expired.sessaoId}/finalizar`, {});
  assert.equal(await prisma.walletTx.count({ where: { userId: a.id, origem: 'VIDEO_CALL' } }), 0);
});

test('cobrança começa na conexão e é idempotente com saldo protegido', async () => {
  const call = (await request(a, '/iniciar', { conversaId: chat.id })).data;
  await request(b, `/${call.sessaoId}/aceitar`, {});
  const now = new Date();
  await prisma.sessaoLigacao.update({ where: { id: call.sessaoId }, data: { conectouEm: new Date(now - 61000) } });
  const results = await Promise.all([settleVideoCall(prisma, call.sessaoId, false, now), settleVideoCall(prisma, call.sessaoId, false, now)]);
  assert.ok(results.every((r) => r.session.minutosCobrados === 1));
  assert.equal((await prisma.wallet.findUnique({ where: { userId: a.id } })).saldoCreditos, 90);
  await prisma.wallet.update({ where: { userId: a.id }, data: { saldoCreditos: 0 } });
  const ended = await settleVideoCall(prisma, call.sessaoId, false, new Date(now.getTime() + 60000));
  assert.equal(ended.insufficient, true); assert.equal(ended.session.status, 'FINALIZADA');
  assert.equal((await prisma.wallet.findUnique({ where: { userId: a.id } })).saldoCreditos, 0);
  await prisma.wallet.update({ where: { userId: a.id }, data: { saldoCreditos: 100 } });
});

test('READY aguarda o destinatário entrar com mídia preparada, não apenas aceitar HTTP', async () => {
  const sa = await socketFor(a), sb = await socketFor(b);
  const call = (await request(a, '/iniciar', { conversaId: chat.id })).data;
  await request(b, `/${call.sessaoId}/aceitar`, {});
  let readyCount = 0;
  const onReady = (p) => { if (p.sessaoId === call.sessaoId) readyCount++; };
  sa.on('call:ready', onReady);
  await emit(sa, 'joinRoom', { sessaoId: call.sessaoId });
  // A round trip after join orders delivery without an arbitrary sleep.
  await emit(sa, 'joinRoom', { sessaoId: call.sessaoId });
  assert.equal(readyCount, 0);
  const ready = new Promise((resolve) => sa.once('call:ready', resolve));
  await emit(sb, 'joinRoom', { sessaoId: call.sessaoId });
  assert.equal((await ready).sessaoId, call.sessaoId);
  sa.off('call:ready', onReady);
  await request(a, `/${call.sessaoId}/finalizar`, {});
});

test('queda do socket de uma chamada encerra sessão e avisa o outro participante', async () => {
  const sa = await socketFor(a), sb = await socketFor(b);
  const call = (await request(a, '/iniciar', { conversaId: chat.id })).data;
  await request(b, `/${call.sessaoId}/aceitar`, {});
  assert.equal((await emit(sa, 'joinRoom', { sessaoId: call.sessaoId, roomId: call.roomId })).ok, true);
  assert.equal((await emit(sb, 'joinRoom', { sessaoId: call.sessaoId, roomId: call.roomId })).ok, true);
  const ended = new Promise((resolve) => sb.once('call:ended', resolve));
  sa.disconnect();
  assert.equal((await ended).motivo, 'DESCONECTADO');
  assert.equal((await request(b, `/${call.sessaoId}/status`)).data.status, 'FINALIZADA');
});

test('motor do app conecta áudio/vídeo WebRTC bidirecional por Socket.IO', { skip: !process.env.WEBRTC_NATIVE_TEST_MODULE || !process.env.VIDEO_APP_ROOT, timeout: 30000 }, async (t) => {
  try { os.networkInterfaces(); } catch { t.skip('Runtime não permite enumerar interfaces para ICE/WebRTC; executar em host com rede disponível.'); return; }
  const require = createRequire(import.meta.url), wrtc = require(process.env.WEBRTC_NATIVE_TEST_MODULE);
  const ts = require(process.env.VIDEO_APP_ROOT + '/node_modules/typescript');
  const source = ts.transpileModule(readFileSync(process.env.VIDEO_APP_ROOT + '/src/services/video-call.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, setTimeout, clearTimeout, setInterval, clearInterval, console }; vm.runInNewContext(source, context);
  const sa = await socketFor(a), sb = await socketFor(b);
  if (process.env.VIDEO_TEST_DEBUG) { sa.onAny((event) => console.log('A event', event)); sb.onAny((event) => console.log('B event', event)); }
  const timers = [], tracks = [], sinks = []; let framesA = 0, framesB = 0, audioA = 0, audioB = 0, phaseA, phaseB;
  function media() {
    return {
      capture: async () => {
        const video = new wrtc.nonstandard.RTCVideoSource(), audio = new wrtc.nonstandard.RTCAudioSource();
        const vt = video.createTrack(), at = audio.createTrack(); tracks.push(vt, at);
        timers.push(setInterval(() => video.onFrame({ width: 64, height: 48, data: new Uint8ClampedArray(64 * 48 * 1.5).fill(100) }), 33));
        timers.push(setInterval(() => audio.onData({ samples: new Int16Array(480), sampleRate: 48000, bitsPerSample: 16, channelCount: 1, numberOfFrames: 480 }), 10));
        return new wrtc.MediaStream([vt, at]);
      }, peer: (iceServers) => { const peer = new wrtc.RTCPeerConnection({ iceServers }); if (process.env.VIDEO_TEST_DEBUG) { peer.addEventListener('iceconnectionstatechange', () => console.log('ICE', peer.iceConnectionState)); peer.addEventListener('connectionstatechange', () => console.log('PEER', peer.connectionState)); } return peer; }, description: (sdp) => new wrtc.RTCSessionDescription(sdp), candidate: (ice) => new wrtc.RTCIceCandidate(ice), remote: (e) => e.streams[0],
    };
  }
  function deps(user, socket, mine) {
    const api = {
      start: async (id) => (await request(user, '/iniciar', { conversaId: id })).data,
      accept: async (id) => (await request(user, `/${id}/aceitar`, {})).data,
      end: async (id) => (await request(user, `/${id}/finalizar`, {})).data,
      status: async (id) => (await request(user, `/${id}/status`)).data,
      ice: async () => ({ iceServers: [] }),
    };
    return { api, socket: async () => socket, media: media(), state: (p, m) => { if (mine) phaseA = p; else phaseB = p; if (process.env.VIDEO_TEST_DEBUG) console.log(mine ? 'A phase' : 'B phase', p); if (p === 'error') console.error(m); }, local() {}, remote: (stream) => {
      for (const track of stream.getTracks()) {
        const sink = track.kind === 'video' ? new wrtc.nonstandard.RTCVideoSink(track) : new wrtc.nonstandard.RTCAudioSink(track); sinks.push(sink);
        if (track.kind === 'video') sink.onframe = () => { if (mine) framesA++; else framesB++; };
        else sink.ondata = () => { if (mine) audioA++; else audioB++; };
      }
    } };
  }
  const caller = context.exports.createVideoCall(deps(a, sa, true)), callee = context.exports.createVideoCall(deps(b, sb, false));
  try {
    await caller.start(chat.id);
    const incoming = (await request(b, '/pendentes')).data[0]; assert.ok(incoming);
    await callee.start(chat.id, incoming.sessaoId);
    await waitFor(() => phaseA === 'connected' && phaseB === 'connected' && framesA > 2 && framesB > 2 && audioA > 2 && audioB > 2, 20000);
    await waitFor(async () => !!(await prisma.sessaoLigacao.findUnique({ where: { id: incoming.sessaoId } })).conectouEm);
    assert.ok(framesA > 2 && framesB > 2); assert.ok(audioA > 2 && audioB > 2);
    await caller.end(); await waitFor(() => phaseB === 'ended');
    assert.ok(tracks.every((track) => track.readyState === 'ended'));
    assert.equal((await prisma.sessaoLigacao.findUnique({ where: { id: incoming.sessaoId } })).status, 'FINALIZADA');
  } finally {
    if (process.env.VIDEO_TEST_DEBUG) console.log({ phaseA, phaseB, framesA, framesB, audioA, audioB });
    await caller.end(); await callee.end(); for (const timer of timers) clearInterval(timer); for (const sink of sinks) sink.stop(); for (const track of tracks) track.stop();
  }
});
