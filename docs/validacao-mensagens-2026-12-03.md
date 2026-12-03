# Mensagens — validação de 03/12/2026

## Escopo e comportamento

- Abertura individual preservada: abrir pela conta A não abre pela conta B.
- Uma assinatura PREMIUM continua dando acesso; apenas possuir saldo não substitui a abertura individual.
- O recebimento e a visualização não exigem abertura. Responder exige acesso próprio e saldo para o envio.
- Lista do aplicativo e portal atualiza enquanto a tela está ativa.
- Consulta devolve as 200 mensagens mais recentes em ordem cronológica, em vez das primeiras 200.
- Novas mensagens de texto fazem uma conversa oculta reaparecer na caixa de entrada.
- A confirmação de leitura é enviada para mensagens recebidas que aparecem na área visível da conversa ativa.
- Débito, lançamento financeiro e gravação da mensagem de texto ocorrem na mesma transação.

## Evidências executadas

5 testes HTTP com Express, autenticação JWT e PostgreSQL isolado, usando o schema real do Prisma:

1. Duas contas: abertura individual, envio, recebimento, resposta e leitura nos dois sentidos; terceiros recebem 403 e ausência de token recebe 401.
2. Histórico com 220 mensagens: novas mensagens continuam aparecendo no resultado de 200 itens.
3. Conversa oculta reaparece ao receber texto; saldo insuficiente não grava mensagem.
4. Falha de armazenamento simulada por trigger do PostgreSQL desfaz o débito e o lançamento.
5. Quatro envios simultâneos com saldo para apenas um: um envio aceito, três recusados e saldo final zero.

Também passaram os 8 testes existentes da API, os 4 testes de upload do aplicativo e a verificação TypeScript do aplicativo.

## Reproduzir os testes de integração

Use um PostgreSQL local descartável, com banco terminado em `_test`. A suíte recusa execução sem a autorização explícita de teste e sem esse endereço local.

```sh
cd api
npm ci
export DATABASE_URL='postgresql://USUARIO:SENHA@127.0.0.1:5432/chat_test'
export JWT_SECRET='chave-apenas-do-ambiente-de-testes'
npx prisma db push
CHAT_INTEGRATION_TEST=true node --test tests/chat-integration.test.mjs
```

## Limites e publicação

Não houve publicação na VPS nem geração de um novo APK nesta etapa, conforme orientação de concluir os 11 ajustes antes do deploy. A validação funcional acima cobre a API em ambiente isolado; o teste visual em dois celulares reais continua pendente após publicação da API e instalação do próximo APK.

## Configuração de chamadas

A publicação também remove credenciais TURN fixas que já estavam no JavaScript do portal. O endpoint autenticado `/conversas/ice-servers` consulta `TURN_URLS` (URLs separadas por vírgula), `TURN_USERNAME` e `TURN_PASSWORD` no ambiente da API. Sem essas variáveis, devolve somente STUN. Configurar e validar TURN na etapa de videochamadas antes da publicação final na VPS.
