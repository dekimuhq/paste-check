import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mask } from '../web/mask.mjs';

const bytes = (text) => Buffer.byteLength(text);

// The span of the `nth` occurrence of `value`, in byte offsets.
function span(text, value, kind, nth = 0) {
  let at = text.indexOf(value);
  for (let i = 0; i < nth; i++) at = text.indexOf(value, at + 1);
  assert.notEqual(at, -1, value);
  const start = bytes(text.slice(0, at));
  return { start, end: start + bytes(value), kind };
}

const masked = (text, spans, restored = new Set()) => (
  mask(text, spans, restored).parts.map((part) => part.text).join('')
);

const text = 'a@b.es, c@d.es, a@b.es';
const spans = [span(text, 'a@b.es', 1), span(text, 'c@d.es', 1), span(text, 'a@b.es', 1, 1)];

test('the same value keeps its number and another value gets the next', () => {
  const result = mask(text, spans, new Set());
  assert.deepEqual(result.parts, [
    { text: '[EMAIL 1]', span: 0, kind: 1 },
    { text: ', ', span: null, kind: null },
    { text: '[EMAIL 2]', span: 1, kind: 1 },
    { text: ', ', span: null, kind: null },
    { text: '[EMAIL 1]', span: 2, kind: 1 },
  ]);
  assert.deepEqual(result.counts, { 1: 3 });
});

test('each kind has its label and its own numbers', () => {
  const values = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const line = values.join(' ');
  assert.equal(
    masked(line, values.map((value, i) => span(line, value, i + 1))),
    '[EMAIL 1] [IBAN 1] [CARD 1] [PHONE 1] [VAT 1] [ID 1] [KEY 1] [HIDDEN 1]',
  );
});

test('a span after wide letters cuts at the right character', () => {
  const line = 'żółć Łódź😀 koniec';
  assert.equal(masked(line, [span(line, 'Łódź', 8)]), 'żółć [HIDDEN 1]😀 koniec');
});

test('a byte order mark between spans stays in the copy', () => {
  const line = 'x\uFEFF y';
  assert.equal(masked(line, [span(line, 'x', 8)]), '[HIDDEN 1]\uFEFF y');
});

test('a restored span shows the original, is not counted and moves no numbers', () => {
  const result = mask(text, spans, new Set([0]));
  assert.equal(result.parts.map((part) => part.text).join(''), 'a@b.es, [EMAIL 2], [EMAIL 1]');
  assert.deepEqual(result.parts[0], { text: 'a@b.es', span: 0, kind: 1 });
  assert.deepEqual(result.counts, { 1: 2 });
  assert.deepEqual(mask(text, spans, new Set([0, 1, 2])).counts, {});
});

test('no spans returns the text unchanged', () => {
  assert.deepEqual(mask('żółć\r\n ', [], new Set()), {
    parts: [{ text: 'żółć\r\n ', span: null, kind: null }],
    counts: {},
  });
  assert.equal(masked('', []), '');
});

test('a span that cannot be right is an error, not a half-masked copy', () => {
  for (const wrong of [
    [{ start: 0, end: 99, kind: 1 }],
    [{ start: 2, end: 2, kind: 1 }],
    [{ start: 0, end: 3, kind: 1 }, { start: 2, end: 4, kind: 1 }],
    [{ start: 0, end: 2, kind: 9 }],
    [{ start: 0, end: 1, kind: 1 }], // inside "ż"
  ]) {
    assert.throws(() => mask('żabcd', wrong, new Set()), JSON.stringify(wrong));
  }
});
