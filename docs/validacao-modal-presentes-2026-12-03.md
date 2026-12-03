# Modal de presentes — ponto 4 — 03/12/2026

- Grade de três colunas no tamanho da referência (393 px); duas em telas abaixo de 340 px. Área dos itens com rolagem, mantendo saldo e confirmação no rodapé.
- Imagens maiores, valores legíveis, borda dourada e marca de seleção. Nomes preservados para acessibilidade, sem nomes visíveis sob as imagens.
- Tocar no item apenas seleciona. O envio ocorre pelo botão separado, com bloqueio durante a requisição e proteção contra toque duplicado.
- Saldo insuficiente e chat não liberado desabilitam o envio com orientação. Falhas de carregamento oferecem nova tentativa; falhas de envio ficam no modal, preservando a seleção.
- Fechamento por X, bloqueado durante envio. No portal, foco retorna ao controle que abriu o modal.
- Mesmo fluxo no aplicativo e no portal. O catálogo e os preços existentes foram preservados; alterações de itens ficam para o ponto 5.

## Verificação

5 testes do componente com React e react-test-renderer: seleção sem envio automático, confirmação única, saldo insuficiente/atualizado, erro com nova tentativa e fechamento/carregamento. TypeScript, sintaxe JavaScript do portal e exportação Android/web passaram.

Não houve publicação na VPS nem novo APK. A revisão visual em aparelhos reais permanece para a instalação do build após os ajustes; não há captura de tela validada do novo modal nesta etapa.
