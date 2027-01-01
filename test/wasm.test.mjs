import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const FAILED = 0xFFFFFFFF;
const PAGE = 65536;
const MIB = 1048576;

const compiled = () => new WebAssembly.Module(readFileSync(new URL('build/find.wasm', root)));

// One instance. Every buffer comes from the module's own allocator: the module
// takes all memory above its heap base for itself, so pages that the caller adds
// with `memory.grow` are overwritten.
function load({ outLen = 3 * MIB } = {}) {
  const { exports } = new WebAssembly.Instance(compiled(), {});
  exports.__wasm_call_ctors();

  function alloc(size) {
    const at = exports.blood_alloc(size, 16) >>> 0;
    assert.notEqual(at, 0, 'out of memory');
    return at;
  }

  // A view is made after each allocation or call, which may grow the memory.
  function write(bytes) {
    const at = alloc(bytes.length || 1);
    new Uint8Array(exports.memory.buffer).set(bytes, at);
    return at;
  }

  function find(text, words = '') {
    const textBytes = Buffer.from(text);
    const wordBytes = Buffer.from(words);
    const textAt = write(textBytes);
    const wordsAt = write(wordBytes);
    const outAt = alloc(4 * outLen);
    try {
      const count = exports.find(textAt, textBytes.length, wordsAt, wordBytes.length, outAt, outLen) >>> 0;
      if (count === FAILED) return FAILED;
      const out = new Uint32Array(exports.memory.buffer, outAt, 3 * count);
      return Array.from({ length: count }, (_, i) => (
        { start: out[3 * i], end: out[3 * i + 1], kind: out[3 * i + 2] }
      ));
    } finally {
      exports.blood_free(textAt, textBytes.length || 1);
      exports.blood_free(wordsAt, wordBytes.length || 1);
      exports.blood_free(outAt, 4 * outLen);
    }
  }

  return { exports, find, alloc, write };
}

test('the module has no imports', () => {
  assert.deepEqual(WebAssembly.Module.imports(compiled()), []);
});

test('find is the only ffi symbol', () => {
  const manifest = readFileSync(new URL('package.blood', root), 'utf8');
  assert.match(manifest, /symbols: \["find"\]/);
  assert.doesNotMatch(manifest, /allow_ffi/);
});

test('find writes byte offsets and kinds', () => {
  const { find } = load();
  assert.deepEqual(find('ż a@b.es'), [{ start: 3, end: 9, kind: 1 }]);
  assert.deepEqual(find('Acme: a@b.es', 'acme'), [
    { start: 0, end: 4, kind: 8 },
    { start: 6, end: 12, kind: 1 },
  ]);
  assert.deepEqual(find(''), []);
  assert.deepEqual(find('nothing here'), []);
});

test('bad UTF-8 and a full buffer are errors, not a clean result', () => {
  const { find } = load();
  assert.equal(find(Buffer.from([0x61, 0xFF])), FAILED);
  assert.equal(find('a@b.es', Buffer.from([0xC3])), FAILED);
  assert.equal(load({ outLen: 5 }).find('a@b.es c@d.es'), FAILED);
  assert.equal(load({ outLen: 6 }).find('a@b.es c@d.es').length, 2);
});

test('1 MiB of text works again and again in the same memory', (t) => {
  const { exports, find } = load();
  const line = 'Jan Kowalski, jan@firma.pl, +48 600 123 456, ES91 2100 0418 4502 0005 1332\n';
  const prose = 'Nothing to hide in this line of ordinary text, only words and more words.\n';
  const fill = (part) => part.repeat(Math.floor(MIB / Buffer.byteLength(part)));
  const inputs = {
    'dense values': [fill(line), 'Jan Kowalski', 4 * Math.floor(MIB / line.length)],
    'plain prose': [fill(prose), 'Kowalski', 0],
    'one span per two bytes': ['a\n'.repeat(MIB / 2), 'a', MIB / 2],
  };
  const sizes = [];
  for (let round = 0; round < 5; round++) {
    for (const [name, [text, words, count]] of Object.entries(inputs)) {
      const started = performance.now();
      const spans = find(text, words);
      const took = performance.now() - started;
      assert.equal(spans.length, count, name);
      if (round === 0) t.diagnostic(`${name}: ${spans.length} spans in ${took.toFixed(0)} ms`);
    }
    sizes.push(exports.memory.buffer.byteLength);
  }
  t.diagnostic(`memory after each round, MiB: ${sizes.map((size) => size / MIB).join(', ')}`);
  assert.deepEqual(sizes.slice(2), Array(3).fill(sizes[1]));
});

test('a call leaves its buffers alone, so a second call gives the same result', () => {
  const { exports, alloc, write } = load();
  const text = Buffer.from('Jan Kowalski, jan@firma.pl, +48 600 123 456\n'.repeat(1500));
  const textAt = write(text);
  const outAt = alloc(4 * 9000);
  for (let call = 0; call < 3; call++) {
    assert.equal(exports.find(textAt, text.length, textAt, 0, outAt, 9000) >>> 0, 3000);
    assert.ok(text.equals(new Uint8Array(exports.memory.buffer, textAt, text.length)), 'text was overwritten');
  }
});
