// The page. build.mjs puts engine.mjs, mask.mjs, strings.mjs and the module in
// front of this file to make one script. Nothing typed here is stored or sent.
import { createEngine } from './engine.mjs';
import { mask } from './mask.mjs';
import { STRINGS } from './strings.mjs';
import { WASM_HEX } from './wasm.mjs';

const LIMIT = 1048576; // bytes of UTF-8
const SLOW = 100000; // longer texts are checked after typing pauses

const lang = document.documentElement.lang;
const copy = STRINGS[lang];
const plural = new Intl.PluralRules(lang);
const $ = (id) => document.getElementById(id);
const input = $('input');
const words = $('words');
const output = $('output');
const copyButton = $('copy');

let engine = null;
let timer = 0;
// The text that `spans` are offsets of, or null when there is no result.
let text = null;
let spans = [];
let restored = new Set();

function clear() {
  clearTimeout(timer);
  text = null;
  spans = [];
  restored = new Set();
  output.replaceChildren();
  copyButton.disabled = true;
  for (const id of ['summary', 'error', 'copy-status']) $(id).textContent = '';
}

function fail(message) {
  clear();
  $('error').textContent = message;
}

function tooLong(value) {
  return value.length > LIMIT || new TextEncoder().encode(value).length > LIMIT;
}

function summarize(counts) {
  const found = copy.kinds.flatMap((forms, i) => {
    const count = counts[i + 1];
    return count ? [`${count} ${forms[plural.select(count)] ?? forms.other ?? forms.many}`] : [];
  });
  $('summary').textContent = found.length ? `${copy.masked} ${found.join(', ')}.` : copy.nothing;
}

function decorate(element, part) {
  const shown = restored.has(part.span);
  element.textContent = part.text;
  element.title = shown ? copy.maskAgain : copy.showOriginal;
  element.classList.toggle('restored', shown);
}

function render() {
  const { parts, counts } = mask(text, spans, restored);
  const fragment = document.createDocumentFragment();
  for (const part of parts) {
    if (part.span === null) {
      fragment.append(part.text);
      continue;
    }
    // A span, not a button: its text wraps and can be selected with the rest.
    const item = document.createElement('span');
    item.className = 'item';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.dataset.span = part.span;
    decorate(item, part);
    fragment.append(item);
  }
  output.replaceChildren(fragment);
  summarize(counts);
  copyButton.disabled = false;
}

// Changes one item in place, so that it keeps the focus.
function toggle(item) {
  const span = Number(item.dataset.span);
  if (!restored.delete(span)) restored.add(span);
  try {
    const { parts, counts } = mask(text, spans, restored);
    decorate(item, parts.find((part) => part.span === span));
    summarize(counts);
    $('copy-status').textContent = '';
  } catch {
    fail(copy.failed);
  }
}

function check() {
  try {
    engine ??= createEngine(Uint8Array.from(WASM_HEX.match(/../g), (byte) => parseInt(byte, 16)));
    const normalized = input.value.normalize('NFC');
    // Each line as written, so that "Acme, Inc." matches, and also its parts.
    const list = `${words.value}\n${words.value.replace(/[,;]/g, '\n')}`;
    spans = engine.find(normalized, list);
    text = normalized;
    render();
  } catch {
    // Never show the text unmasked, and never log it.
    fail(copy.failed);
  }
}

function changed() {
  clear();
  if (input.value === '') return;
  if (tooLong(input.value)) fail(copy.tooLong);
  else if (input.value.length + words.value.length <= SLOW) check();
  else timer = setTimeout(check, 250);
}

// Dark unless toggled. The choice is not kept, because this page stores nothing.
// The new theme grows as a circle from the button, as on the other Dekimu sites.
$('theme').addEventListener('click', ({ currentTarget }) => {
  const root = document.documentElement;
  const change = () => root.toggleAttribute('data-light');
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return;
  }
  const box = currentTarget.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('wipe');
  const transition = document.startViewTransition(change);
  const done = () => root.classList.remove('wipe');
  transition.finished.then(done, done);
  transition.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', pseudoElement: '::view-transition-new(root)' },
  )).catch(() => {});
});

// A section below the first screen rises as it scrolls into view.
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('in');
    observer.unobserve(entry.target);
  }
});
for (const element of document.querySelectorAll('.reveal')) observer.observe(element);

// Momentum scroll with the settings of @dekimuhq/shell/smooth-scroll. The
// text boxes keep their own scrolling.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const lenis = new globalThis.Lenis({
    duration: 1.05,
    easing: (t) => 1 - (1 - t) ** 3,
    smoothWheel: true,
    touchMultiplier: 1.6,
    autoRaf: true,
    prevent: (node) => node !== document.documentElement && node !== document.body
      && node.scrollHeight > node.clientHeight && /auto|scroll|overlay/.test(getComputedStyle(node).overflowY),
  });
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      lenis.scrollTo(link.hash, { offset: -76 });
    });
  }
}

input.addEventListener('input', changed);
words.addEventListener('input', changed);

// The item that the latest single click changed.
let clicked = null;

// A double click would select the label, and the next click would end that
// selection instead of showing the item.
output.addEventListener('mousedown', (event) => {
  if (event.detail > 1 && (clicked || event.target.closest('.item'))) event.preventDefault();
});

output.addEventListener('click', (event) => {
  // A double or triple click must not leave its item revealed. A shorter
  // original may no longer be under the pointer, so the item is remembered.
  if (event.detail > 1) {
    if (clicked?.isConnected && restored.has(Number(clicked.dataset.span))) toggle(clicked);
    return;
  }
  clicked = null;
  const item = event.target.closest('.item');
  // Not when the click ends a selection.
  if (item && document.getSelection().isCollapsed) {
    clicked = item;
    toggle(item);
  }
});
output.addEventListener('keydown', (event) => {
  if (!event.target.matches('.item') || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  if (!event.repeat) toggle(event.target);
});

copyButton.addEventListener('click', async () => {
  const masked = output.textContent;
  let message = copy.copied;
  try {
    await navigator.clipboard.writeText(masked);
  } catch {
    message = copy.copyFailed;
  }
  // The result may have changed while the clipboard was being written.
  if (output.textContent === masked) $('copy-status').textContent = message;
});

// A browser may bring back what was typed before a reload.
input.value = '';
words.value = '';
