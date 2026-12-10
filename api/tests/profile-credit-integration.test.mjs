import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {prisma} from '../src/prisma.js';
import {assinarToken} from '../src/utils/jwt.js';
import carteira from '../src/routes/carteira.routes.js';
import curtida from '../src/routes/curtida.routes.js';
const url=new URL(process.env.DATABASE_URL || 'http://invalid');
if(process.env.PROFILE_CREDIT_TEST!=='true'||!['localhost','127.0.0.1'].includes(url.hostname)||!url.pathname.endsWith('_test'))throw new Error('Use banco local descartável e PROFILE_CREDIT_TEST=true.');
let users,server,base;
async function request(path,body,actor=users[0],method='POST'){
 const result=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(actor?{Authorization:`Bearer ${assinarToken({id:actor.id})}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:result.status,data:await result.json()};
}
before(async()=>{
 users=await Promise.all([0,1,2].map(i=>prisma.usuario.create({data:{email:`profile-credit-${Date.now()}-${i}@example.invalid`,senhaHash:'unused',ativo:true}})));
 await prisma.wallet.create({data:{userId:users[0].id,saldoCreditos:100}});
 const app=express();app.use(express.json());app.use('/carteira',carteira);app.use('/curtidas',curtida);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{
 if(server)await new Promise(r=>server.close(r));
 if(users){const ids=users.map(u=>u.id);await prisma.giftCredito.deleteMany({where:{remetenteId:{in:ids}}});await prisma.usuario.deleteMany({where:{id:{in:ids}}});}
 await prisma.$disconnect();
});
test('transferência rejeita sessão ausente, autoenvio, zero e frações',async()=>{
 const path='/carteira/presentear';assert.equal((await request(path,{destinatarioId:users[1].id,valor:1},null)).status,401);
 for(const valor of [0,-1,1.5,'1e999'])assert.equal((await request(path,{destinatarioId:users[1].id,valor})).status,400);
 assert.equal((await request(path,{destinatarioId:users[0].id,valor:1})).status,400);
 assert.equal((await prisma.wallet.findUnique({where:{userId:users[0].id}})).saldoCreditos,100);
});
test('destinatário inativo ou bloqueado nos dois sentidos não recebe',async()=>{
 const target=users[2];await prisma.usuario.update({where:{id:target.id},data:{ativo:false}});
 assert.equal((await request('/carteira/presentear',{destinatarioId:target.id,valor:1})).status,404);
 await prisma.usuario.update({where:{id:target.id},data:{ativo:true}});
 for(const [deUsuarioId,paraUsuarioId] of [[users[0].id,target.id],[target.id,users[0].id]]){
  await prisma.bloqueio.create({data:{deUsuarioId,paraUsuarioId}});
  assert.equal((await request('/carteira/presentear',{destinatarioId:target.id,valor:1})).status,403);
  await prisma.bloqueio.deleteMany({where:{deUsuarioId,paraUsuarioId}});
 }
});
test('envios concorrentes não gastam o mesmo saldo e mantêm extratos consistentes',async()=>{
 const payload={destinatarioId:users[1].id,valor:70};
 const replies=await Promise.all([request('/carteira/presentear',payload),request('/carteira/presentear',payload)]);
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,400]);
 assert.equal((await prisma.wallet.findUnique({where:{userId:users[0].id}})).saldoCreditos,30);
 assert.equal((await prisma.wallet.findUnique({where:{userId:users[1].id}})).saldoCreditos,70);
 assert.equal(await prisma.giftCredito.count({where:{remetenteId:users[0].id}}),1);
 assert.equal(await prisma.walletTx.count({where:{userId:{in:users.map(u=>u.id)}}}),2);
});
test('retirar curtida remove apenas a própria direção e aceita repetição',async()=>{
 const [a,b]=users;
 await prisma.curtida.createMany({data:[{deUsuarioId:a.id,paraUsuarioId:b.id},{deUsuarioId:b.id,paraUsuarioId:a.id}]});
 assert.equal((await request(`/curtidas/${b.id}`,{deUsuarioId:b.id},null,'DELETE')).status,401);
 assert.equal((await request(`/curtidas/${b.id}`,{deUsuarioId:b.id},a,'DELETE')).status,200);
 assert.equal((await request(`/curtidas/${b.id}`,undefined,a,'DELETE')).status,200);
 assert.equal(await prisma.curtida.count({where:{deUsuarioId:a.id,paraUsuarioId:b.id}}),0);
 assert.equal(await prisma.curtida.count({where:{deUsuarioId:b.id,paraUsuarioId:a.id}}),1);
});
