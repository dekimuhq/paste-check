# Check before you paste

Helps you remove personal details and secrets before you paste text into an AI chat or a
support ticket. It runs in your browser. For businesses and freelancers.

**Experimental.** It can miss things. Read the result before you send it. Using it does not
by itself make anything compliant with data protection law.

## What it looks for

- Email addresses
- IBANs and payment card numbers (check digits verified)
- Phone numbers
- EU VAT numbers (format only)
- Spanish DNI/NIE and Polish PESEL (check digits verified)
- API keys with well-known prefixes, and private key blocks
- The words you list yourself

## What it misses

- Names and street addresses, unless you list them
- Other forms of a listed word, such as a Polish case ending or a nickname
- Phone numbers written without spaces, dots or a `+` or `00` prefix
- Values glued to letters, such as `1332EUR`
- National ID numbers of other countries
- Keys without a known prefix, and passwords
- Files, images and PDFs

It also masks some things that are not personal, such as long columns of numbers. Select a
masked item to show the original again.

## Check that nothing is sent

- The page's Content-Security-Policy includes `default-src 'none'`, `connect-src 'none'` and
  `form-action 'none'`.
- Load the page, disconnect from the network and use it.
- Watch your browser's network tab while you paste.

Browser extensions, clipboard managers and clipboard sync are outside the page's control.
The host keeps ordinary request logs for the page itself.

## How it is built

The detector is written in [Blood](https://github.com/anomalyco/blood) and compiled to a
WebAssembly module with no imports. Plain JavaScript does the masking and draws the page.
Blood is a third-party language by Anomaly; no affiliation. It is early pre-alpha, so the
version is pinned. This project uses no cryptography.

## Build and test

Needs Blood 0.0.30, Clang and `wasm-ld` 19, and Node.

```sh
export BLOOD_WASM_LD=/usr/bin/wasm-ld-19
blood test
npm ci
node build.mjs
node --test 'test/*.test.mjs'
npx playwright install chromium
npx playwright test
```

Apache-2.0.
