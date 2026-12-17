import 'dotenv/config';
import {createHash} from 'node:crypto';
import {prisma} from '../src/prisma.js';

const tipo = 'TERMOS_USO';
const regra = 'É totalmente proibido exibir, publicar, transmitir, solicitar ou compartilhar nudez ou conteúdo sexual explícito em qualquer área da plataforma. A proibição inclui perfis, fotos, publicações, mensagens, áudios, vídeos, conversas privadas, transmissões ao vivo (lives) e videochamadas privadas. A regra vale mesmo entre adultos que concordem com a interação e também em interações que envolvam créditos, presentes ou pagamentos.';
const marcador = '6. CONTEÚDO GERADO PELOS USUÁRIOS';
try {
  const resultado = await prisma.$transaction(async tx => {
    const ativos = await tx.termo.findMany({where:{tipo,ativo:true}});
    if (ativos.length !== 1) throw Error('Esperado exatamente um Termo de Uso ativo.');
    const [atual] = ativos;
    if (atual.versao === '1.1' && atual.conteudo.includes(regra)) return 'Versão 1.1 já ativa.';
    if (atual.versao !== '1.0' || createHash('sha256').update(atual.conteudo).digest('hex') !== '3ccae65cbcf4ac44d682dc9b18a4fb13708d8697d59f44b8042b578dd613cacb')
      throw Error('Texto de origem alterado. Operação cancelada.');
    const conteudo = atual.conteudo.replace('Versão 1.0','Versão 1.1').replace(marcador, marcador+'\n\n'+regra);
    if (!conteudo.includes(regra) || !conteudo.includes('Versão 1.1')) throw Error('Seção ausente.');
    if (process.argv[2] !== '--publicar') return conteudo;
    const res = await tx.termo.updateMany({where:{id:atual.id,ativo:true,conteudo:atual.conteudo},data:{ativo:false}});
    if (res.count !== 1) throw Error('Conflito de atualização.');
    await tx.termo.create({data:{tipo,versao:'1.1',ativo:true,conteudo}});
    return 'Termos 1.1 publicados. Histórico e aceites anteriores preservados.';
  }, {isolationLevel:'Serializable'});
  console.log(resultado);
} finally {
  await prisma.$disconnect();
}
