# Videochamada — ponto 3 — 03/12/2026

## Implementação

- Substitui a tela de preparação por captura real com react-native-webrtc no Android/iOS e WebRTC do navegador no web.
- Aviso de chamada recebida no aplicativo aberto, com aceitar/recusar; Socket.IO e consulta de chamadas pendentes como recuperação de eventos perdidos.
- Vídeo remoto, prévia local, cronômetro, silenciar microfone, ocultar câmera e encerrar.
- Captura encerrada ao sair, colocar o aplicativo em segundo plano ou perder a conexão. Permissões negadas não iniciam a chamada.
- Fila de candidatos ICE até a descrição remota chegar; oferta somente pelo chamador, resposta pelo destinatário e proteção contra eventos de outras sessões.
- API rejeita chamadas concorrentes do mesmo participante, terceiros, perfis bloqueados/inativos e sessão expirada. Socket autenticado por JWT; não aceita identidade informada apenas por userId.
- Sala e sinalização restritas aos participantes da sessão; encerramento avisa a outra pessoa. O portal também informa a conexão e usa a fila de ICE.
- Reinício da API encerra sessões antigas. Chamada tocando expira em 45 s; aceita sem conectar expira em 30 s.
- Mantidos 10 créditos por minuto completo, debitados do chamador. Contagem começa somente quando ambos informam conexão WebRTC, sem débito por recusa ou falha de conexão. Débito e atualização dos minutos são transacionais; saldo insuficiente encerra.
- Socket compartilhado é trocado ao mudar a conta e desconectado ao sair, evitando identidade anterior no recebimento de chamadas.

## Banco e infraestrutura antes da publicação final

O schema acrescenta `conversaId` e `conectouEm` opcionais em SessaoLigacao. Rodar `prisma generate` e `prisma db push` no deploy planejado após os 11 ajustes.

Configurar o coturn/relay e as variáveis `TURN_URLS`, `TURN_USERNAME`, `TURN_PASSWORD` no servidor. O app recebe ICE pelo endpoint autenticado `/conversas/ice-servers`; nenhuma senha TURN é fixada no código novo. Verificar TLS, proxy WebSocket para `/api/socket.io` e portas de relay do coturn. STUN sozinho não garante chamadas entre operadoras/redes diferentes.

Recebimento implementado com o aplicativo aberto. Chamar um app encerrado pelo sistema exigiria integração adicional de push/telefonia nativa; esse comportamento não foi implementado nesta etapa.

## Testes e limites

- Testes HTTP + PostgreSQL + dois clientes Socket.IO: acesso, toque, aceitar/recusar, sala protegida, expiração, concorrência, conexão dos dois participantes antes da contagem, débito idempotente, saldo insuficiente e queda de conexão.
- Testes do motor do app com adaptadores simulados: SDP/ICE, fila de ICE, descarte de eventos de outra chamada, permissões, cancelamento durante captura/início, microfone/câmera e liberação dos recursos.
- Teste de troca de conta do socket compartilhado; regressões de mensagens, áudio e presentes.
- TypeScript e exportação Android/web aprovados.

O teste opcional de transporte real com @roamhq/wrtc e fontes sintéticas está incluído em `api/tests/video-integration.test.mjs`. Neste runtime foi **pulado**, pois `os.networkInterfaces()` é bloqueado, impedindo ICE de descobrir as interfaces. Não se considera comprovada a transmissão de imagem/som entre dois aparelhos.

Para rodar em host de testes com interfaces liberadas, usar PostgreSQL local descartável `_test`, `CHAT_INTEGRATION_TEST=true`, `JWT_SECRET` de teste, `VIDEO_APP_ROOT` apontando ao checkout do app e `WEBRTC_NATIVE_TEST_MODULE` apontando à instalação de @roamhq/wrtc. Executar `node --test tests/video-integration.test.mjs` dentro de api.

VPS e APK não publicados nesta etapa. Após deploy: testar Android ↔ Android e navegador ↔ Android com contas distintas, primeiro na mesma rede e depois Wi-Fi ↔ 4G/5G; confirmar imagem e som nos dois sentidos, permissões, recusa, encerramento remoto, perda de rede e saldo.
