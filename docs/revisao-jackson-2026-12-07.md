# Revisão do vídeo do Jackson — 07/12/2026

## Alterações

- Áudio: preserva o componente de entrada durante a gravação, captura o gesto no botão em vez do ícone nativo e mantém o controle ao renderizar o cronômetro. A passagem temporária por `inactive` não cancela o gravador; sair da tela, ir para segundo plano ou arrastar continuam cancelando.
- Duração: usa também o tempo decorrido desde o início da captura quando o status do gravador nativo ainda está atrasado. Tempo gasto solicitando permissão não conta como áudio.
- Modal Mais ações: X no cabeçalho, alvo de toque de 44 pontos e rótulo acessível; removido o botão textual Fechar.
- Videochamada: aguarda sinal READY do destinatário; processa a fila de ICE em sequência; reconhece conexão pelo evento ICE nativo; tolera desconexão de mídia transitória por até 10 segundos. Não repete a confirmação de conexão/cobrança.

## Portal web

O gesto de áudio passa a acompanhar soltar/cancelar desde antes de a permissão resolver. Capturas tardias são encerradas sem envio e não interferem em um novo gesto. Mudança de conversa durante a permissão também descarta a captura. A oferta especulativa por temporizador foi retirada do portal.

## Publicação coordenada

A API/portal tem correções complementares na branch `fix/revisao-jackson-2026-12-07` do repositório `Lucaspaiva00/desejo_proibido`: READY somente após o destinatário entrar na sala e proteção dos gestos de áudio durante a permissão do navegador. Publicar essa API antes de distribuir o novo APK.

Nenhuma alteração aplicada na VPS e nenhum novo build Expo solicitado nesta revisão. O APK anterior não inclui estas mudanças.

## Validação

34 testes do app aprovados e TypeScript sem erros. A API/portal passou em 90 testes; 1 teste WebRTC com transporte real foi pulado por bloqueio de enumeração de interfaces de rede neste ambiente. Os testes de motor usam adaptadores simulados; não comprovam câmera/microfone físicos.

Após deploy e novo APK: duas contas/aparelhos, áudio segurar/soltar, timer, arrastar/cancelar, primeira permissão, fechar/reabrir; videochamada com aceitar/recusar, imagem/som nos dois sentidos, Wi-Fi ↔ dados móveis e encerramento remoto.

## Catálogo

Sem alterações em itens ou preços: Lucas pediu confirmar com Jackson qual item retirar e qual substituto/preço cadastrar. Tradução e máscara de contatos não receberam alterações nesta revisão; suas regressões estão cobertas pela suíte da API.
