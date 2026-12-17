import 'dotenv/config';
import bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../src/prisma.js';

// Executar uma única vez em terminal privado. Sem reset de contas existentes.
if (!process.stdout.isTTY || process.argv[2] !== '--criar') {
  throw new Error('Use node scripts/revisao-lojas.js --criar em terminal privado.');
}
const contas = await Promise.all(['MASCULINO','FEMININO'].map(async (genero, i) => {
  const senha = randomBytes(18).toString('base64url') + 'Aa7!';
  const email = 'dp-review-' + (i+1) + '-' + randomBytes(6).toString('hex') + '@example.com';
  return { senha, email, genero, id: randomUUID(), senhaHash: await bcrypt.hash(senha, 12) };
}));

try {
  await prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '1500ms'");
    if (await tx.usuario.count({where:{email:{in:contas.map(c=>c.email)}}})) {
      throw new Error('E-mail já utilizado. Nenhum dado alterado.');
    }
    // Somente UUIDs gerados acima, sem entrada externa. As restrições permanecem
    // no banco. NOT VALID evita varrer o histórico e protege novas operações.
    const ids = contas.map(c => "'" + c.id + "'").join(',');
    await tx.$executeRawUnsafe(`ALTER TABLE "CreatorPayoutRequest"
      ADD CONSTRAINT dp_review_no_payout CHECK ("userId" NOT IN (${ids})) NOT VALID`);
    await tx.$executeRawUnsafe(`ALTER TABLE "WalletTx"
      ADD CONSTRAINT dp_review_chat_only CHECK ("userId" NOT IN (${ids}) OR
        (tipo='DEBIT' AND origem IN ('CHAT_UNLOCK','MSG_SEND')) OR
        (tipo='CREDIT' AND origem='REVIEW_SEED')) NOT VALID`);
    for (const {id,email,senhaHash,genero} of contas) {
      await tx.usuario.create({data:{
        id,email,senhaHash,emailVerificado:true,emailVerificadoEm:new Date(),
        isInvisivel:true,modoInvisivel:true,
        perfil:{create:{nome:'Revisão ' + genero[0], genero,
          nascimento:new Date('1990-01-01T12:00:00Z'), bio:'Conta de demonstração da equipe de revisão.'}},
        wallet:{create:{saldoCreditos:500}},
        walletTxes:{create:{tipo:'CREDIT',origem:'REVIEW_SEED',valor:500}}
      }});
    }
    const [usuarioAId,usuarioBId] = contas.map(c=>c.id).sort();
    await tx.match.create({data:{usuarioAId,usuarioBId,conversa:{create:{}}}});
  }, {timeout:10000});
  for (const {email,senha} of contas) console.log(email, senha);
} finally {
  await prisma.$disconnect();
}
