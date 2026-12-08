import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import routes from '../src/routes/pagamentos.routes.js';
const url=new URL(process.env.DATABASE_URL || 'http://invalid');
if(process.env.PAYMENT_INTEGRATION_TEST!=='true'||!['localhost','127.0.0.1'].includes(url.hostname)||!url.pathname.endsWith('_test'))throw new Error('Use PAYMENT_INTEGRATION_TEST=true e banco local descartável terminado em _test.');
const originalFetch=globalThis.fetch;const payments=new Map();let user,server,base,lastPreference,accountId=123,paymentCalls=0;
const secret='local-webhook-secret';
async function request(path,method='GET',body,headers={}){const result=await originalFetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${assinarToken({id:user.id})}`,...headers},...(body?{body:JSON.stringify(body)}:{})});return{status:result.status,data:await result.json()};}
async function notify(id,signature=true){const ts='1234567890';const signatureHash=createHmac('sha256',secret).update(`id:${id};request-id:req-test;ts:${ts};`).digest('hex');return request('/pagamentos/webhook/mercadopago?data.id='+id,'POST',{type:'payment',data:{id}},signature?{'x-request-id':'req-test','x-signature':`ts=${ts},v1=${signatureHash}`}:{})}
async function checkout(){const r=await request('/pagamentos/checkout','POST',{packId:'OBSESSAO_100'});assert.equal(r.status,200);return r.data.pagamentoId;}
const approved=(id,reference)=>({id,external_reference:reference,collector_id:123,live_mode:true,status:'approved',transaction_amount:0.5,currency_id:'BRL'});
before(async()=>{
 Object.assign(process.env,{PAGAMENTOS_HABILITADOS:'true',MP_ENVIRONMENT:'production',MP_ACCESS_TOKEN:'local-dummy-not-a-credential',MP_WEBHOOK_SECRET:secret,MP_COLLECTOR_ID:'123',RECEBEDOR_CNPJ:'12345678000100',RECEBEDOR_RAZAO_SOCIAL:'Empresa fictícia de teste',APP_URL:'https://example.invalid',WEB_URL:'https://example.invalid'});
 globalThis.fetch=async(address,options)=>{const url=new URL(String(address));if(url.hostname==='api.mercadopago.com' && url.pathname==='/users/me')return Response.json({id:accountId,identification:{type:'CNPJ',number:'12345678000100'}});if(url.hostname==='api.mercadopago.com'){
  if(url.pathname==='/checkout/preferences'){lastPreference=JSON.parse(options.body);return Response.json({id:'pref-test',collector_id:123,init_point:'https://example.invalid/pay'});}
  if(url.pathname.startsWith('/v1/payments/')){paymentCalls++;const id=url.pathname.split('/').pop();return payments.has(id)?Response.json(payments.get(id)):Response.json({}, {status:404});}
 }throw new Error('Nenhuma chamada real de pagamento permitida neste teste.');};
 user=await prisma.usuario.create({data:{email:`payment-${Date.now()}@example.invalid`,senhaHash:'unused'}});
 const app=express();app.use(express.json());app.use('/pagamentos',routes);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{globalThis.fetch=originalFetch;if(server)await new Promise(r=>server.close(r));await prisma.usuario.delete({where:{id:user.id}});await prisma.$disconnect();});
test('desativado ou conta divergente não gera checkout nem registro de cobrança',async()=>{
 process.env.PAGAMENTOS_HABILITADOS='false';assert.equal((await request('/pagamentos/checkout','POST',{packId:'OBSESSAO_100'})).status,503);assert.equal(await prisma.pagamento.count({where:{usuarioId:user.id}}),0);process.env.PAGAMENTOS_HABILITADOS='true';
 accountId=456;assert.equal((await request('/pagamentos/checkout','POST',{packId:'OBSESSAO_100'})).status,503);assert.equal(await prisma.pagamento.count({where:{usuarioId:user.id}}),0);accountId=123;
});
test('checkout confere empresa e URL de notificação não contém segredo',async()=>{
 const id=await checkout();assert.equal(lastPreference.external_reference,id);assert.equal(lastPreference.notification_url,'https://example.invalid/api/pagamentos/webhook/mercadopago');assert.ok(!JSON.stringify(lastPreference).includes(secret));assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,0);
});
test('assinatura ausente ou segredo não configurado não consulta pagamento nem libera créditos',async()=>{
 const before=paymentCalls;assert.equal((await notify('101',false)).status,401);assert.equal(paymentCalls,before);
 delete process.env.MP_WEBHOOK_SECRET;assert.equal((await notify('101')).status,503);process.env.MP_WEBHOOK_SECRET=secret;assert.equal(paymentCalls,before);
});
test('recebedor errado, teste em produção, valor, moeda e ID incorretos são rejeitados',async()=>{
 const id=await checkout();let number=200;
 for(const changed of [{collector_id:456},{live_mode:false},{transaction_amount:0.01},{currency_id:'USD'},{id:'wrong'}]){const providerId=String(number++);payments.set(providerId,{...approved(providerId,id),...changed});assert.equal((await notify(providerId)).status,422);}
 assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,0);assert.equal((await prisma.pagamento.findUnique({where:{id}})).status,'PENDING');
});
test('pagamento pendente não libera créditos; aprovado concorrente/repetido credita uma única vez',async()=>{
 const id=await checkout(),providerId='301';payments.set(providerId,{...approved(providerId,id),status:'pending'});assert.equal((await notify(providerId)).status,200);assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,0);
 payments.set(providerId,approved(providerId,id));const replies=await Promise.all([notify(providerId),notify(providerId)]);assert.deepEqual(replies.map(r=>r.status),[200,200]);assert.equal((await notify(providerId)).status,200);
 assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,100);assert.equal(await prisma.walletTx.count({where:{userId:user.id,origem:'MERCADO_PAGO',refId:id}}),1);assert.equal((await prisma.pagamento.findUnique({where:{id}})).status,'PAID');
});
test('configuração anterior abre checkout e callback antigo credita uma vez, sempre validando provedor/recebedor',async()=>{
 const saved={...process.env};
 try {
  for(const key of ['PAGAMENTOS_HABILITADOS','MP_ENVIRONMENT','MP_COLLECTOR_ID','RECEBEDOR_CNPJ','RECEBEDOR_RAZAO_SOCIAL'])delete process.env[key];
  const before=(await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos;
  const id=await checkout(),providerId='401';
  assert.equal(new URL(lastPreference.notification_url).searchParams.get('secret'),secret);
  payments.set(providerId,approved(providerId,id));
  const callback=(query,headers={})=>request('/pagamentos/webhook/mercadopago?'+query,'POST',{data:{id:providerId}},headers);
  assert.equal((await callback('secret=wrong')).status,401);
  assert.equal((await callback('secret='+secret,{'x-signature':'invalid'})).status,401);
  payments.set(providerId,{...approved(providerId,id),collector_id:456});
  assert.equal((await callback('secret='+secret)).status,422);
  assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,before);
  payments.set(providerId,approved(providerId,id));
  const replies=await Promise.all([callback('secret='+secret),callback('secret='+secret)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.equal((await prisma.wallet.findUnique({where:{userId:user.id}})).saldoCreditos,before+100);
  assert.equal(await prisma.walletTx.count({where:{userId:user.id,refId:id}}),1);
 } finally {
  for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);
 }
});
