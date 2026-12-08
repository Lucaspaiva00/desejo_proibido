# Restauração da integração existente

Causa: f607408 introduziu variáveis de ativação e CNPJ obrigatórias no checkout e alterou a autenticação dos callbacks, sem migração da configuração já instalada. A ausência da nova flag passou a desligar o checkout mesmo com token válido.

Correção: distinguir instalação anterior (sem campos CNPJ/ambiente/collector) da configuração nova. A credencial anterior mantém o checkout ativo quando a flag não existe. A conta é derivada da API autenticada do Mercado Pago e comparada ao collector da preferência e de cada pagamento. Credenciais não são alteradas nem expostas. A verificação da conta usa o endpoint /users/me do Mercado Pago.

Callback antigo: no modo compatível, valida segredo existente por comparação de hashes em tempo constante. Quando existe assinatura, exige sua validação e nunca permite fallback após assinatura inválida. Na configuração nova, continua exigindo assinatura oficial. Sem segredo, não libera créditos. Pagamento é consultado no provedor; recebedor, ID, valor, moeda e external_reference são conferidos antes de creditar. Notificações repetidas/concorrentes permanecem idempotentes.

Validação: 12 testes de configuração e integração em PostgreSQL descartável, com API do Mercado Pago simulada. Incluem checkout com configuração anterior, conta divergente, callback antigo válido/inválido, assinatura inválida, moeda/valor incorretos, pagamento pendente e duplicação concorrente de callbacks. Nenhum teste foi executado contra o banco ou a conta financeira de produção.

Deploy: pull na VPS, executar npm run recebimentos:verificar em api, reiniciar desejo-api.service e validar /api/health. Não requer migração de banco, npm ci ou novo APK para restaurar a rota compartilhada por site e app. A ativação real e o checkout de produção ainda precisam ser confirmados após deploy; false explícito é preservado, sem sobrescrever configuração privada.
