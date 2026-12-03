import { creditsToCentavos } from '../utils/creatorFinance.js';
export const CREATOR_EARNING_ORIGINS = ['LIVE_MINUTO', 'LIVE_PRESENTE_RECEBIDO', 'LIVE_GORJETA_RECEBIDA', 'LIVE', 'CHAT_PRESENTE_RECEBIDO'];
const businessDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
function amount(creditos) { return { creditos, valorCentavos: creditsToCentavos(creditos) }; }
export function creatorSummary(groups, fees, recent, now = new Date()) {
  const totals = new Map(groups.map(row => [row.origem, Number(row._sum?.valor || 0)]));
  const feeTotals = new Map(fees.map(row => [row.origem, Number(row._sum?.valorCreditos || 0)]));
  const chat = totals.get('CHAT_PRESENTE_RECEBIDO') || 0;
  const lives = CREATOR_EARNING_ORIGINS.filter(key => key !== 'CHAT_PRESENTE_RECEBIDO').reduce((sum,key) => sum + (totals.get(key) || 0), 0);
  const platform = [...feeTotals.values()].reduce((sum,value) => sum + value, 0);
  const today = new Date(businessDate.format(now) + 'T12:00:00Z');
  const resumo7Dias = Array.from({ length: 7 }, (_,index) => {
    const day = new Date(today.getTime() - (6-index) * 86400000);
    const data = day.toISOString().slice(0,10);
    const creditos = recent.filter(row => businessDate.format(new Date(row.criadoEm)) === data).reduce((sum,row) => sum + Number(row.valor), 0);
    return { data, dia: day.toLocaleDateString('pt-BR', { weekday:'short', timeZone:'UTC' }).replace('.', ''), ...amount(creditos) };
  });
  return {
    ganhos: { creditos: chat+lives, eventos: groups.reduce((sum,row) => sum + Number(row._count?.id || 0), 0), valorCentavosEstimado: creditsToCentavos(chat+lives),
      chat: amount(chat), lives: amount(lives), taxaPlataformaCreditos: platform, brutoRegistradoCreditos: chat+lives+platform },
    resumo7Dias,
  };
}
