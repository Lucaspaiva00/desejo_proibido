import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { registerSockets } from '../src/socket.js';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import conversationRoutes from '../src/routes/conversa.routes.js';
import messageRoutes from '../src/routes/mensagem.routes.js';
const url=new URL(process.env.DATABASE_URL || 'http://invalid');
if(process.env.CONTACT_INTEGRATION_TEST !== 'true' || !['localhost','127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test'))throw new Error('Use CONTACT_INTEGRATION_TEST=true com banco local descartável terminado em _test.');
let a,b,outsider,chat,server,base,io,stop;
const sockets=[];
const prefix='contact-test-'+Date.now();
async function request(user,path,method='GET',body){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:`Bearer ${assinarToken({id:user.id})}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json()};}
before(async()=>{
 [a,b,outsider]=await Promise.all(['a','b','outsider'].map(name=>prisma.usuario.create({data:{email:`${prefix}-${name}@example.invalid`,senhaHash:'unused',wallet:{create:{saldoCreditos:200}}}})));
 const match=await prisma.match.create({data:{usuarioAId:a.id,usuarioBId:b.id}});chat=await prisma.conversa.create({data:{matchId:match.id}});
 const app=express();app.use(express.json());app.use('/conversas',conversationRoutes);app.use('/mensagens',messageRoutes);
 server=http.createServer(app);io=new Server(server,{path:'/api/socket.io'});stop=registerSockets(io);app.set('io',io);server.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;
 await request(a,`/conversas/${chat.id}/liberar`,'POST',{});await request(b,`/conversas/${chat.id}/liberar`,'POST',{});
});
after(async()=>{stop?.();for(const socket of sockets)socket.disconnect();if(io)await new Promise(r=>io.close(r));await prisma.usuario.deleteMany({where:{email:{startsWith:prefix}}});await prisma.$disconnect();});
test('envia com asteriscos, armazena sem contato original e destinatário recebe texto protegido',async()=>{
 const sent=await request(a,'/mensagens','POST',{conversaId:chat.id,texto:'Olá, meu telefone é 19998193895. Até mais!'});
 assert.equal(sent.status,201);assert.equal(sent.data.texto,'Olá, meu telefone é ***********. Até mais!');assert.equal(sent.data.textoOriginal,sent.data.texto);
 const stored=await prisma.mensagem.findUnique({where:{id:sent.data.id}});assert.equal(stored.textoOriginal,sent.data.texto);assert.equal(sent.data.msgCost,1);
 const received=await request(b,`/conversas/${chat.id}/mensagens`);const row=received.data.mensagens.find(m=>m.id===sent.data.id);assert.equal(row.textoExibido,sent.data.texto);assert.ok(!JSON.stringify(row).includes('19998193895'));
});
test('edição mascara contato e invalida tradução antiga',async()=>{
 const sent=await request(a,'/mensagens','POST',{conversaId:chat.id,texto:'Olá, tudo bem?'});
 await prisma.mensagemTraducao.create({data:{mensagemId:sent.data.id,idioma:'en',texto:'Old text'}});
 const edited=await request(a,`/mensagens/${sent.data.id}`,'PUT',{texto:'Me segue @joao.silva!'});assert.equal(edited.status,200);assert.equal(edited.data.mensagem.texto,'Me segue ***********!');
 assert.equal(await prisma.mensagemTraducao.count({where:{mensagemId:sent.data.id}}),0);
 assert.equal((await request(b,`/mensagens/${sent.data.id}`,'PUT',{texto:'@outro'})).status,403);
});
test('legados não vazam contato no histórico, textoOriginal, prévia nem tradução em cache',async()=>{
 const legacy=await prisma.mensagem.create({data:{conversaId:chat.id,autorId:a.id,tipo:'TEXTO',texto:'Meu insta: maria_999',textoOriginal:'Meu insta: maria_999',idiomaOriginal:'pt'}});
 await prisma.mensagemTraducao.create({data:{mensagemId:legacy.id,idioma:'en',texto:'Find me @maria_999'}});
 const history=await request(b,`/conversas/${chat.id}/mensagens`);const row=history.data.mensagens.find(m=>m.id===legacy.id);assert.ok(!JSON.stringify(row).includes('maria_999'));assert.ok(row.textoOriginal.includes('*'));
 const listing=await request(b,'/conversas');assert.ok(!JSON.stringify(listing.data).includes('maria_999'));
 const translation=await request(b,`/mensagens/${legacy.id}/traduzir?lang=en`);assert.equal(translation.status,200);assert.ok(!JSON.stringify(translation.data).includes('maria_999'));assert.ok(translation.data.textoTraduzido.includes('*'));
 assert.equal((await request(outsider,`/mensagens/${legacy.id}/traduzir?lang=en`)).status,403);
});
test('mensagens comuns continuam enviadas; abertura, acesso e tamanho continuam validados',async()=>{
 const normal='Tenho 25 anos, vou às 19:30. O preço é R$ 1.250,00.';const sent=await request(b,'/mensagens','POST',{conversaId:chat.id,texto:normal});assert.equal(sent.status,201);assert.equal(sent.data.texto,normal);
 assert.equal((await request(outsider,'/mensagens','POST',{conversaId:chat.id,texto:'@joao_silva'})).status,403);
 assert.equal((await request(a,'/mensagens','POST',{conversaId:chat.id,texto:'x'.repeat(10001)})).status,400);
 assert.equal((await request(null,'/mensagens','POST',{conversaId:chat.id,texto:'oi'})).status,401);
});

test('chat da live transmite somente texto mascarado e mantém controle de entrada',async()=>{
 await prisma.usuario.update({where:{id:b.id},data:{creatorStatus:'APROVADA',perfil:{create:{nome:'Host',genero:'FEMININO',nascimento:new Date('1996-01-01')}}}});
 const live=await prisma.live.create({data:{hostId:b.id,titulo:'Teste'}});
 await prisma.liveViewer.create({data:{liveId:live.id,viewerId:a.id}});
 async function socketFor(user){const socket=connect(base,{path:'/api/socket.io',auth:{token:assinarToken({id:user.id})},transports:['websocket'],forceNew:true});sockets.push(socket);await new Promise((r,j)=>{socket.once('connect',r);socket.once('connect_error',j)});return socket;}
 const host=await socketFor(b),viewer=await socketFor(a),foreign=await socketFor(outsider);
 const emit=(socket,event,payload)=>new Promise((r,j)=>socket.timeout(3000).emit(event,payload,(err,response)=>err?j(err):r(response)));
 assert.equal((await emit(host,'live:host:join',{liveId:live.id})).ok,true);assert.equal((await emit(viewer,'live:viewer:join',{liveId:live.id})).ok,true);
 const delivered=new Promise((r,j)=>{const timer=setTimeout(()=>j(new Error('Sem mensagem')),3000);host.once('live:chat',p=>{clearTimeout(timer);r(p)})});
 assert.equal((await emit(viewer,'live:chat',{liveId:live.id,texto:'Me segue @joao.silva'})).ok,true);
 assert.equal((await delivered).texto,'Me segue ***********');
 assert.equal((await emit(foreign,'live:chat',{liveId:live.id,texto:'Oi'})).ok,false);
});
