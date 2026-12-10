# Instalação da credencial da empresa

O aplicativo continua usando a mesma API de pagamentos da VPS. Tokens e client secrets não entram no APK nem no código versionado.

Script: api/scripts/configurar-mercadopago.js. Recebe somente o Access Token via stdin, consulta a conta no Mercado Pago, exige identificação CNPJ, verifica a compatibilidade com a configuração existente e só então substitui MP_ACCESS_TOKEN no .env privado. Preserva banco, assinatura de webhook, URLs e demais campos. Cria backup 0600 e substitui arquivo atomicamente. Uma credencial inválida, CPF, falha de conexão, desativação explícita ou divergência na configuração estrita não altera o arquivo. O script não cria cobrança e não reinicia a API.

Na VPS, executar na pasta api:

```bash
read -r -s -p 'Cole o Access Token do Mercado Pago: ' DP_MP_TOKEN </dev/tty
printf '\n'
printf '%s' "$DP_MP_TOKEN" | node scripts/configurar-mercadopago.js
unset DP_MP_TOKEN
npm run recebimentos:verificar
systemctl restart desejo-api.service
```

O valor colado deve ser o Access Token, não o client secret, public key nem uma chave PayPal. A entrada fica oculta e não entra como comando no histórico do shell.

Validação: três testes de instalação em arquivo temporário e seis de configuração passaram. Sem troca de preços. PayPal não está integrado ao checkout atual; suas chaves não substituem as do Mercado Pago. Para ativação em produção, ainda é necessária a execução na VPS e validação do novo recebedor na tela do checkout.
