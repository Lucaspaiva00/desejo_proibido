import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatMessageText, isPrivateCallMessage } from '../../webcliente/js/privateCall.js';
test('portal padroniza aviso histórico e novo sem alterar texto ou tradução do usuário', () => {
  assert.equal(chatMessageText({ tipo: 'SISTEMA', texto: '📹 Iniciou uma ligação de vídeo' }), 'Chamada privada iniciada');
  assert.equal(isPrivateCallMessage({ tipo: 'SISTEMA', metaJson: { evento: 'CHAMADA_PRIVADA_INICIADA' } }), true);
  assert.equal(chatMessageText({ tipo: 'TEXTO', texto: '📹 Iniciou uma ligação de vídeo' }), '📹 Iniciou uma ligação de vídeo');
  assert.equal(chatMessageText({ tipo: 'TEXTO', texto: 'Live', textoExibido: 'Live traduzida' }), 'Live traduzida');
});
test('portal preserva exclusão de aviso da chamada', () => {
  const message = { tipo: 'SISTEMA', foiApagada: true, texto: 'Mensagem apagada', metaJson: { evento: 'CHAMADA_PRIVADA_INICIADA' } };
  assert.equal(isPrivateCallMessage(message), false); assert.equal(chatMessageText(message), 'Mensagem apagada');
});
