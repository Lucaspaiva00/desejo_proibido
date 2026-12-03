# Ponto 6 — localização e preferências

## Comportamento entregue

- Aplicativo Android/iOS e navegador: busca de cidade ou país com resultados identificados, seleção de ponto no mapa, uso da localização atual mediante permissão e distância de 2, 10, 50, 100 ou 500 km.
- O destino representa o centro do raio de busca; selecionar um país não significa ignorar o raio e mostrar todo o território.
- Cinco destinos recentes por conta, sem duplicatas, com a última distância utilizada. Preferências persistem na API e são recuperadas ao abrir a tela. O aplicativo mantém cache local para indisponibilidade da API.
- Selecionar destino limpa a antiga cidade/UF; editar cidade/UF ou remover destino elimina o filtro por coordenadas. Outros filtros (gênero, idade, foto, verificação e ordenação) continuam combinados.
- A API aplica a distância antes de limitar a lista. Não completa a lista com pessoas fora do raio nem com perfis sem localização compartilhada. Bloqueados, invisíveis, curtidos, pulados e matches seguem excluídos.
- Coordenadas dos perfis não são retornadas no feed. A localização compartilhada já existente é aproximada (arredondamento de 0,1 grau); o raio e a distância exibida, portanto, não têm precisão de GPS. Escolher um destino não altera a localização pública do próprio perfil.
- Preferências que antes recebiam um “ok” sem persistência agora são validadas e gravadas. Falhas são informadas. Requisições de feed antigas não substituem uma busca mais recente.

## Verificação executada

- 4 testes unitários da API: coordenadas zero e validação, distância geográfica, preferências/histórico, normalização dos destinos.
- 4 testes HTTP com Express, JWT, Prisma e PostgreSQL 18 descartável local: São Paulo versus Paris, raio estreito/amplo, área vazia, bloqueados/invisíveis, ausência de coordenadas, isolamento por conta, persistência, autenticação e falha do geocodificador. O provedor externo foi simulado por um endpoint HTTP local nesses testes.
- 2 testes do aplicativo: substituição de cidade/UF sem perder outros filtros; deduplicação, ordenação e limite dos recentes.
- TypeScript sem erros; exportação de bundles Android e web concluída; validação Prisma e sintaxe JavaScript aprovadas.
- Não foi executado teste visual nem de permissão/GPS em aparelho físico. A integração ao provedor público e o carregamento de mapa/tiles dependem de internet e ainda precisam de verificação no dispositivo final.

## Dependências e implantação posterior

A VPS não foi alterada. Para a implantação conjunta dos 11 pontos, executar `npm ci`, `npx prisma generate` e `npx prisma db push --skip-generate` em `api/`, reiniciar a API e atualizar o portal. Os novos campos de `PreferenciaBusca` são opcionais, exceto `local`, que possui valor padrão. A rotina já consta no workflow de deploy existente.

Novo APK precisa de rebuild nativo por incluir `react-native-webview` 13.16.1. Não foi gerado APK neste ponto.

Geocodificação via Photon, consultada pelo servidor com timeout de 8 segundos e cache limitado de cinco minutos. `GEOCODING_URL` permite trocar o serviço por uma instância compatível; padrão `https://photon.komoot.io`. O serviço público não garante disponibilidade e limita uso excessivo. Mapa Leaflet 1.9.4 com tiles OpenStreetMap e atribuição, carregado somente ao abrir o mapa; não inclui localização de terceiros nem token de acesso. Em caso de indisponibilidade da busca, o usuário pode selecionar no mapa; em caso de indisponibilidade do mapa, pode buscar cidade.

## Comandos de teste

```sh
cd api
node --test tests/search-location.test.mjs
# Somente banco local descartável com nome terminado em _test:
SEARCH_INTEGRATION_TEST=true DATABASE_URL=postgresql://.../search_test JWT_SECRET=local-test node --test tests/search-integration.test.mjs
```

No repositório do aplicativo:

```sh
node --test scripts/tests/search-preferences.test.cjs
npm run typecheck
npx expo export --platform android --platform web --output-dir location-build
```
