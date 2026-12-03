import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import gifts from '../src/routes/presente.routes.js';
import creators from '../src/routes/criadora.routes.js';
import lives from '../src/routes/lives.routes.js';
const url=new URL(process.env.DATABASE_URL || 'http://invalid');
if(process.env.GIFT_INTEGRATION_TEST!=='true'||!['localhost','127.0.0.1'].includes(url.hostname)||!url.pathname.endsWith('_test'))throw new Error('Use GIFT_INTEGRATION_TEST=true e banco local descartável terminado em _test.');
const prefix='gift-wallet-'+Date.now();let sender,recipient,other,chat,gift,server,base;const emitted=[];let socketFailure=false;
async function request(user,path,method='GET',body){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:`Bearer ${assinarToken({id:user.id})}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};}
const snapshot=async()=>({wallets:await prisma.wallet.findMany({where:{userId:{in:[sender.id,recipient.id]}} ,orderBy:{userId:'asc'}}),ledger:await prisma.walletTx.count({where:{userId:{in:[sender.id,recipient.id]}}}),fees:await prisma.platformRevenue.count({where:{payerId:sender.id}}),sent:await prisma.presenteEnviado.count({where:{conversaId:chat.id}}),messages:await prisma.mensagem.count({where:{conversaId:chat.id}})});
before(async()=>{
 process.env.CREATOR_CREDITO_VALOR_CENTAVOS='2';process.env.LIVE_PLATFORM_FEE_PERCENT='90';
 [sender,recipient,other]=await Promise.all(['sender','recipient','other'].map((name,index)=>prisma.usuario.create({data:{email:`${prefix}-${name}@example.invalid`,senhaHash:'unused',creatorStatus:index===1?'APROVADA':'NAO_SOLICITADO',perfil:{create:{nome:name,genero:index===1?'FEMININO':'MASCULINO',nascimento:new Date('1996-01-01')}},wallet:{create:{saldoCreditos:index===0?1000:0}}}})));
 const match=await prisma.match.create({data:{usuarioAId:sender.id,usuarioBId:recipient.id}});chat=await prisma.conversa.create({data:{matchId:match.id}});
 gift=await prisma.presente.create({data:{nome:prefix,custoCreditos:100,minutos:0,ativo:true}});
 const app=express();app.use(express.json());app.set('io',{to:()=>({emit:()=>{}}),_dp:{emitToUser:(...args)=>{if(socketFailure)throw new Error('socket unavailable');emitted.push(args)}}});app.use('/presentes',gifts);app.use('/criadora',creators);app.use('/lives',lives);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{if(server)await new Promise(r=>server.close(r));await prisma.platformRevenue.deleteMany({where:{payerId:sender.id}});await prisma.giftCredito.deleteMany({where:{remetenteId:sender.id}});await prisma.usuario.deleteMany({where:{email:{startsWith:prefix}}});await prisma.presente.deleteMany({where:{nome:prefix}});await prisma.$disconnect();});
test('presente de 100: débito 100, crédito líquido 60, taxa 40 e conversão de R$ 1,20',async()=>{
 await prisma.conversaOculta.create({data:{usuarioId:recipient.id,conversaId:chat.id}});
 const r=await request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id});assert.equal(r.status,200);assert.equal(r.data.saldoCreditos,900);assert.equal(r.data.valorRecebidoCreditos,60);assert.equal(r.data.taxaPlataformaCreditos,40);assert.equal(r.data.valorRecebidoCentavos,120);
 const id=r.data.enviado.id;
 const debit=await prisma.walletTx.findFirst({where:{userId:sender.id,origem:'PRESENTE',refId:id}});assert.equal(debit.valor,100);
 const credit=await prisma.walletTx.findFirst({where:{userId:recipient.id,origem:'CHAT_PRESENTE_RECEBIDO',refId:id}});assert.equal(credit.valor,60);
 const fee=await prisma.platformRevenue.findFirst({where:{refId:id}});assert.equal(fee.valorCreditos,40);assert.equal(fee.percentual,40);
 assert.equal(await prisma.conversaOculta.count({where:{conversaId:chat.id}}),0);
 assert.ok(emitted.some(([id,event,p])=>id===recipient.id&&event==='wallet:update'&&p.saldoCreditos===60));
 const f=await request(recipient,'/criadora/financeiro');assert.equal(f.status,200);assert.equal(f.data.ganhos.chat.creditos,60);assert.equal(f.data.ganhos.chat.valorCentavos,120);assert.equal(f.data.ganhos.creditos,60);assert.equal(f.data.carteira.disponivelCentavos,120);assert.equal(f.data.ganhos.taxaPlataformaCreditos,40);assert.equal(f.data.ganhos.brutoRegistradoCreditos,100);assert.equal(f.data.configuracao.taxaPlataformaPercent,40);assert.equal(f.data.resumo7Dias.reduce((n,d)=>n+d.creditos,0),60);
});
test('recarga não aparece como ganho; histórico de chat e live é somado uma vez',async()=>{
 await prisma.walletTx.create({data:{userId:recipient.id,tipo:'CREDIT',origem:'COMPRA',valor:500}});
 await prisma.walletTx.create({data:{userId:recipient.id,tipo:'CREDIT',origem:'LIVE_PRESENTE_RECEBIDO',valor:30}});
 await prisma.wallet.update({where:{userId:recipient.id},data:{saldoCreditos:{increment:530}}});
 const f=(await request(recipient,'/criadora/financeiro')).data;assert.equal(f.ganhos.creditos,90);assert.equal(f.ganhos.chat.creditos,60);assert.equal(f.ganhos.lives.creditos,30);assert.equal(f.ganhos.valorCentavosEstimado,180);
});
test('falha no fim da transação desfaz débito, crédito, taxa, presente e mensagem',async()=>{
 const before=await snapshot();const count=emitted.length;
 await prisma.$executeRawUnsafe(`CREATE FUNCTION fail_gift_${process.pid}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'gift test failure'; END; $$ LANGUAGE plpgsql;`);
 await prisma.$executeRawUnsafe(`CREATE TRIGGER gift_failure_${process.pid} BEFORE INSERT ON "Mensagem" FOR EACH ROW WHEN (NEW."conversaId"='${chat.id}' AND NEW.tipo='PRESENTE') EXECUTE FUNCTION fail_gift_${process.pid}();`);
 try{assert.equal((await request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id})).status,500);assert.deepEqual(await snapshot(),before);assert.equal(emitted.length,count);}
 finally{await prisma.$executeRawUnsafe(`DROP TRIGGER gift_failure_${process.pid} ON "Mensagem"`);await prisma.$executeRawUnsafe(`DROP FUNCTION fail_gift_${process.pid}()`);}
});
test('saldo insuficiente, presente inativo e terceiro não criam repasses',async()=>{
 await prisma.wallet.update({where:{userId:sender.id},data:{saldoCreditos:99}});const before=await snapshot();
 const insufficient=await request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id});assert.equal(insufficient.status,402);assert.equal(insufficient.data.saldoCreditos,99);assert.deepEqual(await snapshot(),before);
 assert.equal((await request(other,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id})).status,403);
 await prisma.presente.update({where:{id:gift.id},data:{ativo:false}});assert.equal((await request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id})).status,404);await prisma.presente.update({where:{id:gift.id},data:{ativo:true}});
 assert.equal((await request(other,'/criadora/financeiro')).status,403);assert.equal((await request(null,'/criadora/financeiro')).status,401);
});
test('envios concorrentes não gastam o mesmo saldo duas vezes',async()=>{
 await prisma.wallet.update({where:{userId:sender.id},data:{saldoCreditos:100}});
 const prior=await prisma.wallet.findUnique({where:{userId:recipient.id}});
 const results=await Promise.all([request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id}),request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,402]);assert.equal((await prisma.wallet.findUnique({where:{userId:sender.id}})).saldoCreditos,0);assert.equal((await prisma.wallet.findUnique({where:{userId:recipient.id}})).saldoCreditos,prior.saldoCreditos+60);
});

test('presente e gorjeta de live seguem os mesmos 60/40 e entram no resumo líquido',async()=>{
 await prisma.wallet.update({where:{userId:sender.id},data:{saldoCreditos:1000}});
 const live=await prisma.live.create({data:{hostId:recipient.id,titulo:'Teste financeiro'}});await prisma.liveViewer.create({data:{liveId:live.id,viewerId:sender.id}});
 const prior=(await request(recipient,'/criadora/financeiro')).data;
 for(const body of [{presenteId:gift.id},{valorCreditos:100}]){const r=await request(sender,`/lives/${live.id}/presentear`,'POST',body);assert.equal(r.status,200);assert.equal(r.data.evento.valorCriadoraCreditos,60);assert.equal(r.data.evento.taxaPlataformaCreditos,40);}
 const after=(await request(recipient,'/criadora/financeiro')).data;assert.equal(after.ganhos.lives.creditos,prior.ganhos.lives.creditos+120);assert.equal(after.ganhos.valorCentavosEstimado,prior.ganhos.valorCentavosEstimado+240);assert.equal(after.ganhos.taxaPlataformaCreditos,prior.ganhos.taxaPlataformaCreditos+80);
});
test('notificação indisponível não transforma presente confirmado em erro',async()=>{
 await prisma.wallet.update({where:{userId:sender.id},data:{saldoCreditos:100}});const before=(await prisma.wallet.findUnique({where:{userId:recipient.id}})).saldoCreditos;
 socketFailure=true;
 try{const r=await request(sender,'/presentes/enviar','POST',{conversaId:chat.id,presenteId:gift.id});assert.equal(r.status,200);assert.equal(r.data.saldoCreditos,0);assert.equal((await prisma.wallet.findUnique({where:{userId:recipient.id}})).saldoCreditos,before+60);}finally{socketFailure=false;}
});
