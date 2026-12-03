import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskContacts } from '../src/utils/antiContato.js';
const cases = [
 ['Olá, meu telefone é (19) 99819-3895. Até mais!', 'Olá, meu telefone é ***************. Até mais!'],
 ['Me segue @joao.silva, por favor.', 'Me segue ***********, por favor.'],
 ['Oi! instagram: joao_silva', 'Oi! instagram: **********'],
 ['meu insta é joao ponto silva', 'meu insta é ****************'],
 ['arroba joao_silva', 'arroba **********'],
 ['i n s t a: joao_silva', 'i n s t a: **********'],
 ['Meu 1n5t4gr4m: joao_silva', 'Meu 1n5t4gr4m: **********'],
 ['in$t@: joao_silva', 'in$t@: **********'],
 ['mande para joao arroba gmail ponto com', 'mande para ***************************'],
 ['https://wa.me/5519998193895', '*'.repeat('https://wa.me/5519998193895'.length)],
 ['instagram ponto com/joao', '*'.repeat('instagram ponto com/joao'.length)],
 ['１９９９８１９３８９５', '***********'],
 ['١٩٩٩٨١٩٣٨٩٥', '***********'],
 ['1️⃣9️⃣9️⃣9️⃣8️⃣1️⃣9️⃣3️⃣8️⃣9️⃣5️⃣', '*'.repeat(33)],
 ['19 9 9 8 1 9 3 8 9 5', '*'.repeat(20)],
 ['dezenove nove nove oito um nove tres oito nove cinco', '*'.repeat('dezenove nove nove oito um nove tres oito nove cinco'.length)],
 ['19\u200b99819\u200d3895', '*'.repeat(13)],
 ['@ j o a o', '*'.repeat(9)],
 ['Olá 👋 @julia_123, tudo bem?', 'Olá 👋 **********, tudo bem?'],
];
for(const [input,expected] of cases)test('oculta: '+input,()=>assert.equal(maskContacts(input),expected));
for(const input of ['Oi, tudo bem?', 'Tenho 25 anos e moro aqui desde 2020.', 'Gosto do seu perfil!', 'Fala comigo aqui amanhã.', 'Vou sair às 19:30.', 'Nasci em 03/12/1995.', 'O preço é R$ 1.250,00.', 'R$ 123456,78', 'A reunião é em 2026-12-03.', 'Não tenho Instagram.', 'Meu instagram não funciona.', 'igualmente!', 'Amanhã farei cinco exercícios.', 'Enviei 3 presentes de 50 créditos.'])test('preserva: '+input,()=>assert.equal(maskContacts(input),input));
test('idempotente e preserva múltiplos trechos e Unicode',()=>{
 const input='Olá, @maria_123; meu número é 19998193895. Obrigado 🌹';const masked=maskContacts(input);assert.equal(maskContacts(masked),masked);assert.ok(masked.startsWith('Olá, '));assert.ok(masked.endsWith('Obrigado 🌹'));assert.ok(!masked.includes('maria'));assert.ok(!masked.includes('19998193895'));
});

test('data e preço não escondem um telefone vizinho',()=>{
 const phone='19998193895';for(const prefix of ['03/12/2026 ', 'R$ 123456,78; '])assert.equal(maskContacts(prefix+phone),prefix+'*'.repeat(phone.length));
 assert.equal(maskContacts('R$ '+phone),'R$ '+'*'.repeat(phone.length));
});
test('números compostos por extenso e separadores/emoji',()=>{
 for(const input of ['vinte e um nove nove oito um nove tres oito nove cinco','19❤️9❤️9❤️8❤️1❤️9❤️3❤️8❤️9❤️5','1x9x9x9x8x1x9x3x8x9x5'])assert.equal(maskContacts(input),'*'.repeat(input.length));
});
