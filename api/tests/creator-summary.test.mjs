import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCreatorCredits, creatorCommissionPercent, creditsToCentavos, publicFinanceConfig } from '../src/utils/creatorFinance.js';
import { creatorSummary } from '../src/services/creatorSummary.js';
test('regra 60/40 não pode ser alterada por configuração antiga e conserva créditos',()=>{
 const previous=process.env.LIVE_PLATFORM_FEE_PERCENT;process.env.LIVE_PLATFORM_FEE_PERCENT='90';
 try {assert.equal(creatorCommissionPercent(),40);assert.equal(publicFinanceConfig().percentualCriadora,60);
  assert.deepEqual(splitCreatorCredits(100),{bruto:100,criadora:60,plataforma:40,percentual:40});
  for(const gross of [0,1,8,12,15,25,50,95,100,125,999]){const s=splitCreatorCredits(gross);assert.equal(s.criadora+s.plataforma,gross);assert.equal(s.plataforma,Math.floor(gross*0.4));}
 }finally{if(previous===undefined)delete process.env.LIVE_PLATFORM_FEE_PERCENT;else process.env.LIVE_PLATFORM_FEE_PERCENT=previous;}
});
test('conversão usa cotação configurada sobre créditos líquidos, sem nova comissão',()=>{
 const previous=process.env.CREATOR_CREDITO_VALOR_CENTAVOS;process.env.CREATOR_CREDITO_VALOR_CENTAVOS='2';
 try {assert.equal(creditsToCentavos(splitCreatorCredits(100).criadora),120);}finally{if(previous===undefined)delete process.env.CREATOR_CREDITO_VALOR_CENTAVOS;else process.env.CREATOR_CREDITO_VALOR_CENTAVOS=previous;}
});
test('resumo separa chat e live, e respeita o dia em São Paulo no gráfico',()=>{
 const result=creatorSummary([{origem:'CHAT_PRESENTE_RECEBIDO',_sum:{valor:60},_count:{id:1}},{origem:'LIVE_PRESENTE_RECEBIDO',_sum:{valor:30},_count:{id:1}}],[{origem:'CHAT_PRESENTE_RECEBIDO',_sum:{valorCreditos:40}},{origem:'LIVE_PRESENTE_RECEBIDO',_sum:{valorCreditos:20}}],
 [{valor:60,criadoEm:new Date('2026-12-03T01:00:00Z')},{valor:30,criadoEm:new Date('2026-12-03T15:00:00Z')}],new Date('2026-12-03T15:00:00Z'));
 assert.equal(result.ganhos.creditos,90);assert.equal(result.ganhos.chat.creditos,60);assert.equal(result.ganhos.lives.creditos,30);assert.equal(result.ganhos.taxaPlataformaCreditos,60);assert.equal(result.ganhos.brutoRegistradoCreditos,150);
 assert.equal(result.resumo7Dias.length,7);assert.equal(result.resumo7Dias[6].data,'2026-12-03');assert.equal(result.resumo7Dias[5].creditos,60);assert.equal(result.resumo7Dias[6].creditos,30);
});
