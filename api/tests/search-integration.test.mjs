import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../src/prisma.js';
import { assinarToken } from '../src/utils/jwt.js';
import routes from '../src/routes/busca.routes.js';
const url = new URL(process.env.DATABASE_URL || 'http://invalid');
if (process.env.SEARCH_INTEGRATION_TEST !== 'true' || !['localhost','127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('Use SEARCH_INTEGRATION_TEST=true com banco local terminado em _test.');
const prefix = `search-test-${Date.now()}`;
let server, base, viewer, near, far, noLocation, invisible, blocked;
async function request(user, path, method='GET', body) {
  const response = await fetch(base + path, {method, headers:{'Content-Type':'application/json', ...(user ? {Authorization:`Bearer ${assinarToken({id:user.id})}`} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  return {status:response.status,data:await response.json()};
}
before(async () => {
  const create = (name, latitude, longitude, extra={}) => prisma.usuario.create({data:{email:`${prefix}-${name}@example.invalid`,senhaHash:'unused', ...extra,
    perfil:{create:{nome:name,cidade:'São Paulo',estado:'SP',genero:'FEMININO',nascimento:new Date('1996-06-01')}},
    ...(latitude == null ? {} : {localizacaoAproximada:{create:{latitude,longitude}}}) }});
  [viewer,near,far,noLocation,invisible,blocked] = await Promise.all([create('viewer',null),create('near',-23.5,-46.6),create('far',48.9,2.3),create('without',null),create('invisible',-23.5,-46.6,{isInvisivel:true}),create('blocked',-23.5,-46.6)]);
  await prisma.bloqueio.create({data:{deUsuarioId:blocked.id,paraUsuarioId:viewer.id}});
  const app = express(); app.use(express.json());
  app.get('/api/', (req,res) => req.query.q === 'Failure' ? res.status(503).json({}) : res.json({features:[{geometry:{type:'Point',coordinates:[2.3,48.9]},properties:{name:'Paris',country:'France'}}]}));
  app.use('/busca',routes);
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;process.env.GEOCODING_URL=base;
});
after(async()=>{if(server)await new Promise(r=>server.close(r));await prisma.usuario.deleteMany({where:{email:{startsWith:prefix}}});await prisma.$disconnect();});
test('destino e raio mudam os perfis de fato, com exclusões e sem fallback fora da área',async()=>{
  const sp=await request(viewer,'/busca?latitude=-23.5&longitude=-46.6&raioKm=10');assert.equal(sp.status,200);assert.deepEqual(sp.data.data.map(u=>u.id),[near.id]);
  assert.equal(sp.data.data[0].latitude,undefined); assert.equal(sp.data.data[0].localizacaoAproximada,undefined);
  const paris=await request(viewer,'/busca?latitude=48.9&longitude=2.3&raioKm=10');assert.deepEqual(paris.data.data.map(u=>u.id),[far.id]);
  const empty=await request(viewer,'/busca?latitude=0&longitude=0&raioKm=10');assert.deepEqual(empty.data.data,[]);
  const narrow=await request(viewer,'/busca?latitude=-23.4&longitude=-46.6&raioKm=2');assert.deepEqual(narrow.data.data,[]);
  const wide=await request(viewer,'/busca?latitude=-23.4&longitude=-46.6&raioKm=50');assert.deepEqual(wide.data.data.map(u=>u.id),[near.id]);
});
test('preferências sobrevivem nova requisição e ficam isoladas por conta',async()=>{
  const prefs={latitude:-23.5,longitude:-46.6,raioKm:50,destino:'São Paulo, Brasil',idadeMin:20,idadeMax:40,genero:'F',somenteVerificados:true,destinosRecentes:[{latitude:-23.5,longitude:-46.6,raioKm:50,destino:'São Paulo'}]};
  assert.equal((await request(viewer,'/busca/preferencias','PUT',prefs)).status,200);
  const saved=(await request(viewer,'/busca/preferencias')).data; assert.equal(saved.destino,prefs.destino);assert.equal(saved.raioKm,50);assert.equal(saved.genero,'FEMININO');assert.equal(saved.destinosRecentes.length,1);
  const other=(await request(near,'/busca/preferencias')).data;assert.equal(other.latitude,null);assert.equal(other.destinosRecentes.length,0);
  assert.equal((await request(viewer,'/busca/preferencias','PUT',{idadeMin:50,idadeMax:20})).status,400);
  assert.equal((await request(viewer,'/busca/preferencias')).data.destino,prefs.destino);
  assert.equal((await request(viewer,'/busca/preferencias','PUT',{})).status,200);assert.equal((await request(viewer,'/busca/preferencias')).data.latitude,null);
});
test('autenticação e validação em busca, destinos e preferências',async()=>{
  for(const path of ['/busca','/busca/preferencias','/busca/destinos?q=Paris'])assert.equal((await request(null,path)).status,401);
  for(const query of ['latitude=1','latitude=&longitude=0&raioKm=10','latitude=0&longitude=0&raioKm=0'])assert.equal((await request(viewer,'/busca?'+query)).status,400);
  assert.equal((await request(viewer,'/busca/destinos?q=a')).status,400);
});

test('busca de cidade oferece coordenadas utilizáveis e erro explícito se provedor falhar',async()=>{
  const found=await request(viewer,'/busca/destinos?q=Paris');assert.equal(found.status,200);assert.equal(found.data.data[0].destino,'Paris, France');
  const place=found.data.data[0];const feed=await request(viewer,`/busca?latitude=${place.latitude}&longitude=${place.longitude}&raioKm=10`);assert.deepEqual(feed.data.data.map(u=>u.id),[far.id]);
  assert.equal((await request(viewer,'/busca/destinos?q=Failure')).status,503);
});
