# Deploy automático — Desejo Proibido

O workflow `.github/workflows/deploy-vps.yml` atualiza a VPS automaticamente após cada `git push origin main`.

## Secrets necessários no GitHub

Em **Settings → Secrets and variables → Actions → New repository secret**, cadastrar:

- `VPS_HOST`: IP ou host da VPS.
- `VPS_USER`: usuário SSH usado no PowerShell/SSH.
- `VPS_SSH_KEY`: chave privada SSH que tenha acesso à VPS.
- `VPS_APP_PATH`: caminho completo do repositório na VPS, por exemplo `/var/www/desejo_proibido`.
- `PM2_APP_NAME`: nome exato mostrado em `pm2 status` para a API.

Além dos secrets, crie em **Settings → Secrets and variables → Actions → Variables**:

- `VPS_DEPLOY_ENABLED` = `true`

Enquanto essa variável não existir/for diferente de `true`, o job fica pulado em vez de falhar. Assim o primeiro commit deste pacote pode ser enviado antes da configuração SSH.

## Primeiro deploy deste pacote

Este pacote adiciona campos/tabelas no Prisma. O projeto atual não possui diretório de migrations versionadas, então o fluxo usa `prisma db push` **sem** `--accept-data-loss`. Alterações destrutivas serão bloqueadas pelo Prisma em vez de apagarem dados.

Antes do primeiro `db push` em produção, faça backup do PostgreSQL com a ferramenta/procedimento já usado na VPS.

## Variáveis de ambiente novas (API)

Todas têm defaults, mas podem ser definidas no `.env` da VPS:

```env
CREATOR_CREDITO_VALOR_CENTAVOS=1
CREATOR_MIN_SAQUE_CREDITOS=5000
CREATOR_MAX_SAQUE_CREDITOS=10000000
LIVE_MAX_META_CREDITOS=100000000
```

- A divisão de presentes de chat e lives é fixa: 60% criadora / 40% plataforma. `LIVE_PLATFORM_FEE_PERCENT` é legado e não altera mais a regra.
- `CREATOR_CREDITO_VALOR_CENTAVOS`: conversão usada para o valor estimado/saque.
- `CREATOR_MIN_SAQUE_CREDITOS`: mínimo de créditos para solicitar saque.
- `CREATOR_MAX_SAQUE_CREDITOS`: teto por solicitação.
- `LIVE_MAX_META_CREDITOS`: maior meta permitida em uma live.

## Mercado Pago e presentes de live

- Configure `MP_ACCESS_TOKEN` com a credencial de produção da conta Mercado Pago vinculada ao CNPJ e confira `APP_URL`, `WEB_URL` e `MP_WEBHOOK_SECRET` no ambiente da API.
- Não é necessário alterar `LIVE_PLATFORM_FEE_PERCENT`: a API aplica 60%/40% mesmo que o ambiente antigo ainda contenha outro percentual.

## Segurança

Não coloque senha, token, chave PIX ou chave SSH dentro do repositório. Chaves de deploy ficam somente em GitHub Secrets e credenciais de produção ficam no `.env` da VPS.

## Compatibilidade com criadoras que já faziam live

Depois do primeiro `prisma db push`, rode uma única vez:

```bash
cd "$VPS_APP_PATH/api"
node scripts/backfill-existing-creators.js
```

O script aprova somente contas femininas, 18+, que já possuíam histórico de live antes do novo fluxo de aprovação. Ele não aprova automaticamente novas contas.


## Recebimentos na empresa — preparação do ponto 9

O Jackson ainda não forneceu os dados. Use `api/config/recebimentos.env.example` como referência para o `.env` privado da VPS. O padrão é **recebimentos desativados** (`PAGAMENTOS_HABILITADOS=false`); não coloque credenciais reais no Git.

Campos: `MP_ENVIRONMENT` (`test`/`production`), `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` (assinatura oficial), `MP_COLLECTOR_ID`, `RECEBEDOR_CNPJ`, `RECEBEDOR_RAZAO_SOCIAL`, `APP_URL` e `WEB_URL`. Em produção as URLs precisam de HTTPS. `RECEBEDOR_BANCO`, `RECEBEDOR_PIX_TIPO` e `RECEBEDOR_PIX_CHAVE` são referências administrativas, não redirecionam o checkout nem fazem transferências.

Antes de ativar, executar `npm run recebimentos:verificar` na pasta `api/`. A consulta é somente leitura; compara o ID da conta e o CNPJ informado com a identificação retornada pela API. Se o provedor não retornar CNPJ, a verificação falha e exige conferir a titularidade, sem inventar que ela foi confirmada. O checkout repete a verificação antes de gerar uma preferência.

Cadastrar no painel Mercado Pago o Webhook de **pagamentos**: `https://desejoproibido.app/api/pagamentos/webhook/mercadopago`. Usar a assinatura secreta desse webhook em `MP_WEBHOOK_SECRET`. A URL não contém segredo e o antigo parâmetro `?secret=` não substitui a assinatura `x-signature`.

O painel **Configurações → Recebimentos da empresa** mostra campos pendentes, empresa e CNPJ mascarado. Nunca retorna token ou chave PIX completa. Ativar somente depois de preencher/conferir os dados e realizar a validação de integração com a conta correta. Este pacote não ativou a VPS nem processou pagamentos reais.
