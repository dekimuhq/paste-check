# Check before you paste

Helps you remove personal details and secrets before you paste text into an AI chat or a
support ticket. It runs in your browser. For businesses and freelancers.

**Experimental.** It can miss things. Read the result before you send it. Using it does not
by itself make anything compliant with data protection law.

## What it looks for

- Email addresses, also with the `@` written as `%40` or `\u0040`
- IBANs and payment card numbers, Polish account numbers without `PL` and Spanish 20-digit
  account numbers (check digits verified)
- Phone numbers, including 9 to 15 digits in one piece after a label such as `tel`, `phone`,
  `móvil` or `kom.`
- EU VAT numbers with the country prefix (format only)
- Spanish DNI/NIE and CIF, Polish PESEL and NIP (check digits verified; right after `CIF` or
  `NIF` the shape of a CIF is enough)
- API keys, tokens and webhook addresses with well-known prefixes, JSON web tokens and
  private key blocks
- The words you list yourself

## What it misses

- Names and street addresses, unless you list them
- Other forms of a listed word, such as a Polish case ending or a nickname
- A listed word typed without its accents, or hyphenated across two lines
- Phone numbers in one piece with no label, without spaces, dots, `+` or `00`; a labelled number
  must come right after the label
- Values whose spaces are written as `&nbsp;` or `%20` in source text
- VAT numbers without the country prefix, except Spanish CIF and Polish NIP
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

Apache-2.0. The Montserrat and JetBrains Mono fonts in `web/fonts/` are under the SIL Open Font License; see `web/fonts/OFL.txt`. Lenis in `web/vendor/` is under the MIT License; see `web/vendor/lenis.LICENSE.txt`.
