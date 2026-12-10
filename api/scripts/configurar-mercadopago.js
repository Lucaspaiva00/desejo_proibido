import { readFile, writeFile, rename, copyFile, chmod, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'dotenv';
import { paymentConfig } from '../src/utils/paymentConfig.js';

// Credential is supplied via stdin, never through argv or committed source.
export async function configurarMercadoPago({ envPath, token, fetchImpl = fetch }) {
  token = String(token || '').trim();
  if (!/^APP_USR-[A-Za-z0-9_-]+$/.test(token)) throw new Error('Informe o Access Token de produção do Mercado Pago.');
  const original = await readFile(envPath, 'utf8');
  const previous = parse(original);
  const response = await fetchImpl('https://api.mercadopago.com/users/me', {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Credencial não validada pelo Mercado Pago. O arquivo não foi alterado.');
  const account = await response.json();
  const document = String(account.identification?.number || '').replace(/[./\-\s]/g, '').toUpperCase();
  if (!/^\d+$/.test(String(account.id || '')) || account.identification?.type !== 'CNPJ' || !/^[A-Z0-9]{12}\d{2}$/.test(document)) {
    throw new Error('A credencial não confirmou uma conta CNPJ. O arquivo não foi alterado.');
  }
  const config = paymentConfig({ ...previous, MP_ACCESS_TOKEN: token });
  if (!config.enabled || config.missing.length) throw new Error('Confira a ativação e os campos pendentes antes da troca: ' + config.missing.join(', '));
  if (!config.legacy && (config.mode !== 'production' || config.collectorId !== String(account.id) || config.cnpj !== document)) {
    throw new Error('A configuração estrita aponta para outro recebedor ou ambiente. Confira-a antes de trocar a credencial.');
  }
  const line = `MP_ACCESS_TOKEN=${token}`;
  const pattern = /^[ \t]*(?:export[ \t]+)?MP_ACCESS_TOKEN[ \t]*=.*$/gm;
  const updated = pattern.test(original) ? original.replace(pattern, line) : `${original.replace(/\s*$/, '')}\n${line}\n`;
  // Check for concurrent edits before replacing configuration.
  if (await readFile(envPath, 'utf8') !== original) throw new Error('A configuração foi alterada durante a validação. Repita a operação.');
  const backup = `${envPath}.backup-mp-${Date.now()}`;
  const temporary = `${envPath}.mp-${process.pid}`;
  await copyFile(envPath, backup, constants.COPYFILE_EXCL);
  await chmod(backup, 0o600);
  try {
    await writeFile(temporary, updated, { mode: 0o600, flag: 'wx' });
    await rename(temporary, envPath);
  } finally { await rm(temporary, { force: true }); }
  return {
    empresa: account.company?.corporate_name || account.nickname || 'Conta CNPJ validada',
    conta: String(account.id), documentoMascarado: '*'.repeat(document.length - 4) + document.slice(-4), backup,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    let token = ''; for await (const chunk of process.stdin) { token += chunk; if (token.length > 4096) throw new Error('Credencial inválida.'); }
    const result = await configurarMercadoPago({ envPath: fileURLToPath(new URL('../.env', import.meta.url)), token });
    console.log(JSON.stringify(result, null, 2));
    console.log('Credencial instalada. Reinicie desejo-api.service para aplicar ao checkout.');
  } catch (error) {
    console.error(error?.message?.startsWith('Informe') || error?.message?.startsWith('Credencial') || error?.message?.startsWith('A credencial') || error?.message?.startsWith('Confira') || error?.message?.startsWith('A configuração') ? error.message : 'Não foi possível concluir a troca. Confira o acesso à configuração e a conexão.');
    process.exitCode = 1;
  }
}
