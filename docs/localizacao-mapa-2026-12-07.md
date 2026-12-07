# Localização e mapa — revisão de 07/12/2026

## Correções

- Minha localização e distância aproximada usam a posição recente do sistema (até 2 minutos, precisão requerida de até 2 km) após verificar a permissão. Sem posição recente, pedem uma leitura balanceada com prazo de 10 segundos e erro explícito. Não se grava uma posição nova quando a leitura expirou.
- O botão Minha localização mostra Localizando e bloqueia toques repetidos. Resultados de um modal fechado ou reaberto não alteram o rascunho novo.
- Preferências abertas pelo perfil não esperam a consulta de perfis/presença terminar; o modal pode renderizar enquanto o feed carrega.
- A WebView/iframe do mapa mantém seu documento durante seleção de ponto e mudança de raio. Atualizações são enviadas por mensagem e preservam o zoom; centros escolhidos fora do mapa movem a câmera sem reiniciá-la.
- Contêiner do mapa com altura explícita, controles +/− maiores, zoom por gesto habilitado e recálculo do tamanho ao exibir/redimensionar. Marcador vetorial não depende de baixar uma imagem de ícone.
- Falhas de carregamento exibem uma mensagem com alternativa de busca por cidade.
- Portal web também mantém o iframe, usa cache recente do navegador e mostra carregamento da localização.

## Validação

42 testes do app aprovados, incluindo posição recente, falta de cache, permissão negada, GPS sem resposta, atualização do mapa sem reiniciar zoom e sincronização da WebView após carregar. TypeScript e exportação Android/web aprovados.

92 testes da API/portal aprovados, incluindo a preservação do iframe no portal. O teste anterior de transporte WebRTC continua pulado por restrição do ambiente (não é desta alteração).

A tentativa de preview visual isolado no navegador foi bloqueada pela política de URLs do navegador; não se considera feito teste visual no celular. Validar após deploy/novo APK: abrir preferências pelo perfil, selecionar Minha localização com/sem cache, negar permissão, ampliar/reduzir/arrastar mapa, selecionar ponto, mudar raio e conferir perfis retornados.

As imagens do mapa dependem de rede (Leaflet/CDN e OpenStreetMap). Sem GPS nem cache, continua sendo necessário esperar o aparelho obter posição ou escolher cidade/ponto no mapa.

Sem alteração de escopo de modo invisível/Boost. Sem deploy VPS, merge ou build Expo nesta rodada. Alterações seguem na mesma branch de revisão do áudio/vídeo, `fix/revisao-jackson-2026-12-07`, nos dois repositórios.
