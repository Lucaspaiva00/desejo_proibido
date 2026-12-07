import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../../webcliente/js/conversas.js', import.meta.url), 'utf8');
const part = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const start = part('async function iniciarGravacao(ev)', 'async function pararGravacao(ev)');
const cancelAndPointer = part('function cancelarGravacao(ev)', 'btnAudio?.addEventListener("contextmenu"');
function fixture() {
  const pending = [], calls = { started: 0, stopped: 0, sent: 0, alerts: [], attached: 0 };
  const context = vm.createContext({
    console, state: { conversaId: 'chat', chatLiberado: true }, document: { hidden: false },
    navigator: { mediaDevices: { getUserMedia: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) } },
    MediaRecorder: class { constructor() { this.state = 'inactive'; } start() { this.state = 'recording'; calls.started++; } stop() { this.state = 'inactive'; } },
    alert: (message) => calls.alerts.push(message), btnAudio: { classList: { add() {} } },
    audioStream: null, mediaRecorder: null, audioChunks: [], isAudioStarting: false, isRecordingAudio: false,
    audioGestureVersion: 0, activeAudioPointerId: null, audioPressStartedAt: 0, audioWasCanceled: false,
    isPointerOverCancel: false, audioStartX: 0, audioCurrentDeltaX: 0,
    getClientXFromEvent: () => 100, getSupportedAudioMimeType: () => 'audio/webm', showCreditWall() {},
    attachAudioDragListeners: () => { calls.attached = 1; }, detachAudioDragListeners: () => { calls.attached = 0; },
    showCancelAudioButton() {}, showAudioRecordingUI() {}, startAudioTimer() {}, stopAudioTimer() {},
    releaseAudioPointerCapture() {}, resetAudioUI() {}, stopAudioTracks() {},
    getAudioCancelThreshold: () => -55, isEventOverCancelButton: () => false,
    pararGravacao: () => { calls.sent++; },
  });
  vm.runInContext(start + cancelAndPointer, context);
  const stream = () => ({ getTracks: () => [{ stop: () => calls.stopped++ }] });
  return { context, calls, pending, stream, event: { pointerId: 1, preventDefault() {}, stopPropagation() {} } };
}
test('soltar durante permissão não deixa microfone iniciar depois', async () => {
  const f = fixture(); const operation = f.context.iniciarGravacao(f.event);
  assert.equal(f.calls.attached, 1);
  f.context.handleAudioPointerUp(f.event); f.pending[0].resolve(f.stream()); await operation;
  assert.equal(f.calls.started, 0); assert.equal(f.calls.stopped, 1); assert.equal(f.calls.sent, 0); assert.equal(f.calls.attached, 0);
});
test('permissão atrasada de gesto cancelado não interfere em nova gravação', async () => {
  const f = fixture(); const old = f.context.iniciarGravacao(f.event);
  f.context.handleAudioPointerCancel(f.event);
  const current = f.context.iniciarGravacao(f.event);
  f.pending[0].resolve(f.stream()); await old;
  assert.equal(f.context.isAudioStarting, true);
  f.pending[1].resolve(f.stream()); await current;
  assert.equal(f.calls.started, 1); assert.equal(f.context.isRecordingAudio, true);
});
test('mudar conversa enquanto permite microfone descarta captura e limpa gesto', async () => {
  const f = fixture(); const operation = f.context.iniciarGravacao(f.event);
  f.context.state.conversaId = 'outro'; f.pending[0].resolve(f.stream()); await operation;
  assert.equal(f.calls.started, 0); assert.equal(f.calls.stopped, 1); assert.equal(f.calls.attached, 0);
});
