// Runs the WebAssembly detector.

const FAILED = 0xFFFFFFFF;

// `find(text, words)` gives `{start, end, kind}` spans. The offsets are UTF-8
// bytes of `text.normalize('NFC')`, not of `text`, so `mask` must be given that
// normalized text. `words` has one word per line and is normalized the same way.
//
// `find` throws when the result cannot be trusted; it never returns an empty
// list in that case. The instance is then dropped, without freeing its buffers,
// and the next call makes a new one.
export function createEngine(wasmBytes) {
  const module = new WebAssembly.Module(wasmBytes);
  const encoder = new TextEncoder();
  let instance = null;

  function start() {
    const { exports } = new WebAssembly.Instance(module, {});
    exports.__wasm_call_ctors();
    return exports;
  }

  function run(exports, text, words) {
    const buffers = [];
    // Every buffer comes from the module's own allocator, never `memory.grow`.
    function alloc(size) {
      const at = exports.blood_alloc(size, 16) >>> 0;
      if (at === 0) throw new Error('out of memory');
      buffers.push([at, size]);
      return at;
    }
    // A view is made after each allocation or call, which may grow the memory.
    function write(bytes) {
      const at = alloc(bytes.length || 1);
      new Uint8Array(exports.memory.buffer).set(bytes, at);
      return at;
    }

    const textAt = write(text);
    const wordsAt = write(words);
    // Spans do not overlap, so there is at most one per byte of the text.
    const outLen = 3 * (text.length || 1);
    const outAt = alloc(4 * outLen);
    const count = exports.find(textAt, text.length, wordsAt, words.length, outAt, outLen) >>> 0;
    if (count === FAILED) throw new Error('the module reported a failure');
    const out = new Uint32Array(exports.memory.buffer, outAt, 3 * count);
    const spans = Array.from({ length: count }, (_, i) => (
      { start: out[3 * i], end: out[3 * i + 1], kind: out[3 * i + 2] }
    ));
    for (const [at, size] of buffers) exports.blood_free(at, size);
    return spans;
  }

  function find(text, words) {
    const textBytes = encoder.encode(text.normalize('NFC'));
    const wordBytes = encoder.encode(words.normalize('NFC'));
    try {
      instance ??= start();
      return run(instance, textBytes, wordBytes);
    } catch (cause) {
      instance = null;
      throw new Error('detection failed', { cause });
    }
  }

  return { find };
}
