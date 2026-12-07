# Chamada privada e acesso à Área da Criadora — 07/12/2026

## Contexto dos vídeos

O vídeo de 04/12 às 22:02 mostra a mensagem de acesso restrito à Área da Criadora. A regra existente exige perfil feminino maior de 18 anos; para transmitir live, também conta ativa e aprovação da criadora. Essa tela não demonstra uma operação de live em carregamento. O vídeo de 07/12 às 05:31 relata abertura do perfil de outra pessoa na lista de curtidas; é um relato distinto, fora desta alteração de nomenclatura.

## Alterações

- Vídeo entre duas pessoas passa a se chamar Chamada privada: cabeçalho, botão, tela inicial, convite recebido, portal e registro de início.
- Avisos antigos de sistema “Iniciou uma ligação de vídeo” são apresentados como “Chamada privada iniciada”, sem reescrever o histórico. Mensagens escritas pelo usuário, traduções e avisos apagados são preservados.
- Aviso usa ícone vetorial de câmera em vez do emoji. O botão do portal conserva o ícone e o nome após iniciar/encerrar.
- Novos registros de início levam o evento CHAMADA_PRIVADA_INICIADA. A prévia das conversas inclui o tipo da mensagem para distinguir avisos de textos do usuário.
- Área da Criadora diferencia perfil não elegível de erro técnico. Para a restrição de gênero/idade, mostra regra de acesso e ação Ver lives, sem Tentar novamente. Falhas temporárias continuam oferecendo nova tentativa. Conta inativa tem erro separado.

Rotas /videochamada e /ligacoes/video e o tipo VIDEO foram preservados por compatibilidade; não houve alteração das regras de crédito/cobrança ou de quem pode transmitir.

## Validação e entrega

47 testes do app e 94 da API/portal aprovados, incluindo registro real de início no PostgreSQL, compatibilidade do histórico, mensagens apagadas, texto do usuário e estados de acesso/erro da Área da Criadora. TypeScript e exportação Android/web aprovados. Um teste de transporte WebRTC continua pulado pela restrição de rede do ambiente.

Sem merge/deploy VPS ou novo APK nesta rodada. Mudanças acumuladas na branch fix/revisao-jackson-2026-12-07, com PR do app #4 e API/portal #3. Aparência e câmera/microfone ainda devem ser validados no aparelho após publicação.
