import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import conversaRoutes from '../src/routes/conversa.routes.js';
import mensagemRoutes from '../src/routes/mensagem.routes.js';

// Run only against an explicitly selected, disposable local database.
const url = new URL(process.env.DATABASE_URL || 'http://invalid');
if (process.env.CHAT_INTEGRATION_TEST !== 'true' || !['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
  throw new Error('Use CHAT_INTEGRATION_TEST=true e um DATABASE_URL local terminado em _test.');
}
const prefix = `chat-test-${Date.now()}`;
let server, base, a, b, outsider, chat;
async function request(user, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: {
    'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${assinarToken({ id: user.id })}` } : {}),
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, data: await response.json() };
}
before(async () => {
  [a, b, outsider] = await Promise.all(['a', 'b', 'outsider'].map((name) => prisma.usuario.create({
    data: { email: `${prefix}-${name}@example.invalid`, senhaHash: 'unused-test-login', wallet: { create: { saldoCreditos: 100 } } },
  })));
  const match = await prisma.match.create({ data: { usuarioAId: a.id, usuarioBId: b.id } });
  chat = await prisma.conversa.create({ data: { matchId: match.id } });
  const app = express(); app.use(express.json());
  app.use('/conversas', conversaRoutes); app.use('/mensagens', mensagemRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.usuario.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

test('duas contas: abertura individual, envio, recebimento, resposta e leitura', async () => {
  assert.equal((await request(null, '/conversas')).status, 401);
  assert.equal((await request(null, '/conversas/ice-servers')).status, 401);
  const ice = await request(a, '/conversas/ice-servers');
  assert.equal(ice.status, 200);
  assert.ok(ice.data.iceServers[0].urls.startsWith('stun:'));
  assert.equal((await request(a, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Olá' })).data.code, 'CHAT_LOCKED');
  assert.equal((await request(a, `/conversas/${chat.id}/liberar`, 'POST', {})).data.chatLiberado, true);
  assert.equal((await request(b, `/conversas/${chat.id}/status`)).data.chatLiberado, false);
  const sent = await request(a, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Olá, tudo bem?' });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.saldoCreditos, 89);
  assert.equal(sent.data.msgCost, 1);
  const debits = await prisma.walletTx.findMany({
    where: { userId: a.id, origem: 'MSG_SEND', refId: chat.id, tipo: 'DEBIT' },
  });
  assert.deepEqual(debits.map(d => d.valor), [1]);
  assert.equal((await request(b, '/conversas')).data[0].naoLidas, 2);
  const received = await request(b, `/conversas/${chat.id}/mensagens`);
  assert.equal(received.status, 200);
  assert.equal(received.data.mensagens.at(-1).texto, 'Olá, tudo bem?');
  assert.equal(received.data.mensagens.at(-1).lidaEm, null);
  assert.equal((await request(b, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Tudo bem!' })).data.code, 'CHAT_LOCKED');
  assert.equal((await request(outsider, `/conversas/${chat.id}/mensagens`)).status, 403);
  assert.equal((await request(outsider, `/conversas/${chat.id}/lidas`, 'POST', { ids: [sent.data.id] })).status, 403);
  await request(b, `/conversas/${chat.id}/lidas`, 'POST', { ids: [sent.data.id] });
  const read = (await request(a, `/conversas/${chat.id}/mensagens`)).data.mensagens.find((m) => m.id === sent.data.id);
  assert.ok(read.lidaEm);
  await request(b, `/conversas/${chat.id}/lidas`, 'POST', { ids: [sent.data.id] });
  assert.equal((await prisma.mensagem.findUnique({ where: { id: sent.data.id } })).lidaEm.toISOString(), read.lidaEm);
  await request(b, `/conversas/${chat.id}/liberar`, 'POST', {});
  const reply = await request(b, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Tudo bem!' });
  assert.equal(reply.status, 201);
  assert.equal((await request(a, `/conversas/${chat.id}/mensagens`)).data.mensagens.at(-1).autorId, b.id);
  await request(a, `/conversas/${chat.id}/lidas`, 'POST', { ids: [reply.data.id] });
  assert.ok((await request(b, `/conversas/${chat.id}/mensagens`)).data.mensagens.at(-1).lidaEm);
});

test('histórico com mais de 200 mensagens continua mostrando as novas', async () => {
  await prisma.mensagem.createMany({ data: Array.from({ length: 220 }, (_, i) => ({
    conversaId: chat.id, autorId: a.id, texto: `Histórico ${i}`, criadoEm: new Date(Date.now() - 1000000 + i * 1000),
  })) });
  const sent = await request(a, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Mensagem mais recente' });
  const list = (await request(b, `/conversas/${chat.id}/mensagens`)).data.mensagens;
  assert.equal(list.length, 200);
  assert.equal(list.at(-1).id, sent.data.id);
  assert.ok(list.every((m, i) => i === 0 || new Date(m.criadoEm) >= new Date(list[i - 1].criadoEm)));
});

test('mensagem nova reabre conversa oculta e saldo insuficiente não grava envio', async () => {
  await request(b, `/conversas/${chat.id}/ocultar`, 'DELETE');
  assert.equal((await request(b, '/conversas')).data.length, 0);
  assert.equal((await request(a, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Nova conversa' })).status, 201);
  assert.equal((await request(b, '/conversas')).data[0].id, chat.id);
  await prisma.wallet.update({ where: { userId: b.id }, data: { saldoCreditos: 0 } });
  const count = await prisma.mensagem.count({ where: { conversaId: chat.id } });
  assert.equal((await request(b, '/mensagens', 'POST', { conversaId: chat.id, texto: 'Sem saldo' })).data.code, 'SALDO_INSUFICIENTE');
  assert.equal(await prisma.mensagem.count({ where: { conversaId: chat.id } }), count);
});

test('falha ao gravar mensagem desfaz o débito e o lançamento financeiro', async () => {
  await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION reject_test_message() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.texto = 'falha simulada de armazenamento' THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END $$`);
  await prisma.$executeRawUnsafe(`CREATE TRIGGER reject_test_message BEFORE INSERT ON "Mensagem" FOR EACH ROW EXECUTE FUNCTION reject_test_message()`);
  try {
    const before = await prisma.wallet.findUnique({ where: { userId: a.id } });
    const count = await prisma.walletTx.count({ where: { userId: a.id } });
    assert.equal((await request(a, '/mensagens', 'POST', { conversaId: chat.id, texto: 'falha simulada de armazenamento' })).status, 500);
    assert.equal((await prisma.wallet.findUnique({ where: { userId: a.id } })).saldoCreditos, before.saldoCreditos);
    assert.equal(await prisma.walletTx.count({ where: { userId: a.id } }), count);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER reject_test_message ON "Mensagem"');
    await prisma.$executeRawUnsafe('DROP FUNCTION reject_test_message()');
  }
});

test('envios simultâneos não gastam o mesmo saldo mais de uma vez', async () => {
  await prisma.wallet.update({ where: { userId: a.id }, data: { saldoCreditos: 1 } });
  const count = await prisma.mensagem.count({ where: { conversaId: chat.id } });
  const responses = await Promise.all(Array.from({ length: 4 }, () => request(a, '/mensagens', 'POST', {
    conversaId: chat.id, texto: 'Envio simultâneo',
  })));
  assert.equal(responses.filter((r) => r.status === 201).length, 1);
  assert.equal(responses.filter((r) => r.status === 402 && r.data.custo === 1).length, 3);
  assert.equal((await prisma.wallet.findUnique({ where: { userId: a.id } })).saldoCreditos, 0);
  assert.equal(await prisma.mensagem.count({ where: { conversaId: chat.id } }), count + 1);
});

test('áudio exige liberação do destinatário e dois toques simultâneos cobram uma vez', async () => {
  const audio = await request(a, '/mensagens/audio', 'POST', { conversaId: chat.id, mediaPath: 'test/audio.m4a', duracao: 3 });
  assert.equal(audio.status, 201);
  const id = audio.data.id;
  const mine = (await request(a, `/conversas/${chat.id}/mensagens`)).data.mensagens.find((m) => m.id === id);
  assert.equal(mine.locked, false); assert.ok(mine.audioUrl);
  const locked = (await request(b, `/conversas/${chat.id}/mensagens`)).data.mensagens.find((m) => m.id === id);
  assert.equal(locked.locked, true); assert.equal(locked.audioUrl, null); assert.equal(locked.mediaPath, null);
  assert.equal((await request(outsider, `/mensagens/${id}/desbloquear`, 'POST', {})).status, 403);
  assert.equal((await request(b, `/mensagens/${id}/desbloquear`, 'POST', {})).status, 402);
  await prisma.wallet.update({ where: { userId: b.id }, data: { saldoCreditos: 50 } });
  const releases = await Promise.all(Array.from({ length: 2 }, () => request(b, `/mensagens/${id}/desbloquear`, 'POST', {})));
  assert.ok(releases.every((r) => r.status === 200));
  assert.equal((await prisma.wallet.findUnique({ where: { userId: b.id } })).saldoCreditos, 40);
  assert.equal(await prisma.walletTx.count({ where: { userId: b.id, origem: 'MIDIA_UNLOCK', refId: id } }), 1);
  const unlocked = (await request(b, `/conversas/${chat.id}/mensagens`)).data.mensagens.find((m) => m.id === id);
  assert.equal(unlocked.locked, false); assert.ok(unlocked.audioUrl);
  assert.equal((await request(b, `/mensagens/${id}/midia`)).data.locked, false);
  await request(b, `/mensagens/${id}/desbloquear`, 'POST', {});
  assert.equal((await prisma.wallet.findUnique({ where: { userId: b.id } })).saldoCreditos, 40);
});

test('foto não vaza pela miniatura ou encaminhamento e só cobra uma vez', async () => {
  const sent = await request(a, '/mensagens/foto','POST',{conversaId:chat.id,mediaPath:'test/privada.jpg', custoMoedas:0});
  assert.equal(sent.status,201);
  const id = sent.data.id;
  const list = async user => (await request(user, '/conversas/'+chat.id+'/mensagens')).data.mensagens.find(m=>m.id===id);
  assert.ok((await list(a)).mediaUrl);
  const locked = await list(b);
  assert.equal(locked.locked,true);
  assert.equal(locked.custoMoedas,10);
  assert.ok(!JSON.stringify(locked).includes('privada.jpg'));
  const path = '/mensagens/'+id;
  assert.equal((await request(b,path+'/midia')).data.thumbUrl,null);
  assert.equal((await request(b,'/mensagens/encaminhar','POST',{mensagemId:id,conversaIdDestino:chat.id})).status,403);
  await prisma.wallet.update({where:{userId:b.id},data:{saldoCreditos:30}});
  const responses = await Promise.all([1,2].map(()=>request(b,path+'/desbloquear','POST',{})));
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  assert.equal((await prisma.wallet.findUnique({where:{userId:b.id}})).saldoCreditos,20);
  assert.ok((await list(b)).mediaUrl);
});
