import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { mapState } from '../../webcliente/js/mapDocument.js';
const source = readFileSync(new URL('../../webcliente/js/feed.js', import.meta.url), 'utf8');
const methods = source.slice(source.indexOf('function renderPlaces()'), source.indexOf('function choosePlace(place)'));
function fixture() {
  const calls = { documents: 0, updates: [] };
  const nodes = new Map();
  const node = id => { if (!nodes.has(id)) nodes.set(id, { value: '50', replaceChildren() {}, append() {} }); return nodes.get(id); };
  let html = '';
  const placeMap = { hidden: false, get srcdoc() { return html; }, set srcdoc(value) { calls.documents++; html = value; }, contentWindow: { postMessage: data => calls.updates.push(JSON.parse(data)) } };
  const ctx = vm.createContext({ document: { getElementById: node, createElement: () => ({}) }, placeMap, destination: { latitude: 1, longitude: 2, destino: 'Teste' }, recentPlaces: [], mapState, mapDocument: () => '<map>' });
  vm.runInContext(methods, ctx);
  return { ctx, calls, placeMap, node };
}
test('portal mantém iframe e zoom ao trocar raio, destino ou ocultar e reabrir mapa', () => {
  const f = fixture(); f.ctx.renderPlaces(); assert.equal(f.calls.documents, 1);
  f.node('fRaio').value = '100'; f.ctx.renderPlaces();
  assert.equal(f.calls.documents, 1); assert.equal(f.calls.updates.at(-1).raioKm, 100);
  f.placeMap.hidden = true; f.ctx.renderPlaces(); f.placeMap.hidden = false; f.ctx.renderPlaces();
  assert.equal(f.calls.documents, 1);
  f.ctx.destination = { latitude: 0, longitude: 0, destino: 'Zero' }; f.ctx.renderPlaces();
  assert.equal(f.calls.updates.at(-1).latitude, 0); assert.equal(f.calls.updates.at(-1).selected, true);
});
test('remover destino atualiza mapa sem recarregar documento', () => {
  const f = fixture(); f.ctx.renderPlaces(); f.ctx.destination = null; f.ctx.renderPlaces();
  assert.equal(f.calls.documents, 1); assert.equal(f.calls.updates.at(-1).selected, false);
});
