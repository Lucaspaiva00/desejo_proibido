import { prisma } from "../prisma.js";

export async function presentearCreditos(req, res) {

    try {

        const remetenteId = req.usuario?.id;

        const {
            destinatarioId,
            valor,
            mensagem
        } = req.body || {};

        const valorNumerico = Number(valor);

        if (!remetenteId) return res.status(401).json({ error: "Não autenticado" });

        // validações
        if (!destinatarioId) {
            return res.status(400).json({
                error: "Destinatário obrigatório"
            });
        }

        if (!Number.isSafeInteger(valorNumerico) || valorNumerico <= 0) {
            return res.status(400).json({
                error: "Valor inválido"
            });
        }

        if (String(remetenteId) === String(destinatarioId)) {
            return res.status(400).json({
                error: "Você não pode transferir para si mesmo"
            });
        }

        // verifica destinatário
        const destinatario = await prisma.usuario.findUnique({
            where: {
                id: destinatarioId
            },
            select: {
                id: true,
                ativo: true
            }
        });

        if (!destinatario || !destinatario.ativo) {
            return res.status(404).json({
                error: "Usuário não encontrado"
            });
        }

        const bloqueio = await prisma.bloqueio.findFirst({ where: { OR: [
            { deUsuarioId: remetenteId, paraUsuarioId: destinatarioId },
            { deUsuarioId: destinatarioId, paraUsuarioId: remetenteId },
        ] } });
        if (bloqueio) return res.status(403).json({ error: "Não é possível enviar créditos para este usuário." });

        // Atomic insertion avoids competing upserts creating the same recipient wallet.
        await prisma.wallet.createMany({
            data: [{ userId: remetenteId, saldoCreditos: 0 }, { userId: destinatarioId, saldoCreditos: 0 }],
            skipDuplicates: true,
        });

        // transaction
        const result = await prisma.$transaction(async (tx) => {

            // Compare and debit in one write: concurrent sends cannot overdraw.
            const debito = await tx.wallet.updateMany({
                where: { userId: remetenteId, saldoCreditos: { gte: valorNumerico } },
                data: { saldoCreditos: { decrement: valorNumerico } },
            });
            if (!debito.count) throw new Error("Saldo insuficiente");
            const remetenteWallet = await tx.wallet.findUnique({ where: { userId: remetenteId } });

            // credita destinatário
            await tx.wallet.update({
                where: {
                    userId: destinatarioId
                },
                data: {
                    saldoCreditos: {
                        increment: valorNumerico
                    }
                }
            });

            // tx remetente
            await tx.walletTx.create({
                data: {
                    userId: remetenteId,
                    tipo: "DEBIT",
                    origem: "TRANSFERENCIA_ENVIO",
                    valor: valorNumerico,
                    refId: destinatarioId
                }
            });

            // tx destinatário
            await tx.walletTx.create({
                data: {
                    userId: destinatarioId,
                    tipo: "CREDIT",
                    origem: "TRANSFERENCIA_RECEBIDA",
                    valor: valorNumerico,
                    refId: remetenteId
                }
            });

            // histórico gift
            await tx.giftCredito.create({
                data: {
                    remetenteId,
                    destinatarioId,
                    valor: valorNumerico,
                    mensagem: mensagem || null
                }
            });

            return {
                saldoCreditos:
                    remetenteWallet.saldoCreditos
            };
        });

        // realtime
        const io = req.app.get("io");

        if (io?._dp) {

            io._dp.emitToUser(
                destinatarioId,
                "gift:received",
                {
                    valor: valorNumerico,
                    mensagem
                }
            );

            io._dp.emitToUser(
                remetenteId,
                "wallet:update",
                {
                    saldoCreditos:
                        result.saldoCreditos
                }
            );
        }

        return res.json({
            ok: true,
            saldoCreditos:
                result.saldoCreditos
        });

    } catch (e) {

        console.error(e);

        return res.status(e.message === "Saldo insuficiente" ? 400 : 500).json({
            error: e.message === "Saldo insuficiente" ? "Saldo insuficiente" : "Não foi possível enviar créditos"
        });
    }
}