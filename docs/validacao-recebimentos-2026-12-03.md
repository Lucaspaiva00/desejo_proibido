# Ponto 9 — recebimentos na conta CNPJ, preparado

O usuário confirmou que Jackson **ainda não enviou os dados**. Não foi cadastrada conta fictícia, alterada conta bancária, acionada transferência ou emitida cobrança real. A VPS permanece sem alteração. O provedor mantido é o Mercado Pago, já existente no projeto; uma eventual escolha de outro banco/gateway dependerá dos dados definitivos.

## Entregue no código

- Modelo de configuração em `api/config/recebimentos.env.example`, com campos vazios de empresa, CNPJ, banco, PIX e credenciais. Ativação vem desabilitada por padrão.
- Checkout exige configuração explícita de ambiente e recebedor. Consulta a conta autenticada antes de criar preferência, confere ID e, em produção, a identificação CNPJ com o valor configurado. A razão social é informada pelo administrador; não há consulta à Receita Federal nem validação cadastral governamental. O formato aceita identificação alfanumérica.
- A resposta da preferência precisa pertencer ao recebedor esperado. A confirmação de pagamento verifica ID do recurso, recebedor, ambiente real/teste, valor, moeda e referência interna antes de liberar créditos.
- Webhook usa HMAC-SHA256 da assinatura oficial `x-signature`, com comparação em tempo constante, `x-request-id` e `data.id` da query. Ausência de segredo deixa o endpoint indisponível; assinatura inválida é recusada. O corpo não pode apontar para outro recurso. O antigo segredo em query foi retirado da URL gerada.
- Créditos continuam liberados exclusivamente na transação de aprovação. Notificações repetidas ou simultâneas não creditam duas vezes.
- Timeouts nas consultas ao provedor. Erros externos deixam de imprimir corpo do provedor em logs; configuração administrativa retorna somente status, nomes de campos pendentes e CNPJ mascarado, sem token ou PIX completos.
- Comando `npm run recebimentos:verificar`: consulta somente leitura da conta, sem criar checkout ou transferência. Se a API não fornecer identificação CNPJ, o comando falha e informa que a titularidade não foi confirmada.

O dinheiro de compras entra na conta vinculada à credencial Mercado Pago. Informar uma chave PIX de outro banco como referência não muda esse destino. A divisão 60%/40% é a contabilidade interna dos presentes; não foi convertida em split bancário automático. O fluxo administrativo de saque das criadoras permanece como estava.

## Testes

**9 testes aprovados**, sendo 4 de configuração/assinatura e 5 integrações HTTP com JWT, Express, Prisma e PostgreSQL 18 local descartável. As respostas do Mercado Pago foram simuladas, e o teste proíbe qualquer chamada real ao provedor.

Cobertura: desativação sem dados, conta divergente sem gerar registro de cobrança, consulta de titularidade, URL sem segredo, assinatura ausente/incorreta, falta de configuração, recebedor/ambiente/valor/moeda/ID divergentes, pagamento pendente sem crédito, aprovação simultânea/repetida com um único crédito e ausência de vazamento de segredo nos dados administrativos.

Sintaxe JavaScript e `git diff --check` aprovados. Nenhum teste com conta bancária ou credencial real foi realizado.

```sh
cd api
node --test tests/payment-config.test.mjs
PAYMENT_INTEGRATION_TEST=true DATABASE_URL=postgresql://.../payments_test JWT_SECRET=local-test node --test tests/payment-integration.test.mjs
```

## Pendências para concluir a vinculação real

Receber CNPJ, razão social, banco/provedor definitivo, dados PIX e acesso às credenciais corretas por canal privado; preencher o `.env` da VPS no deploy conjunto; confirmar titularidade; cadastrar assinatura do webhook de pagamentos; testar no ambiente apropriado e só então habilitar produção. O padrão desativado também impede abrir novos checkouts com uma configuração antiga incompleta.

Não houve revisão automática de estornos/chargebacks nem alteração retroativa de créditos concedidos: esse fluxo de conciliação não está incluído nesta preparação.

## Referências técnicas consultadas

- Mercado Pago, credenciais: https://www.mercadopago.com.br/developers/pt/docs/your-integrations/credentials
- Mercado Pago, assinatura de notificações: https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications
