# Revisão dos vídeos de 08/12 — implementação em 10/12

## Aplicativo
- Três pontinhos do perfil público abrem menu com curtir, retirar curtida e bloquear. Retirar e bloquear exigem confirmação. O alvo é sempre o ID carregado na rota. Retirar curtida não apaga mensagens nem o match existente.
- Confirmação de bloqueio no chat passa a usar diálogo preto/dourado com X e cancelamento. Mantida a API existente de bloqueio.
- Novo atalho Enviar créditos no menu lateral. Contatos vêm de conversas, matches e curtidos, deduplicados e pesquisáveis por nome. Antes de enviar é obrigatório selecionar destinatário, informar inteiro positivo dentro do saldo e confirmar o envio. Requisição protegida contra acionamento duplo.
- Mapa permanece montado enquanto os filtros estão abertos, inclusive quando oculto; alternar não recria o documento. Mudança explícita de foco recentraliza sem reiniciar o zoom.
- Minha localização abre/recentraliza o mapa. Seleção posterior invalida consultas de destino ou GPS anteriores para evitar sobrescrita por resposta atrasada.
- Salvar filtros consulta o destino digitado. Resultado único é selecionado e persistido; resultados ambíguos pedem escolha na lista, sem selecionar uma cidade incorreta automaticamente. O destino selecionado é mostrado no mapa e no resumo dos filtros.
- Preferências abertas pelo perfil mostram a folha e indicador de carregamento imediatamente; busca das preferências começa em paralelo com o resumo. Quando não há perfis no feed, há botão Ajustar filtros.
- Área da Criadora não dispara consultas sobrepostas e não limpa o estado de restrição antes de cada resposta. A regra de acesso feminino/18+/aprovação permanece. O aviso mostrado no vídeo não foi tratado como autorização para perfis masculinos transmitirem.

## API necessária
- DELETE /curtidas/:paraUsuarioId remove somente a curtida enviada pelo usuário autenticado. Repetição é idempotente; não remove a curtida inversa, conversa ou histórico.
- Transferência de créditos já existente passa a validar inteiro positivo, destinatário ativo e ausência de bloqueio em qualquer direção. Carteiras são criadas sem corrida de unicidade, e o débito é atômico condicionado ao saldo. Extratos e crédito do destinatário permanecem na mesma transação. A transferência direta mantém as regras anteriores, sem mudar a divisão dos presentes.

## Pendências expressamente preservadas
- Usuário confirmou que os preços não serão aumentados agora: manter R$ 0,50 de teste.
- Usuário confirmou que ainda não enviou as informações da conta CNPJ. Não trocar token, recebedor ou configuração do Mercado Pago já funcional.
- Apple/Google e pagamentos internacionais não foram implementados nesta revisão; dependem da definição e configuração dos produtos/contas das lojas.

## Validação e publicação
55 testes do aplicativo (incluindo integração renderizada de GPS/mapa, salvar destino único/ambíguo e ações do perfil), TypeScript e export Android/web. 16 testes de API/configuração/integração em PostgreSQL descartável, incluindo checkout anterior preservado, transferência simultânea sem saldo negativo e retirada de curtida limitada ao autor. API do Mercado Pago simulada; sem cobrança real.

Código separado em branches de app e portal para revisão. Ainda precisa de deploy da API na VPS e novo APK; sem migração de schema ou alteração de dependências. Gestos físicos, desempenho na rede do aparelho e envio entre contas reais permanecem para validação após publicação.
