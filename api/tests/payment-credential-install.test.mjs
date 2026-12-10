import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {configurarMercadoPago} from '../scripts/configurar-mercadopago.js';
const token='APP_USR-local-dummy-not-real';
const original='DATABASE_URL=private-db\nMP_ACCESS_TOKEN=old-placeholder\nMP_WEBHOOK_SECRET=private-webhook\nAPP_URL=https://example.invalid\nWEB_URL=https://example.invalid\n';
const company={id:123,identification:{type:'CNPJ',number:'12345678000100'},company:{corporate_name:'Empresa de teste'}};
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'mp-install-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));const envPath=join(dir,'.env');await writeFile(envPath,original,{mode:0o600});return envPath;}
test('instala token somente após validar CNPJ e preserva webhook, banco e backup privado',async t=>{
 const envPath=await fixture(t);let sent;
 const result=await configurarMercadoPago({envPath,token,fetchImpl:async(url,options)=>{assert.equal(url,'https://api.mercadopago.com/users/me');sent=options.headers.Authorization;return Response.json(company);}});
 assert.equal(sent,'Bearer '+token);const updated=await readFile(envPath,'utf8');assert.ok(updated.includes(token));assert.ok(updated.includes('DATABASE_URL=private-db'));assert.ok(updated.includes('MP_WEBHOOK_SECRET=private-webhook'));
 assert.equal(await readFile(result.backup,'utf8'),original);assert.equal((await stat(result.backup)).mode & 0o777,0o600);assert.equal((await stat(envPath)).mode & 0o777,0o600);
 assert.ok(!JSON.stringify(result).includes(token));assert.ok(!JSON.stringify(result).includes('12345678000100'));
});
test('credencial rejeitada, CPF ou falha de conexão não alteram configuração',async t=>{
 for(const fetchImpl of [async()=>Response.json({}, {status:401}),async()=>Response.json({...company,identification:{type:'CPF',number:'12345678900'}}),async()=>{throw new Error('network');}]){
  const envPath=await fixture(t);await assert.rejects(configurarMercadoPago({envPath,token,fetchImpl}));assert.equal(await readFile(envPath,'utf8'),original);
 }
});
test('não sobrescreve desativação explícita nem configuração estrita de outro recebedor',async t=>{
 for(const extra of ['PAGAMENTOS_HABILITADOS=false\n','MP_ENVIRONMENT=production\nMP_COLLECTOR_ID=456\nRECEBEDOR_CNPJ=12345678000100\nRECEBEDOR_RAZAO_SOCIAL=Outra empresa\n']){
  const envPath=await fixture(t);await writeFile(envPath,original+extra);await assert.rejects(configurarMercadoPago({envPath,token,fetchImpl:async()=>Response.json(company)}));assert.equal(await readFile(envPath,'utf8'),original+extra);
 }
});
