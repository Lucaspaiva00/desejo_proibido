import 'dotenv/config';
import { paymentConfig, assertAccountIdentity } from '../src/utils/paymentConfig.js';
try {
  const cfg = paymentConfig();
  if (cfg.missing.length) throw new Error('Preencha no .env privado: ' + cfg.missing.join(', '));
  const response = await fetch('https://api.mercadolibre.com/users/me', { headers:{Authorization:`Bearer ${process.env.MP_ACCESS_TOKEN}`},signal:AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Não foi possível consultar a conta recebedora (HTTP '+response.status+').');
  const account=await response.json();
  assertAccountIdentity(account);
  console.log(cfg.mode === 'production' ? 'Conta recebedora corresponde ao ID e ao CNPJ configurados.' : 'ID da conta de testes corresponde ao configurado.');
  console.log('Nenhuma cobrança ou transferência foi criada.');
  console.log('Recebimentos '+(cfg.enabled?'ativados':'ainda desativados')+'. Ambiente: '+cfg.mode+'.');
} catch(error) { console.error(error.statusCode ? error.message : (error?.message?.startsWith('Preencha') || error?.message?.startsWith('Não foi possível') ? error.message : 'Não foi possível verificar os recebimentos. Confira a configuração e a conexão.')); process.exitCode=1; }
