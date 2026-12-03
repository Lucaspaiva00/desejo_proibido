import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destination, distanceKm, normalizePreferences, normalizePlaces } from '../src/services/searchLocation.js';
test('coordenadas zero são válidas; parâmetros parciais, vazios e raio inválido falham', () => {
  assert.deepEqual(destination({ latitude: '0', longitude: '0', raioKm: '10' }), { latitude: 0, longitude: 0, raioKm: 10 });
  assert.equal(destination({}), null);
  for (const input of [{ latitude: 0 }, { latitude: '', longitude: 0, raioKm: 50 }, { latitude: 91, longitude: 0, raioKm: 50 }, { latitude: 0, longitude: 181, raioKm: 50 }, { latitude: 0, longitude: 0, raioKm: 501 }]) assert.throws(() => destination(input));
});
test('distância geográfica atravessa a linha de data e distingue perto/longe', () => {
  assert.equal(distanceKm({latitude:0,longitude:0}, {latitude:0,longitude:0}), 0);
  assert.ok(distanceKm({latitude:0,longitude:179.99}, {latitude:0,longitude:-179.99}) < 3);
  assert.ok(distanceKm({latitude:-23.55,longitude:-46.63}, {latitude:48.85,longitude:2.35}) > 9000);
});
test('preferências: destino limpa cidade antiga e mantém histórico limitado, gênero e filtros', () => {
  const value = normalizePreferences({ latitude: 0, longitude: 0, raioKm: 10, destino: 'Destino', cidade:'Cidade antiga', estado:'SP', genero:'F', idadeMin:25, idadeMax:40, somenteComFoto:true,
    destinosRecentes: Array.from({ length:8 }, (_,i) => ({latitude:i,longitude:i,raioKm:50,destino:`Cidade ${i}`})) });
  assert.equal(value.cidade,''); assert.equal(value.estado,''); assert.equal(value.generoAlvo,'FEMININO'); assert.equal(value.destinosRecentes.length,5); assert.equal(value.somenteComFoto,true);
  assert.equal(normalizePreferences().latitude, null);
  assert.throws(() => normalizePreferences({ idadeMin:40, idadeMax:25 }));
});
test('geocodificação retorna rótulos reais e descarta pontos inválidos', () => {
  const list = normalizePlaces({features:[{geometry:{type:'Point',coordinates:[2.3,48.8]},properties:{name:'Paris',city:'Paris',country:'France'}},{geometry:{type:'Point',coordinates:[500,400]}}]});
  assert.deepEqual(list,[{latitude:48.8,longitude:2.3,destino:'Paris, France'}]);
});
