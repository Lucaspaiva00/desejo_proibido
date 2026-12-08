import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { paymentConfig, safePaymentConfiguration, assertCheckoutConfigured, assertPaymentReceiver, assertAccountIdentity } from '../src/utils/paymentConfig.js';
import { assertWebhookSecret } from '../src/utils/mercadopago.js';
const settings={MP_ACCESS_TOKEN:'test-placeholder-not-real',MP_WEBHOOK_SECRET:'signature-test-only',MP_COLLECTOR_ID:'123',MP_ENVIRONMENT:'production',RECEBEDOR_CNPJ:'12.345.678/0001-00',RECEBEDOR_RAZAO_SOCIAL:'Empresa de teste',APP_URL:'https://example.invalid',WEB_URL:'https://example.invalid',PAGAMENTOS_HABILITADOS:'false'};
function withEnv(callback){const before={...process.env};Object.assign(process.env,settings);try{return callback()}finally{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);}}
test('sem dados reais fica incompleto e checkout desativado',()=>{
 assert.equal(paymentConfig({}).enabled,false);assert.ok(paymentConfig({}).missing.includes('MP_ACCESS_TOKEN'));
 withEnv(()=>assert.throws(assertCheckoutConfigured,/não ativados/));
});
test('configuração administrativa não expõe credenciais, chave PIX ou CNPJ completo',()=>withEnv(()=>{
 process.env.RECEBEDOR_PIX_CHAVE='private-reference';const safe=safePaymentConfiguration();const json=JSON.stringify(safe);assert.ok(!json.includes(settings.MP_ACCESS_TOKEN));assert.ok(!json.includes(settings.MP_WEBHOOK_SECRET));assert.ok(!json.includes('private-reference'));assert.ok(!json.includes(settings.RECEBEDOR_CNPJ));assert.equal(safe.ativado,false);
}));
test('recebedor, ambiente e titularidade precisam coincidir',()=>withEnv(()=>{
 const pay={id:10,collector_id:123,live_mode:true};assert.doesNotThrow(()=>assertPaymentReceiver(pay,10));
 for(const changed of [{...pay,collector_id:456},{...pay,live_mode:false},{...pay,id:20}])assert.throws(()=>assertPaymentReceiver(changed,10));
 assert.doesNotThrow(()=>assertAccountIdentity({id:123,identification:{type:'CNPJ',number:'12345678000100'}}));
 assert.throws(()=>assertAccountIdentity({id:123,identification:{type:'CPF',number:'12345678000100'}}));assert.throws(()=>assertAccountIdentity({id:456}));
}));
test('assinatura oficial valida query/corpo e não aceita segredo antigo na URL',()=>withEnv(()=>{
 const request={headers:{'x-request-id':'request-test'},query:{'data.id':'123'},body:{data:{id:'123'}}};const ts='1234567890';const hash=createHmac('sha256',settings.MP_WEBHOOK_SECRET).update(`id:123;request-id:request-test;ts:${ts};`).digest('hex');request.headers['x-signature']=`ts=${ts},v1=${hash}`;
 assert.equal(assertWebhookSecret(request),'123');
 assert.throws(()=>assertWebhookSecret({...request,headers:{...request.headers,'x-signature':`ts=${ts},v1=${'0'.repeat(64)}`}}));
 assert.throws(()=>assertWebhookSecret({...request,body:{data:{id:'456'}}}));assert.throws(()=>assertWebhookSecret({...request,headers:{}}));assert.throws(()=>assertWebhookSecret({headers:{},query:{secret:settings.MP_WEBHOOK_SECRET}}));
 delete process.env.MP_WEBHOOK_SECRET;assert.throws(()=>assertWebhookSecret(request),error=>error.statusCode===503);
}));
test('instalação anterior mantém checkout sem variáveis CNPJ; false explícito continua bloqueando',()=>withEnv(()=>{
 for(const key of ['PAGAMENTOS_HABILITADOS','MP_ENVIRONMENT','MP_COLLECTOR_ID','RECEBEDOR_CNPJ','RECEBEDOR_RAZAO_SOCIAL'])delete process.env[key];
 const cfg=assertCheckoutConfigured();assert.equal(cfg.legacy,true);assert.equal(cfg.enabled,true);
 assert.equal(assertAccountIdentity({id:123}),'123');
 assert.doesNotThrow(()=>assertPaymentReceiver({id:1,collector_id:123,live_mode:true},1,{id:123}));
 assert.throws(()=>assertPaymentReceiver({id:1,collector_id:456,live_mode:true},1,{id:123}));
 const req={query:{secret:settings.MP_WEBHOOK_SECRET},headers:{},body:{data:{id:'123'}}};
 assert.equal(assertWebhookSecret(req),'123');
 assert.throws(()=>assertWebhookSecret({...req,query:{secret:'incorrect'}}));
 assert.throws(()=>assertWebhookSecret({...req,headers:{'x-signature':'invalid'}}));
 process.env.PAGAMENTOS_HABILITADOS='false';assert.throws(assertCheckoutConfigured,/não ativados/);
}));
test('migração parcialmente preenchida não cai silenciosamente na compatibilidade',()=>withEnv(()=>{
 for(const key of ['PAGAMENTOS_HABILITADOS','MP_ENVIRONMENT','MP_COLLECTOR_ID','RECEBEDOR_CNPJ','RECEBEDOR_RAZAO_SOCIAL'])delete process.env[key];
 process.env.MP_COLLECTOR_ID='123';assert.equal(paymentConfig().legacy,false);assert.throws(assertCheckoutConfigured,/incompleta/);
}));
