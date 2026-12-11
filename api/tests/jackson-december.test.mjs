import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCities } from '../src/services/searchLocation.js';
import { verificarPix } from '../src/utils/mercadopago.js';

const place = (name, countrycode, type, coordinates) => ({
  properties: {name, countrycode, type}, geometry:{type:'Point',coordinates}
});
const reply = features => ({ok:true,json: async()=>({features})});

test('destino internacional rejeita ruas brasileiras e reconhece país em português',async()=>{
  const calls = [];
  const result = await searchCities('Zurique, Suíça', async url=>{
    calls.push(url.searchParams.get('q'));
    return reply(calls.length === 1 ? [place('Rua Zurique','BR','street',[-46,-23])] :
      [place('Zürich','CH','city',[8.54,47.37]),place('Zürich','NL','village',[5,53])]);
  });
  assert.deepEqual(result,[{destino:'Zürich, Suíça',latitude:47.37,longitude:8.54}]);
});
test('cidades homônimas no mesmo país preservam a escolha manual',async()=>{
  const result = await searchCities('Santiago, Brasil',async()=>reply([
    place('Santiago','BR','city',[-54,-29]),place('Santiago','BR','town',[-42,-10]),
    place('Santiago','CL','city',[-70,-33]),place('Santiago','BR','street',[-42,-11])
  ]));
  assert.equal(result.length,2);
});
test('consulta Pix somente lê métodos e informa mínimo e ausência',async t=>{
  const old = process.env.MP_ACCESS_TOKEN;
  process.env.MP_ACCESS_TOKEN='local-test';
  t.after(()=>{if(old===undefined)delete process.env.MP_ACCESS_TOKEN;else process.env.MP_ACCESS_TOKEN=old;});
  let methods = [{id:'pix',status:'active',min_allowed_amount:1}];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,'https://api.mercadopago.com/v1/payment_methods');
    assert.equal(opts.method || 'GET','GET');
    return {ok:true,json:async()=>methods};
  });
  assert.match(await verificarPix(),/ativo.*1,00/);
  methods=[];
  assert.match(await verificarPix(),/não listado/);
});
