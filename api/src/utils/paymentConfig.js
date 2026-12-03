function fail(message, statusCode = 503) { return Object.assign(new Error(message), { statusCode }); }
export function paymentConfig(source = process.env) {
  const get = key => String(source[key] || '').trim();
  const mode = get('MP_ENVIRONMENT');
  const enabled = get('PAGAMENTOS_HABILITADOS') === 'true';
  const collectorId = get('MP_COLLECTOR_ID');
  const cnpj = get('RECEBEDOR_CNPJ').replace(/[./\-\s]/g, '').toUpperCase();
  const missing = [];
  for (const key of ['MP_ACCESS_TOKEN','MP_WEBHOOK_SECRET','MP_COLLECTOR_ID','MP_ENVIRONMENT','APP_URL','WEB_URL']) if (!get(key)) missing.push(key);
  if (mode && !['test','production'].includes(mode)) missing.push('MP_ENVIRONMENT_INVALIDO');
  if (collectorId && !/^\d+$/.test(collectorId)) missing.push('MP_COLLECTOR_ID_INVALIDO');
  for (const key of ['APP_URL','WEB_URL']) {
    try { const url = new URL(get(key)); if (mode === 'production' ? url.protocol !== 'https:' : !['http:','https:'].includes(url.protocol)) missing.push(key+'_INVALIDA'); }
    catch { if (get(key)) missing.push(key+'_INVALIDA'); }
  }
  if (mode === 'production') {
    if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj)) missing.push('RECEBEDOR_CNPJ');
    if (!get('RECEBEDOR_RAZAO_SOCIAL')) missing.push('RECEBEDOR_RAZAO_SOCIAL');
  }
  return { enabled, mode, collectorId, cnpj, legalName:get('RECEBEDOR_RAZAO_SOCIAL'), missing:[...new Set(missing)] };
}
export function assertCheckoutConfigured() {
  const cfg = paymentConfig();
  if (!cfg.enabled) throw fail('Recebimentos ainda não ativados. Aguarde a configuração da empresa.');
  if (cfg.missing.length) throw fail('Configuração de recebimentos incompleta.');
  return cfg;
}
export function safePaymentConfiguration() {
  const cfg = paymentConfig();
  return { provedor:'Mercado Pago', ativado:cfg.enabled, configurado:cfg.missing.length === 0, ambiente:cfg.mode || 'não definido', pendencias:cfg.missing,
    empresa:cfg.legalName || 'Não informada', cnpjMascarado:cfg.cnpj ? '*'.repeat(Math.max(0,cfg.cnpj.length-4))+cfg.cnpj.slice(-4) : null,
    bancoInformado:!!process.env.RECEBEDOR_BANCO, chavePixInformada:!!process.env.RECEBEDOR_PIX_CHAVE,
    aviso:'A conta recebedora é definida pela credencial do Mercado Pago. Banco e chave PIX informados não redirecionam o checkout nem automatizam os saques.' };
}
export function assertPaymentReceiver(payment, notifiedId) {
  const cfg = paymentConfig();
  if (!cfg.collectorId || !['test','production'].includes(cfg.mode)) throw fail('Recebedor ou ambiente não configurado.');
  if (String(payment.id) !== String(notifiedId) || String(payment.collector_id) !== cfg.collectorId || payment.live_mode !== (cfg.mode === 'production')) throw fail('Pagamento pertence a outro recebedor ou ambiente.',422);
}
export function assertAccountIdentity(account) {
  const cfg=paymentConfig();
  if (!cfg.collectorId || String(account.id) !== cfg.collectorId) throw fail('Credencial não corresponde ao recebedor configurado.');
  if (cfg.mode === 'production') {
    const number=String(account.identification?.number || '').replace(/[./\-\s]/g,'').toUpperCase();
    if (account.identification?.type !== 'CNPJ' || !number || number !== cfg.cnpj) throw fail('CNPJ não confirmado pela resposta da conta. Confira a titularidade no painel antes de ativar.');
  }
}
