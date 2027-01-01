import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createEngine } from '../web/engine.mjs';
import { mask } from '../web/mask.mjs';

const wasm = readFileSync(new URL('../build/find.wasm', import.meta.url));
const copy = (text, spans) => mask(text, spans, new Set()).parts.map((part) => part.text).join('');

// Puts a wrapper around the exports of every instance made during a test.
function watch(t, change = () => ({})) {
  const { Instance } = WebAssembly;
  const seen = { instances: 0, freed: 0 };
  WebAssembly.Instance = function (module, imports) {
    const real = new Instance(module, imports).exports;
    const number = ++seen.instances;
    const blood_free = (...args) => { seen.freed++; real.blood_free(...args); };
    return { exports: { ...real, blood_free, ...change(real, number) } };
  };
  t.after(() => { WebAssembly.Instance = Instance; });
  return seen;
}

// The module with a limit on its memory, so that it really runs out.
function limited(bytes, extraPages) {
  let at = 8;
  const number = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = bytes[at++];
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
  };
  const encode = (value) => (
    value < 128 ? [value] : [(value % 128) | 128, ...encode(Math.floor(value / 128))]
  );
  while (at < bytes.length) {
    const from = at;
    const id = bytes[at++];
    const size = number();
    if (id !== 5) { at += size; continue; }
    const end = at + size;
    assert.equal(number(), 1); // one memory
    number(); // flags
    const min = number();
    const section = [1, 1, ...encode(min), ...encode(min + extraPages)];
    return Buffer.concat([
      bytes.subarray(0, from), Buffer.from([5, section.length, ...section]), bytes.subarray(end),
    ]);
  }
  throw new Error('no memory section');
}

test('finds spans as byte offsets into the text', () => {
  const engine = createEngine(wasm);
  assert.deepEqual(engine.find('ż a@b.es', ''), [{ start: 3, end: 9, kind: 1 }]);
  assert.deepEqual(engine.find('', ''), []);
  const text = 'żółć jan@firma.pl, Łódź';
  assert.equal(copy(text, engine.find(text, 'łódź')), 'żółć [EMAIL 1], [HIDDEN 1]');
});

test('one span per byte fits', () => {
  assert.equal(createEngine(wasm).find('a\n'.repeat(5000), 'a').length, 5000);
});

test('decomposed text matches a composed word list; offsets are for the NFC text', () => {
  const text = 'Pani Żółć, a@b.es'.normalize('NFD');
  const words = 'Żółć'.normalize('NFC');
  assert.notEqual(text, text.normalize('NFC'));
  for (const list of [words, words.normalize('NFD')]) {
    const spans = createEngine(wasm).find(text, list);
    assert.equal(copy(text.normalize('NFC'), spans), 'Pani [HIDDEN 1], [EMAIL 1]');
  }
});

test('good calls use one instance and free their buffers', (t) => {
  const seen = watch(t);
  const engine = createEngine(wasm);
  engine.find('a@b.es', '');
  engine.find('a@b.es', 'x');
  assert.deepEqual(seen, { instances: 1, freed: 6 });
});

const failures = {
  'a trap': () => { throw new WebAssembly.RuntimeError('unreachable'); },
  'the failure code': () => -1,
};

for (const [name, find] of Object.entries(failures)) {
  test(`${name} throws, frees nothing and drops the instance`, (t) => {
    const seen = watch(t, (_, number) => (number === 1 ? { find } : {}));
    const engine = createEngine(wasm);
    assert.throws(() => engine.find('a@b.es', ''), /detection failed/);
    assert.deepEqual(seen, { instances: 1, freed: 0 });
    assert.deepEqual(engine.find('a@b.es', ''), [{ start: 0, end: 6, kind: 1 }]);
    assert.deepEqual(seen, { instances: 2, freed: 3 });
  });
}

test('no memory for a buffer is an error', (t) => {
  watch(t, (_, number) => (number === 1 ? { blood_alloc: () => 0 } : {}));
  const engine = createEngine(wasm);
  assert.throws(() => engine.find('a@b.es', ''), /detection failed/);
  assert.equal(engine.find('a@b.es', '').length, 1);
});

test('the module running out of memory throws, and the next call works', (t) => {
  const seen = watch(t);
  const engine = createEngine(limited(wasm, 256));
  assert.throws(
    () => engine.find('a@b.es '.repeat(150000), ''),
    (error) => error.message === 'detection failed' && error.cause instanceof WebAssembly.RuntimeError,
  );
  assert.equal(seen.freed, 0);
  assert.equal(engine.find('a@b.es', '').length, 1);
  assert.equal(seen.instances, 2);
});
