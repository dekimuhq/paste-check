// Numbers, masks and restores the spans that the detector returns.

// By kind, starting at 1.
const LABELS = ['EMAIL', 'IBAN', 'CARD', 'PHONE', 'VAT', 'ID', 'KEY', 'HIDDEN'];

const encoder = new TextEncoder();

// `spans` are `{start, end, kind}` in UTF-8 bytes of `text`, sorted and not
// overlapping. For the spans of `engine.find`, `text` must be the
// `normalize('NFC')` form of what was given to it. `restored` holds the indexes
// of the spans to show as written.
//
// Gives `parts`, which joined are the masked copy, and `counts`: how many spans
// of each kind are masked. A value keeps its number within its kind, and
// restoring one changes no numbers.
export function mask(text, spans, restored) {
  const plain = (piece) => ({ text: piece, span: null, kind: null });
  if (spans.length === 0) return { parts: text === '' ? [] : [plain(text)], counts: {} };

  const bytes = encoder.encode(text);
  // `fatal` refuses a cut inside a character; `ignoreBOM` keeps U+FEFF.
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const slice = (start, end) => decoder.decode(bytes.subarray(start, end));

  const numbers = new Map(); // kind -> value -> number
  const parts = [];
  const counts = {};
  let done = 0;
  spans.forEach(({ start, end, kind }, span) => {
    const label = LABELS[kind - 1];
    // A wrong span must not leave a value half shown.
    if (!label || !(start >= done && end > start && end <= bytes.length)) {
      throw new RangeError(`bad span ${span}`);
    }
    if (start > done) parts.push(plain(slice(done, start)));
    const value = slice(start, end);
    if (!numbers.has(kind)) numbers.set(kind, new Map());
    const values = numbers.get(kind);
    if (!values.has(value)) values.set(value, values.size + 1);
    if (restored.has(span)) {
      parts.push({ text: value, span, kind });
    } else {
      parts.push({ text: `[${label} ${values.get(value)}]`, span, kind });
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    done = end;
  });
  if (done < bytes.length) parts.push(plain(slice(done, bytes.length)));
  return { parts, counts };
}
