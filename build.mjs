// Builds dist/, which is served, from build/find.wasm. The linker for WebAssembly comes from BLOOD_WASM_LD.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STRINGS } from './web/strings.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const write = (path, data) => writeFileSync(new URL(path, import.meta.url), data);

rmSync(new URL('dist/', import.meta.url), { recursive: true, force: true });
mkdirSync(new URL('build/', import.meta.url), { recursive: true });
for (const { path } of Object.values(STRINGS)) {
  mkdirSync(new URL(`dist/${path}`, import.meta.url), { recursive: true });
}
execFileSync(
  'blood',
  ['build', '.', '--release', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', 'build/find.wasm'],
  { cwd: root, stdio: 'inherit' },
);

// One script, because loading a second file would need a connection. The
// modules share its scope: their imports are dropped and nothing is exported.
const inline = (path) => read(path).replace(/^import .*\n/gm, '').replace(/^export /gm, '');
// Hex, not base64: random base64 looks like access keys to secret scanners.
const wasm = readFileSync(new URL('build/find.wasm', import.meta.url)).toString('hex');
write('dist/app.js', [
  `const WASM_HEX = '${wasm}';\n`,
  read('web/vendor/lenis.min.js'),
  ...['web/engine.mjs', 'web/mask.mjs', 'web/strings.mjs', 'web/app.mjs'].map(inline),
].join('\n'));
write('dist/style.css', read('web/style.css'));
write('dist/icon.svg', read('web/icon.svg'));
write('dist/lenis.LICENSE.txt', read('web/vendor/lenis.LICENSE.txt'));
cpSync(new URL('web/fonts/', import.meta.url), new URL('dist/fonts/', import.meta.url), { recursive: true });

const escape = (value) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = read('web/page.html');
for (const [lang, strings] of Object.entries(STRINGS)) {
  const html = {
    howSteps: strings.howSteps.map((step) => `<li>${escape(step)}</li>`).join(''),
    facts: strings.facts.map((fact) => `<li>${escape(fact)}</li>`).join(''),
    languageLinks: Object.entries(STRINGS).map(([other, { path }]) => (
      `<a href="/${path}" hreflang="${other}" lang="${other}"${other === lang ? ' aria-current="page"' : ''}>${other.toUpperCase()}</a>`
    )).join(''),
  };
  write(`dist/${strings.path}index.html`, page.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key === 'lang') return lang;
    if (key === 'code') return lang.toUpperCase();
    if (key in html) return html[key];
    if (typeof strings[key] !== 'string') throw new Error(`no text for ${key} in ${lang}`);
    // The name is in Blood's red. Only in these, which are never an attribute.
    if (/^(eyebrow|blood)/.test(key)) return escape(strings[key]).replace(/\bBlood\b/g, '<span class="blood">Blood</span>');
    return escape(strings[key]);
  }));
}
