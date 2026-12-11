import 'dotenv/config';
import { mpGetAccount, verificarPix } from '../src/utils/mercadopago.js';
import { paymentConfig, assertAccountIdentity } from '../src/utils/paymentConfig.js';
try {
  const cfg = paymentConfig();
  if (cfg.missing.length) throw new Error('Preencha no .env privado: ' + cfg.missing.join(', '));
  const account=await mpGetAccount();
  assertAccountIdentity(account);
  console.log(await verificarPix().catch(() => "Consulta Pix inconclusiva. Verifique os meios de pagamento na conta."));
  console.log(cfg.legacy ? 'Credencial existente validada com a conta recebedora no Mercado Pago.' : cfg.mode === 'production' ? 'Conta recebedora corresponde ao ID e ao CNPJ configurados.' : 'ID da conta de testes corresponde ao configurado.');
  console.log('Nenhuma cobrança ou transferência foi criada.');
  console.log('Recebimentos '+(cfg.enabled?'ativados':'ainda desativados')+'. Ambiente: '+(cfg.mode || 'compatibilidade existente')+'.');
} catch(error) { console.error(error.statusCode ? error.message : (error?.message?.startsWith('Preencha') || error?.message?.startsWith('Não foi possível') ? error.message : 'Não foi possível verificar os recebimentos. Confira a configuração e a conexão.')); process.exitCode=1; }
