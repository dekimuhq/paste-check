// Builds dist/. The linker for WebAssembly comes from BLOOD_WASM_LD.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
execFileSync(
  'blood',
  ['build', '.', '--release', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', 'dist/find.wasm'],
  { cwd: root, stdio: 'inherit' },
);
