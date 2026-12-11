import { paymentConfig } from './paymentConfig.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
// API/src/utils/mercadopago.js
const MP_API = "https://api.mercadopago.com";

function env(name) {
    const v = process.env[name];
    if (!v) throw new Error(`Faltando env: ${name}`);
    return v;
}

export function getCreditPacks() {
    return [
        { id: "MINI_TOQUE_5", nome: "Mini Toque", creditos: 5, valorCentavos: 50 },
        { id: "PEQUENO_TOQUE_10", nome: "Pequeno Toque", creditos: 10, valorCentavos: 50 },
        { id: "SEDUCAO_25", nome: "Sedução", creditos: 25, valorCentavos: 50 },
        { id: "LUXO_50", nome: "Luxo", creditos: 50, valorCentavos: 50 },
        { id: "OBSESSAO_100", nome: "Obsessão", creditos: 100, valorCentavos: 50 },
        { id: "PACOTE_ELITE_250", nome: "Pacote Elite", creditos: 250, valorCentavos: 50 },
    ];
}

export function findPackById(packId) {
    return getCreditPacks().find((p) => p.id === packId);
}

export function centsToBRL(cents) {
    return Number((cents / 100).toFixed(2));
}

export function assertWebhookSecret(req) {
    const expected = process.env.MP_WEBHOOK_SECRET;
    if (!expected) throw Object.assign(new Error('Webhook não configurado'), { statusCode:503 });
    const signature = String(req.headers?.['x-signature'] || '');
    // Preserve callbacks issued before the CNPJ migration. Invalid signed requests
    // never downgrade to the previous authentication method.
    if (!signature && paymentConfig().legacy) {
        const received = String(req.query?.secret || '');
        const equal = timingSafeEqual(createHash('sha256').update(received).digest(), createHash('sha256').update(expected).digest());
        const id = String(req.query?.['data.id'] || req.body?.data?.id || req.body?.id || req.query?.id || '');
        if (!received || !equal || !/^\d+$/.test(id)) throw Object.assign(new Error('Assinatura inválida'), { statusCode:401 });
        if (req.body?.data?.id != null && String(req.body.data.id) !== id) throw Object.assign(new Error('Recurso assinado não corresponde ao corpo'), { statusCode:401 });
        return id;
    }

    const parts = Object.fromEntries(signature.split(',').map(part => part.trim().split('=')));
    const resourceId = String(req.query?.['data.id'] || '').toLowerCase();
    const requestId = String(req.headers?.['x-request-id'] || '');
    if (!resourceId || !/^[a-z0-9-]+$/.test(resourceId) || !requestId || !/^\d+$/.test(parts.ts || '') || !/^[a-f0-9]{64}$/i.test(parts.v1 || '')) throw Object.assign(new Error('Assinatura inválida'), { statusCode:401 });
    const manifest = `id:${resourceId};request-id:${requestId};ts:${parts.ts};`;
    const digest = createHmac('sha256',expected).update(manifest).digest();
    if (!timingSafeEqual(digest,Buffer.from(parts.v1,'hex'))) throw Object.assign(new Error('Assinatura inválida'), { statusCode:401 });
    if (req.body?.data?.id != null && String(req.body.data.id).toLowerCase() !== resourceId) throw Object.assign(new Error('Recurso assinado não corresponde ao corpo'), { statusCode:401 });
    return resourceId;
}

export async function mpCreatePreference({
    pagamentoId, // seu Pagamento.id (external_reference)
    titulo,
    unitPriceBRL,
    notificationUrl,
    backUrls,
}) {
    const accessToken = env("MP_ACCESS_TOKEN");

    const body = {
        external_reference: pagamentoId,
        items: [
            {
                title: titulo,
                quantity: 1,
                currency_id: "BRL",
                unit_price: Number(unitPriceBRL),
            },
        ],
        auto_return: "approved",
        back_urls: backUrls,
        notification_url: notificationUrl,
    };

    const resp = await fetch(`${MP_API}/checkout/preferences`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
    });

    if (!resp.ok) {
        throw new Error(`MP preference erro: ${resp.status}`);
    }

    return resp.json();
}

export async function mpGetPayment(mpPaymentId) {
    const accessToken = env("MP_ACCESS_TOKEN");

    const resp = await fetch(`${MP_API}/v1/payments/${mpPaymentId}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15000),
    });

    if (!resp.ok) {
        throw new Error(`MP get payment erro: ${resp.status}`);
    }

    return resp.json();
}

export async function mpGetAccount() {
    const response = await fetch(`${MP_API}/users/me`, { headers:{ Authorization:`Bearer ${env('MP_ACCESS_TOKEN')}` }, signal:AbortSignal.timeout(15000) });
    if (!response.ok) throw Object.assign(new Error('Não foi possível conferir a conta recebedora.'), { statusCode:503 });
    return response.json();
}

export async function verificarPix() {
    const response = await fetch(MP_API + '/v1/payment_methods', {
        headers: { Authorization: 'Bearer ' + env('MP_ACCESS_TOKEN') },
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Consulta de meios indisponível');
    const pix = (await response.json()).find(method => method.id === 'pix');
    if (!pix) return 'Pix não listado para esta credencial.';
    const min = pix.min_allowed_amount;
    return 'Pix: ' + (pix.status === 'active' ? 'ativo' : 'status ' + pix.status) +
        (min != null ? '. Valor mínimo informado: R$ ' + Number(min).toFixed(2).replace('.', ',') : '. Mínimo não informado') +
        '. A exibição depende do checkout.';
}
