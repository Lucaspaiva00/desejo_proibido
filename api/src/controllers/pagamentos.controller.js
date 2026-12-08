// src/controllers/pagamentos.controller.js
import { assertCheckoutConfigured, assertPaymentReceiver, assertAccountIdentity, paymentConfig } from "../utils/paymentConfig.js";
import { prisma } from "../prisma.js";
import {
    assertWebhookSecret,
    centsToBRL,
    findPackById,
    getCreditPacks,
    mpCreatePreference,
    mpGetPayment,
    mpGetAccount,
} from "../utils/mercadopago.js";

function apiBaseUrl() {
    return process.env.APP_URL || "http://localhost:3333";
}

function webBaseUrl() {
    return process.env.WEB_URL || "http://localhost:5500";
}

async function ensureWallet(usuarioId) {
    return prisma.wallet.upsert({
        where: { userId: usuarioId },
        update: {},
        create: { userId: usuarioId, saldoCreditos: 0 },
    });
}

/**
 * GET /api/pagamentos/pacotes
 */
export async function listarPacotes(req, res) {
    return res.json(getCreditPacks());
}

/**
 * POST /api/pagamentos/checkout
 * body: { packId: "PEQUENO_TOQUE_10" }
 */
export async function checkoutCreditos(req, res) {
    try {
        const usuarioId = req.usuario?.id;
        if (!usuarioId) return res.status(401).json({ error: "Não autenticado" });

        const { packId } = req.body || {};
        if (!packId) return res.status(400).json({ error: "packId é obrigatório" });

        const pack = findPackById(packId);
        if (!pack) return res.status(404).json({ error: "Pacote inválido" });

        const config = assertCheckoutConfigured();
        const receiverId = assertAccountIdentity(await mpGetAccount());
        await ensureWallet(usuarioId);

        const pagamento = await prisma.pagamento.create({
            data: {
                usuarioId,
                status: "PENDING",
                plano: pack.nome,
                valorCentavos: pack.valorCentavos,
                moeda: "BRL",
                tipo: "CREDITOS",
                pacoteId: pack.id,
            },
        });

        const notificationUrl = `${apiBaseUrl().replace(/\/$/, '')}/api/pagamentos/webhook/mercadopago${config.legacy ? '?secret=' + encodeURIComponent(process.env.MP_WEBHOOK_SECRET) : ''}`;

        const pref = await mpCreatePreference({
            pagamentoId: pagamento.id,
            titulo: `Desejo Proibido - ${pack.nome} (${pack.creditos} créditos)`,
            unitPriceBRL: centsToBRL(pack.valorCentavos),
            notificationUrl,
            backUrls: {
                success: `${webBaseUrl()}/pagamento-sucesso.html?pid=${pagamento.id}`,
                failure: `${webBaseUrl()}/pagamento-falhou.html?pid=${pagamento.id}`,
                pending: `${webBaseUrl()}/pagamento-pendente.html?pid=${pagamento.id}`,
            },
        });

        if (String(pref.collector_id) !== receiverId) throw Object.assign(new Error('Conta recebedora divergente.'), { statusCode:503 });
        await prisma.pagamento.update({
            where: { id: pagamento.id },
            data: { mpOrderId: pref.id },
        });

        return res.json({
            pagamentoId: pagamento.id,
            mpPreferenceId: pref.id,
            initPoint: pref.init_point,
            sandboxInitPoint: pref.sandbox_init_point,
        });
    } catch (err) {
        console.error("checkoutCreditos error:", err?.statusCode || 'provider');
        return res.status(err.statusCode || 500).json({ error: err.statusCode === 503 ? err.message : "Erro ao criar checkout" });
    }
}

/**
 * GET /api/pagamentos/status/:id
 */
export async function statusPagamento(req, res) {
    const usuarioId = req.usuario?.id;
    if (!usuarioId) return res.status(401).json({ error: "Não autenticado" });

    const { id } = req.params;

    const pag = await prisma.pagamento.findFirst({
        where: { id, usuarioId },
    });

    if (!pag) return res.status(404).json({ error: "Pagamento não encontrado" });

    const wallet = await prisma.wallet.findUnique({ where: { userId: usuarioId } });

    return res.json({
        pagamento: pag,
        saldoCreditos: wallet?.saldoCreditos || 0,
    });
}

/**
 * POST /api/pagamentos/webhook/mercadopago
 */
export async function webhookMercadoPago(req, res) {
    try {
        const mpPaymentId = assertWebhookSecret(req);
        const mpPay = await mpGetPayment(mpPaymentId);

        const receiverAccount = paymentConfig().legacy ? await mpGetAccount() : undefined;
        assertPaymentReceiver(mpPay, mpPaymentId, receiverAccount);
        const internalPaymentId = mpPay.external_reference; // Pagamento.id
        const mpStatus = mpPay.status; // approved, pending, rejected, cancelled...

        if (!internalPaymentId) return res.status(200).json({ ok: true });

        const pag = await prisma.pagamento.findUnique({ where: { id: internalPaymentId } });
        if (!pag) return res.status(200).json({ ok: true });

        if (pag.status === "PAID") return res.status(200).json({ ok: true });

        if (mpStatus === "approved") {
            const pack = findPackById(pag.pacoteId);
            const valorRecebido = Math.round(Number(mpPay.transaction_amount) * 100);
            if (!pack || mpPay.currency_id !== pag.moeda || valorRecebido !== pag.valorCentavos) {
                return res.status(422).json({ error: "Valor ou moeda do pagamento inválidos" });
            }

            await prisma.$transaction(async (tx) => {
                const claimed = await tx.pagamento.updateMany({
                    where: { id: pag.id, status: { not: "PAID" } },
                    data: { status: "PAID", mpPaymentId: String(mpPaymentId) },
                });
                if (!claimed.count) return;

                await tx.wallet.upsert({
                    where: { userId: pag.usuarioId },
                    update: { saldoCreditos: { increment: pack.creditos } },
                    create: { userId: pag.usuarioId, saldoCreditos: pack.creditos },
                });

                await tx.walletTx.create({
                    data: {
                        userId: pag.usuarioId,
                        tipo: "CREDIT",
                        origem: "MERCADO_PAGO",
                        valor: pack.creditos,
                        refId: pag.id,
                    },
                });
            });

            return res.status(200).json({ ok: true });
        }

        const nextStatus =
            mpStatus === "rejected" || mpStatus === "cancelled" ? "CANCELED" : "PENDING";

        await prisma.pagamento.updateMany({
            where: { id: pag.id, status: { not: "PAID" } },
            data: {
                status: nextStatus,
                mpPaymentId: String(mpPaymentId),
            },
        });

        return res.status(200).json({ ok: true });
    } catch (err) {
        console.error("webhookMercadoPago error:", err?.statusCode || "provider");
        return res.status(err.statusCode || 500).json({ error: "webhook error" });
    }
}
