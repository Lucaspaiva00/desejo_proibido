# Ponto 8 — carteira e repasse dos presentes

## Regra e registros

A divisão de presentes do chat e de lives/gorjetas é fixa: **60% para a criadora e 40% para a plataforma**. A variável legada `LIVE_PLATFORM_FEE_PERCENT` não pode alterar a regra confirmada.

Os créditos são inteiros. Mantém-se o arredondamento já usado pelas lives: a taxa é `floor(bruto × 40 / 100)` e a criadora recebe todo o restante. Não há perda/criação de créditos; eventual fração fica com a criadora. Um presente de 100 créditos gera 60 para a criadora e 40 para a plataforma; um de 12 gera 8 e 4. A tela explica o arredondamento.

No chat, o débito do remetente, o crédito líquido da destinatária, o lançamento da taxa, o presente enviado, o registro bruto para ranking e a mensagem ficam na mesma transação. Os lançamentos financeiros de débito e crédito referenciam o ID do envio, não apenas o ID do produto do catálogo. Uma mensagem de presente reabre a conversa oculta.

A notificação da carteira para os dois participantes ocorre depois do commit. Falha no socket não transforma uma operação confirmada em erro e não sugere ao cliente repetir a cobrança. A tela também consulta novamente ao receber foco e periodicamente enquanto visível. Saldo insuficiente devolve o saldo real, em vez de zero fixo.

## Área da Criadora

App e portal mostram ganhos líquidos de presentes do chat e ganhos de lives separados, total convertido em reais e saldos da carteira convertidos. Não há aplicação de uma segunda comissão sobre créditos já líquidos.

A cotação continua sendo `CREATOR_CREDITO_VALOR_CENTAVOS`, com padrão de 1 centavo por crédito; não foi inventada uma nova cotação nem alterado o valor em produção. O teste usa explicitamente 2 centavos por crédito para provar que a conversão respeita a configuração: 100 créditos brutos → 60 líquidos → 120 centavos (R$ 1,20). Na cotação padrão, seriam R$ 0,60.

Ganhos são calculados somente a partir das origens de recebimento de criadora. Recargas/compras não são contadas como receita da criadora. A carteira geral existente continua compartilhada com outras movimentações; não foi criada nova carteira nem alterada a política de elegibilidade de saques neste ponto.

O endpoint financeiro lê carteira e registros em uma transação `RepeatableRead`, evitando misturar saldo de antes do presente com ganhos de depois. O app substitui os valores fictícios do gráfico pelos lançamentos dos sete dias de São Paulo e remove a linha de venda de conteúdo que exibia zero sem dados.

## Validação executada

**15 testes aprovados:**

- 7 integrações HTTP reais com JWT, Express, Prisma e PostgreSQL 18 local descartável: presente de 100; débito/crédito/taxa vinculados ao envio; resumo e conversão; recarga não contada como ganho; falha forçada na gravação final e rollback integral; acesso indevido/presente inativo/saldo insuficiente; concorrência pelo mesmo saldo; presentes e gorjetas de live; indisponibilidade de notificação após commit.
- 6 testes unitários da divisão, cotação, resumo por origem, dia em São Paulo, conservação e rollback do serviço de presentes.
- 2 testes de renderização React da tela: separação de chat/live, valores convertidos sem segunda comissão e atualização para saldo zero sem ressuscitar o valor antigo do status.

TypeScript, sintaxe JavaScript, `git diff --check` e bundles Android/web aprovados. Não houve teste visual em aparelho físico nem transferência bancária real.

## Publicação e histórico

A VPS não foi alterada; esta mudança fica nas branches de ajustes. Não requer novo campo Prisma neste ponto. A Área da Criadora mobile deve ser distribuída no APK conjunto ao fim dos ajustes.

Não recalcula nem cobra retroativamente presentes antigos que não possuíam repasse registrado. O resumo preserva os registros financeiros efetivos, inclusive valores históricos com outra comissão; novos envios seguem 60%/40%. O saque/PIX continua no fluxo administrativo existente, sem automatizar pagamentos bancários neste ponto.

## Comandos

```sh
cd api
node --test tests/creator-summary.test.mjs tests/gift-finance.test.mjs
GIFT_INTEGRATION_TEST=true DATABASE_URL=postgresql://.../gift_test JWT_SECRET=local-test node --test tests/gift-wallet-integration.test.mjs
```

No repositório do app:

```sh
node --test scripts/tests/creator-finance.test.cjs
npm run typecheck
npx expo export --platform android --platform web --output-dir /tmp/creator-build
```
