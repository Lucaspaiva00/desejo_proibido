import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../src/prisma.js';
import { desativarCartaoDourado } from '../scripts/desativar-cartao-dourado.js';
import { listarPresentes, enviarPresente } from '../src/controllers/presente.controller.js';
const url = new URL(process.env.DATABASE_URL || 'http://invalid');
if (process.env.GIFT_INTEGRATION_TEST !== 'true' || !['localhost','127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw Error('Use banco local descartável _test.');
const prefix = 'catalog-removal-' + Date.now();
let users, card, vip, other, chat, sent, message;
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } }; }
before(async () => {
  users = await Promise.all(['a','b'].map(id => prisma.usuario.create({ data: { email: `${prefix}-${id}@example.invalid`, senhaHash:'test', wallet:{create:{saldoCreditos:100}} } })));
  const match = await prisma.match.create({ data: { usuarioAId:users[0].id, usuarioBId:users[1].id } });
  chat = await prisma.conversa.create({ data: { matchId:match.id } });
  card = await prisma.presente.create({ data: { nome:'Cartão VIP', imagemUrl:'/assets/presentes/cartao.png', custoCreditos:10 } });
  vip = await prisma.presente.create({ data: { nome:'VIP', imagemUrl:'/assets/presentes/vip.png', custoCreditos:120 } });
  other = await prisma.presente.create({ data: { nome:prefix, imagemUrl:'/assets/presentes/cartas.png', custoCreditos:12 } });
  sent = await prisma.presenteEnviado.create({ data: { presenteId:card.id, conversaId:chat.id, deUsuarioId:users[0].id, paraUsuarioId:users[1].id, minutos:0, custoCreditos:10 } });
  message = await prisma.mensagem.create({ data: { conversaId:chat.id, autorId:users[0].id, tipo:'PRESENTE', metaJson:{presenteId:card.id,imagemUrl:card.imagemUrl,nome:card.nome} } });
});
after(async () => {
  await prisma.usuario.deleteMany({where:{email:{startsWith:prefix}}});
  await prisma.presente.deleteMany({where:{id:{in:[card.id,vip.id,other.id]}}});
  await prisma.$disconnect();
});
test('desativa só o cartão, preserva VIP, preços, histórico e saldos; execução repetida não altera nada', async () => {
  const wallets = await prisma.wallet.findMany({where:{userId:{in:users.map(u=>u.id)}},orderBy:{userId:'asc'}});
  assert.equal((await desativarCartaoDourado(prisma)).desativados, 1);
  assert.equal((await desativarCartaoDourado(prisma)).desativados, 0);
  assert.equal((await prisma.presente.findUnique({where:{id:card.id}})).ativo, false);
  assert.deepEqual(await prisma.presente.findUnique({where:{id:vip.id}}), vip);
  assert.deepEqual(await prisma.presente.findUnique({where:{id:other.id}}), other);
  assert.deepEqual(await prisma.presenteEnviado.findUnique({where:{id:sent.id}}), sent);
  assert.deepEqual(await prisma.mensagem.findUnique({where:{id:message.id}}), message);
  assert.deepEqual(await prisma.wallet.findMany({where:{userId:{in:users.map(u=>u.id)}},orderBy:{userId:'asc'}}), wallets);
  const list = response(); await listarPresentes({}, list);
  assert.equal(list.data.some(g=>g.id===card.id), false); assert.equal(list.data.some(g=>g.id===vip.id), true);
  const send = response(); await enviarPresente({usuario:{id:users[0].id},body:{conversaId:chat.id,presenteId:card.id}}, send);
  assert.equal(send.statusCode, 404);
});
