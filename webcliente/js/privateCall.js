export function isPrivateCallMessage(message) {
  if (message?.foiApagada || message?.tipo !== 'SISTEMA') return false;
  if (message.metaJson?.evento === 'CHAMADA_PRIVADA_INICIADA') return true;
  const text = String(message.texto || '').trim();
  return text === 'Chamada privada iniciada' || /^(?:📹\s*)?Iniciou uma ligação de vídeo[.!]?$/iu.test(text);
}
export function chatMessageText(message) {
  return isPrivateCallMessage(message) ? 'Chamada privada iniciada' : message?.textoExibido || message?.texto || '';
}

export const privateCallIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="12" height="14" rx="3"/><path d="m15 9 6-3v12l-6-3z"/></svg>`;
