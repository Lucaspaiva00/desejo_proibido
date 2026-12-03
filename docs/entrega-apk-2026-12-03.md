# APK de teste solicitado — 03/12/2026

Por pedido explícito do usuário, foi solicitado build **Android APK**, perfil **preview**, na conta Expo `lucaspaiva00`, sem publicação nas lojas:

https://expo.dev/accounts/lucaspaiva00/projects/desejo-proibido-app/builds/52566f38-2411-41d0-b693-fcd8923335d5

Fonte: repositório `Lucaspaiva00/desejo-proibido-app`, commit `479f04ca89e7d9216211814e6353a3500f1cd919`, branch `fix/teclado-chat-android`. O perfil preview já define `buildType: apk`. Não foi usado o commit antigo da main.

Último estado observado: **Queued**, fila gratuita da Expo, previsão de aproximadamente 1h16 restante. O build foi solicitado às 15h57 de São Paulo. Não há APK final confirmado neste registro. O botão de download só deverá ser entregue como arquivo pronto após a conclusão do build. Não foi contratado plano pago para furar a fila.

## Validação local conjunta

- Aplicativo: 28 testes passaram.
- API: 86 testes passaram, zero falhas, um teste de mídia WebRTC real ignorado por falta do módulo/ambiente apropriado.
- Total: 114 testes aprovados, um ignorado.
- TypeScript sem erros. Bundles Android e web exportados com sucesso no ponto 8.
- Integrações de mensagens, leitura, áudio/liberação, presentes, repasses, localização, contatos e pagamento simulado verificadas em PostgreSQL local descartável. Testes de tela com renderização React.
- Não foram executados testes de câmera, microfone, GPS ou chamada real entre dois celulares. Não houve cobrança real nem teste bancário com credenciais de produção.

## Dependência da API

O APK aponta por padrão para `https://desejoproibido.app/api`. A VPS ainda não foi atualizada, conforme a instrução anterior do usuário. Alterações no APK não publicam a API: mensagens/leitura, repasse, localização persistida, contatos e novas rotas de chamada dependem do pull/deploy da branch `fix/mensagens-leitura` e do Prisma. A configuração de TURN também precisa ser aplicada para validar chamadas em redes restritivas.

Os dados CNPJ não foram fornecidos: o ponto 9 foi apenas preparado, com recebimentos desativados por padrão. O ponto 5 foi cancelado; catálogo mantido. O ponto 11 ainda não foi solicitado nesta sequência.

A solicitação de Google Play/App Store e conferência de renovação Apple foi substituída pelo pedido de entregar o APK pela Expo. Não foi publicado nas lojas nem renovada assinatura Apple.
