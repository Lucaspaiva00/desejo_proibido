import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Match the selected ten-credit card, not the separate VIP gift.
export async function desativarCartaoDourado(db) {
  return db.$transaction(async tx => {
    const itens = await tx.presente.findMany({
      where: { OR: [
        { nome: { equals: 'Cartão VIP', mode: 'insensitive' } },
        { imagemUrl: { endsWith: '/cartao.png', mode: 'insensitive' } },
      ] },
      select: { id: true, nome: true, ativo: true },
    });
    const result = await tx.presente.updateMany({
      where: { id: { in: itens.map(item => item.id) }, ativo: true },
      data: { ativo: false },
    });
    return { desativados: result.count, itens };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { prisma } = await import('../src/prisma.js');
  try { console.log(JSON.stringify(await desativarCartaoDourado(prisma), null, 2)); }
  finally { await prisma.$disconnect(); }
}
