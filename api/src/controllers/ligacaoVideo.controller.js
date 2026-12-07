import { prisma } from '../prisma.js';
import { canSendInChat, getSaldoCreditos } from '../utils/wallet.js';
import { gerarRoomId } from '../utils/room.js';
import { settleVideoCall, VIDEO_CREDITS_PER_MINUTE } from '../services/videoBilling.js';
const active = ['TOCANDO', 'ATIVA'];
const participant = (session, id) => session.usuarioId === id || session.alvoId === id;
async function sessionFor(req, res) {
  const session = await prisma.sessaoLigacao.findUnique({ where: { id: req.params.id } });
  if (!session || session.tipo !== 'VIDEO') { res.status(404).json({ erro: 'Chamada não encontrada' }); return null; }
  if (!participant(session, req.usuario.id)) { res.status(403).json({ erro: 'Sem permissão' }); return null; }
  return session;
}
export async function iniciarChamadaPorConversa(req, res) {
  const me = req.usuario.id, conversaId = req.body?.conversaId;
  if (!conversaId || typeof conversaId !== 'string') return res.status(400).json({ erro: 'Informe a conversa' });
  const conversation = await prisma.conversa.findUnique({ where: { id: conversaId }, include: { match: true } });
  if (!conversation) return res.status(404).json({ erro: 'Conversa não encontrada' });
  const { usuarioAId: a, usuarioBId: b } = conversation.match;
  if (![a, b].includes(me)) return res.status(403).json({ erro: 'Sem acesso à conversa' });
  const target = me === a ? b : a;
  const targetUser = await prisma.usuario.findUnique({ where: { id: target }, select: { ativo: true } });
  if (!targetUser?.ativo) return res.status(403).json({ erro: 'Este perfil não está disponível para chamadas' });
  const blocked = await prisma.bloqueio.findFirst({ where: { OR: [{ deUsuarioId: me, paraUsuarioId: target }, { deUsuarioId: target, paraUsuarioId: me }] } });
  if (blocked) return res.status(403).json({ erro: 'Não é possível ligar para este perfil' });
  if (!await canSendInChat(conversaId, me)) return res.status(402).json({ code: 'CHAT_LOCKED', erro: 'Libere seu acesso ao chat antes de ligar.' });
  if (await getSaldoCreditos(me) < VIDEO_CREDITS_PER_MINUTE) return res.status(402).json({ code: 'SALDO_INSUFICIENTE', erro: 'Saldo insuficiente para iniciar a chamada.', custoMinimo: VIDEO_CREDITS_PER_MINUTE });
  const session = await prisma.$transaction(async (tx) => {
    for (const id of [a, b].sort()) await tx.$queryRaw`SELECT id FROM "Usuario" WHERE id = ${id} FOR UPDATE`;
    const busy = await tx.sessaoLigacao.findFirst({ where: { tipo: 'VIDEO', status: { in: active }, OR: [{ usuarioId: { in: [a, b] } }, { alvoId: { in: [a, b] } }] } });
    if (busy) { const error = new Error('Um dos participantes já está em chamada.'); error.status = 409; throw error; }
    const session = await tx.sessaoLigacao.create({ data: { usuarioId: me, alvoId: target, conversaId, tipo: 'VIDEO', roomId: gerarRoomId(), status: 'TOCANDO' } });
    await tx.mensagem.create({ data: { conversaId, autorId: me, tipo: 'SISTEMA', texto: 'Chamada privada iniciada', metaJson: { sessaoId: session.id, evento: 'CHAMADA_PRIVADA_INICIADA' } } });
    await tx.conversa.update({ where: { id: conversaId }, data: { atualizadoEm: new Date() } });
    return session;
  });
  const profile = await prisma.perfil.findUnique({ where: { usuarioId: me }, select: { nome: true } });
  req.app.get('io')?._dp?.emitToUser(target, 'call:incoming', { sessaoId: session.id, roomId: session.roomId, conversaId, de: { id: me, nome: profile?.nome || 'Usuário' } });
  return res.json({ ...session, sessaoId: session.id, alvoId: target, custoPorMinuto: VIDEO_CREDITS_PER_MINUTE, ok: true });
}
export async function chamadasPendentes(req, res) {
  const sessions = await prisma.sessaoLigacao.findMany({ where: { tipo: 'VIDEO', alvoId: req.usuario.id, status: 'TOCANDO', iniciadoEm: { gte: new Date(Date.now() - 45000) } }, include: { usuario: { select: { id: true, perfil: { select: { nome: true } } } } }, orderBy: { iniciadoEm: 'desc' }, take: 1 });
  return res.json(sessions.map((s) => ({ sessaoId: s.id, roomId: s.roomId, conversaId: s.conversaId, de: { id: s.usuarioId, nome: s.usuario.perfil?.nome || 'Usuário' } })));
}
export async function statusChamada(req, res) {
  const session = await sessionFor(req, res); if (!session) return;
  return res.json({ ...session, custoPorMinuto: VIDEO_CREDITS_PER_MINUTE });
}
export async function aceitarChamada(req, res) {
  const session = await sessionFor(req, res); if (!session) return;
  if (session.alvoId !== req.usuario.id) return res.status(403).json({ erro: 'Somente o destinatário pode aceitar' });
  if (session.status === 'ATIVA') return res.json({ ok: true, sessaoId: session.id, roomId: session.roomId, status: session.status });
  if (session.status !== 'TOCANDO' || Date.now() - session.iniciadoEm.getTime() > 45000) return res.status(409).json({ erro: 'Chamada encerrada ou expirada' });
  const updated = await prisma.sessaoLigacao.updateMany({ where: { id: session.id, status: 'TOCANDO' }, data: { status: 'ATIVA', aceitouEm: new Date() } });
  if (!updated.count) return res.status(409).json({ erro: 'Chamada não está mais disponível' });
  req.app.get('io')?._dp?.emitToUser(session.usuarioId, 'call:accepted', { sessaoId: session.id, roomId: session.roomId });
  return res.json({ ok: true, sessaoId: session.id, roomId: session.roomId, status: 'ATIVA' });
}
export async function recusarChamada(req, res) {
  const session = await sessionFor(req, res); if (!session) return;
  if (session.alvoId !== req.usuario.id) return res.status(403).json({ erro: 'Sem permissão' });
  const updated = await prisma.sessaoLigacao.updateMany({ where: { id: session.id, status: 'TOCANDO' }, data: { status: 'RECUSADA', finalizadoEm: new Date() } });
  if (!updated.count) return res.status(409).json({ erro: 'Chamada não está mais tocando' });
  req.app.get('io')?._dp?.emitToUser(session.usuarioId, 'call:declined', { sessaoId: session.id });
  return res.json({ ok: true, status: 'RECUSADA' });
}
export async function finalizarChamada(req, res) {
  const session = await sessionFor(req, res); if (!session) return;
  const io = req.app.get('io');
  if (io?._dp) await io._dp.finalizeSession(session.id, 'FINALIZADA');
  else await settleVideoCall(prisma, session.id, true);
  return res.json({ ok: true, status: (await prisma.sessaoLigacao.findUnique({ where: { id: session.id } })).status });
}
