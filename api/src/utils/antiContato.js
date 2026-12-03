// Detect spans against a normalized view, but mask the original characters.
// This keeps accents, emoji and harmless parts of the conversation unchanged.
function normalizedView(input) {
  let text = '', starts = [], ends = [], offset = 0;
  for (const char of input) {
    const end = offset + char.length;
    let value = char.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}\uFE0E\uFE0F]/gu, '');
    value = value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0));
    for (const c of value) { text += c; for (let i = 0; i < c.length; i++) { starts.push(offset); ends.push(end); } }
    if (!value && ends.length) ends[ends.length - 1] = end;
    offset = end;
  }
  return { text, starts, ends };
}
function rewrite(view, pattern, convert) {
  let text = '', starts = [], ends = [], cursor = 0;
  for (const match of view.text.matchAll(pattern)) {
    text += view.text.slice(cursor, match.index); starts.push(...view.starts.slice(cursor, match.index)); ends.push(...view.ends.slice(cursor, match.index));
    const value = convert(match[0]); text += value;
    for (let i = 0; i < value.length; i++) { starts.push(view.starts[match.index]); ends.push(view.ends[match.index + match[0].length - 1]); }
    cursor = match.index + match[0].length;
  }
  return { text: text + view.text.slice(cursor), starts: [...starts, ...view.starts.slice(cursor)], ends: [...ends, ...view.ends.slice(cursor)] };
}
const NUMBER_WORDS = { zero:'0',um:'1',uma:'1',dois:'2',duas:'2',tres:'3',quatro:'4',cinco:'5',seis:'6',meia:'6',sete:'7',oito:'8',nove:'9',dez:'10',onze:'11',doze:'12',treze:'13',catorze:'14',quatorze:'14',quinze:'15',dezesseis:'16',dezessete:'17',dezoito:'18',dezenove:'19',vinte:'20',trinta:'30',quarenta:'40',cinquenta:'50',sessenta:'60',setenta:'70',oitenta:'80',noventa:'90',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9' };
const numberWords = new RegExp('\\b(?:' + Object.keys(NUMBER_WORDS).join('|') + ')\\b', 'g');
const harmlessHandles = new Set(['nao','não','sim','legal','divertido','funciona','funcionando','aqui','agora','depois','ontem','hoje','amanha','bonito','bom','ruim','fora','privado','publico','e','eh','tem','tenho','uso','usar','gosto','prefiro','desinstalei','esta','estava','novo','nova','so','apenas']);
export function maskContacts(value = '') {
  const input = String(value ?? '');
  if (!input || !/[\p{L}\p{N}@]/u.test(input)) return input;
  const spans = [];
  const base = normalizedView(input);
  const contact = rewrite(base, /\s+(?:ponto|dot)\s+|\s+arroba\s+/g, word => word.includes('arroba') ? '@' : '.');
  const collect = (view, regex, group = 0, accept = () => true) => {
    for (const match of view.text.matchAll(regex)) {
      if (!accept(match)) continue;
      const [start, end] = match.indices[group];
      if (end > start) spans.push([view.starts[start], view.ends[end - 1]]);
    }
  };
  collect(contact, /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}\b/dg);
  collect(contact, /\b[a-z0-9._%+-]+\s+@\s*(?:gmail|hotmail|outlook|yahoo|icloud|proton)[a-z0-9.-]*\.[a-z]{2,24}\b/dg);
  collect(contact, /(?:https?:\/\/|www\.)[^\s<>]+/dg);
  collect(contact, /\b(?:[a-z0-9-]+\s*\.\s*)+(?:com(?:\s*\.\s*br)?|net|org|io|gg|me|app|dev|site|online|link|br)\b(?:\s*\/[^\s<>]*)?/dg);
  collect(contact, /@\s*[a-z0-9_][a-z0-9_.-]{1,63}/dg);
  collect(contact, /@\s*(?:[a-z0-9_]\s+){2,29}[a-z0-9_]\b/dg);
  const social = '(?:' + ['insta','instagram','ig','telegram','discord','whatsapp','whats','wpp','zap','tiktok','facebook','messenger','arroba'].map(word => word.split('').join('[\\s._-]*')).join('|') + ')';
  const socialPattern = new RegExp('\\b' + social + '(?:\\s*[:=]\\s*|\\s+(?:(?:e|eh)\\s+)?)(@?[a-z0-9_][a-z0-9_.-]{1,63})', 'dg');
  const isHandle = m => !harmlessHandles.has(m[1]);
  collect(contact, socialPattern, 1, isHandle);
  const leet = { '0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s' };
  collect(rewrite(contact, /[013457@$]/g, char => leet[char]), socialPattern, 1, isHandle);
  // Numeric words are considered a phone only in a long contiguous digit sequence.
  const tens = { vinte:20, trinta:30, quarenta:40, cinquenta:50, sessenta:60, setenta:70, oitenta:80, noventa:90 };
  const compound = rewrite(base, /\b(vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)\s+e\s+(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b/g, word => { const [ten,,unit] = word.split(/\s+/); return String(tens[ten] + Number(NUMBER_WORDS[unit])); });
  let numeric = rewrite(compound, numberWords, word => NUMBER_WORDS[word]);
  const protectedRanges = [];
  for (const match of base.text.matchAll(/\b(?:(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2}|(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|\d{1,2}:\d{2}(?::\d{2})?)\b/g)) protectedRanges.push([match.index, match.index + match[0].length]);
  for (const match of base.text.matchAll(/(?:r\$|us\$|€|\$)\s*\d{1,6}(?:[.,]\d{2})?\b/g)) protectedRanges.push([match.index, match.index + match[0].length]);
  const protectedOriginal = protectedRanges.filter(([a]) => !/(?:telefone|celular|numero|whats|zap|wpp|ddd)\D{0,12}$/.test(base.text.slice(Math.max(0, a - 35), a))).map(([a,b]) => [base.starts[a], base.ends[b-1]]);
  // Protect dates/prices as barriers, so a nearby phone cannot be swallowed by a date match.
  numeric = { ...numeric, text: numeric.text.split('').map((char,index) => protectedOriginal.some(([a,b]) => numeric.starts[index] < b && numeric.ends[index] > a) ? 'z' : char).join('') };
  collect(numeric, /(?<!\d)(?:\+|\()?\d(?:(?:[^\p{L}\p{N}]|[xX]){0,12}\d){7,14}(?!\d)/dgu);
  if (!spans.length) return input;
  spans.sort((a,b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) { const prev = merged[merged.length - 1]; if (prev && span[0] <= prev[1]) prev[1] = Math.max(prev[1], span[1]); else merged.push([...span]); }
  let output = '', cursor = 0;
  for (const [start,end] of merged) { output += input.slice(cursor,start) + '*'.repeat(end-start); cursor=end; }
  return output + input.slice(cursor);
}
export function containsContato(text) { return maskContacts(text) !== String(text ?? ''); }
export function contatoReason(text) { return containsContato(text) ? 'contato' : null; }
