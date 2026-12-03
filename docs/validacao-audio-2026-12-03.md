# Áudio — ponto 2 — 03/12/2026

## Aplicativo

- Segurar o microfone inicia a gravação; soltar envia.
- Cronômetro em minutos e segundos, atualizado pelo estado nativo do expo-audio.
- Arrastar 55 pontos para a esquerda cancela e exclui o arquivo local, sem upload nem envio.
- Sair da conversa, perder o gesto ou colocar o app em segundo plano cancela a captura.
- Soltar durante o pedido de permissão/preparação impede uma gravação tardia.
- Áudios abaixo de 500 ms não são enviados. Toques repetidos não iniciam gravadores simultâneos.
- Leitores de tela podem ativar para iniciar e ativar novamente para enviar.

## Liberação para ouvir

Mantida a regra existente: abertura do chat individual e desbloqueio da mídia pelo destinatário. O autor pode ouvir o próprio áudio. O custo continua vindo de `AUDIO_UNLOCK_COST` da API, sem alteração do preço nesta etapa.

Corrigido o retorno que mantinha `locked: true` mesmo depois de o destinatário pagar. O caminho original não é incluído no retorno de uma mídia ainda bloqueada. A transação serializa liberações da mesma carteira e verifica novamente o lançamento, evitando dois débitos por toques simultâneos no mesmo áudio.

## Validação

- 8 testes do controlador de gravação: envio ao soltar, cancelamento, corrida com permissão/preparação, saída da conversa, permissão negada, gravação curta, falha de envio e toques repetidos.
- 4 testes existentes de upload Android/iOS/web e falha de rede.
- 14 testes da API passaram, incluindo teste HTTP/PostgreSQL de envio de áudio, bloqueio antes do pagamento, falta de saldo, terceiros sem acesso, desbloqueio simultâneo com um único débito e reprodução liberada nas consultas seguintes.
- TypeScript do aplicativo passou.

Sem publicação na VPS ou novo APK nesta etapa. O gesto e o som ainda devem ser validados em aparelhos reais após publicação e instalação do próximo build.
