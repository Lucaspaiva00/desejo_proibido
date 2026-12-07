# Retirar cartão dourado — 07/12/2026

Item identificado no print: Cartão VIP de 10 créditos, imagem /assets/presentes/cartao.png. Não é o outro presente VIP (/assets/presentes/vip.png).

## Aplicação na VPS

Após atualizar main, dentro de api executar:

```sh
node scripts/desativar-cartao-dourado.js
```

O script carrega .env, desativa somente os registros com esse nome ou arquivo de imagem, em transação, e mostra IDs/estado anterior e quantidade alterada. É idempotente: nova execução retorna zero alterações. Não apaga registros, mensagens ou imagem histórica, nem altera preço ou saldo.

O catálogo já lista somente presentes ativos e os envios de chat/live já rejeitam presentes inativos. A seed também marca esse item como inativo para não reativá-lo em instalações futuras. Não executar a seed completa em produção para esta alteração: ela atualiza outros itens/preços.

Validação: 95 testes API/portal passaram, um teste de transporte WebRTC pulado pela restrição do ambiente. A regressão deste item confirma desativação idempotente, exclusão do catálogo, rejeição de envio, demais presentes/preços intactos, histórico e carteiras preservados.

O APK recebe o catálogo da API. A retirada só aparece após executar o script na VPS e recarregar o catálogo/abrir o aplicativo novamente.
