// Billing starts only after both WebRTC participants report a connection.
export const VIDEO_CREDITS_PER_MINUTE = 10;
export async function settleVideoCall(prisma, id, finish = false, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.sessaoLigacao.update({ where: { id }, data: { segundosConsumidos: { increment: 0 } } });
    if (!['TOCANDO', 'ATIVA'].includes(session.status)) return { session, changed: false };
    const seconds = session.conectouEm ? Math.max(0, Math.floor((now - session.conectouEm) / 1000)) : 0;
    const due = Math.max(0, Math.floor(seconds / 60) - session.minutosCobrados);
    let paid = 0, balance;
    if (due) {
      const wallet = await tx.wallet.update({ where: { userId: session.usuarioId }, data: { saldoCreditos: { decrement: 0 } } });
      paid = Math.min(due, Math.floor(wallet.saldoCreditos / VIDEO_CREDITS_PER_MINUTE));
      balance = wallet.saldoCreditos - paid * VIDEO_CREDITS_PER_MINUTE;
      if (paid) {
        await tx.wallet.update({ where: { userId: session.usuarioId }, data: { saldoCreditos: { decrement: paid * VIDEO_CREDITS_PER_MINUTE } } });
        await tx.walletTx.create({ data: { userId: session.usuarioId, tipo: 'DEBIT', origem: 'VIDEO_CALL', refId: id, valor: paid * VIDEO_CREDITS_PER_MINUTE } });
      }
    }
    const insufficient = paid < due || (due > 0 && balance < VIDEO_CREDITS_PER_MINUTE);
    const ended = finish || insufficient;
    const updated = await tx.sessaoLigacao.update({ where: { id }, data: {
      segundosConsumidos: seconds, minutosCobrados: session.minutosCobrados + paid,
      ...(ended ? { status: 'FINALIZADA', finalizadoEm: now } : {}),
    } });
    return { session: updated, changed: true, ended, insufficient, balance };
  });
}
