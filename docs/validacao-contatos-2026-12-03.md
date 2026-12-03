# Ponto 7 — ocultação de contatos em mensagens

## Comportamento

A API substitui somente os trechos identificados como contato por asteriscos, mantendo o restante da mensagem. A mensagem deixa de ser recusada integralmente. A cobrança normal por envio, abertura individual, permissões e confirmação de leitura permanecem.

Cobertura: telefones com 8 a 15 dígitos, DDD e código do país; separadores, espaços, emoji, caracteres invisíveis, dígitos Unicode e números por extenso (incluindo dezenas compostas); arrobas; identificadores após indicações de rede social, inclusive grafias como `i n s t a` e `1n5t4gr4m`; e-mails, links e formas como `ponto` e `arroba` por extenso. Datas, horários e valores monetários comuns têm tratamento para reduzir falsos positivos.

A regra fica no servidor e vale para app e portal:

- Envio e edição gravam apenas o texto mascarado, também em `textoOriginal`.
- Edição elimina traduções antigas da mensagem. Logs de depuração que imprimiam o conteúdo editado foram removidos.
- Histórico e prévia da lista mascaram textos antigos na saída; não há migração destrutiva dos registros históricos.
- Tradução recebe o texto protegido e mascara a resposta, inclusive traduções antigas em cache.
- O chat Socket.IO da live e o texto opcional de gorjeta também aplicam a regra.
- Envio/edição de texto validam limite de 10.000 caracteres antes do processamento.

## Validação

36 testes unitários de detecção e preservação de texto, 5 testes de integração com Express/JWT/Prisma/PostgreSQL local descartável e Socket.IO, e 11 testes anteriores de mensagens/leitura/cobrança: **52 testes aprovados**.

Casos integrados incluem envio/recebimento entre duas contas, consulta ao registro gravado, edição com invalidação de cache, histórico legado, prévia, tradução em cache, bloqueio de terceiro, tamanho e autenticação, além de transmissão mascarada na live. Os testes anteriores preservam abertura individual, cobrança atômica e liberação de áudio. Um teste antigo de distância foi atualizado para importar a função extraída no ponto 6, em vez de procurar a função no controller antigo.

```sh
node --test tests/contact-mask.test.mjs
# Somente em banco local descartável terminado em _test:
CONTACT_INTEGRATION_TEST=true CHAT_INTEGRATION_TEST=true DATABASE_URL=postgresql://.../contacts_test JWT_SECRET=local-test node --test tests/contact-integration.test.mjs tests/chat-integration.test.mjs tests/chat-regressions.test.mjs
```

## Limites e publicação

Detecção por regras sobre o texto de cada mensagem. Não faz OCR em fotos, transcrição de áudio, nem reconstrói contatos divididos entre várias mensagens. Não garante reconhecimento de toda codificação inventada; novos exemplos podem virar regras/testes. Não foram feitos testes em aparelho físico neste ponto; a alteração é central na API.

VPS não alterada. Não exige novos campos no banco nem novo APK exclusivamente para esta regra. Será ativada quando a API for atualizada no deploy conjunto dos ajustes.
