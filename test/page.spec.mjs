import { expect, test } from '@playwright/test';

const PAGES = ['/', '/es/', '/pl/'];
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

// Opens a page and collects console errors.
async function open(page, path = '/') {
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  const response = await page.goto(path, { waitUntil: 'networkidle' });
  return { errors, response };
}

const input = (page) => page.locator('#input');
const output = (page) => page.locator('#output');
const words = (page) => page.locator('#words');

for (const path of PAGES) {
  test(`${path} masks, restores and copies while offline, with no request`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { errors, response } = await open(page, path);
    expect(response.headers()['content-security-policy']).toBe(CSP);
    const requests = [];
    context.on('request', (request) => requests.push(request.url()));
    await context.setOffline(true);

    await input(page).pressSequentially('mail a@b.es');
    await expect(output(page)).toHaveText('mail [EMAIL 1]', { useInnerText: true });
    await expect(page.locator('#summary')).toContainText('1 ');
    await page.getByRole('button', { name: '[EMAIL 1]' }).click();
    await expect(output(page)).toHaveText('mail a@b.es');
    await page.locator('#copy').click();
    await expect(page.locator('#copy-status')).not.toBeEmpty();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('mail a@b.es');

    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('the copy is the masked text, and the keyboard toggles a placeholder', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await input(page).fill('Acme: a@b.es\n<img src=x>');
  await words(page).fill('Acme');
  await expect(output(page)).toHaveText('[HIDDEN 1]: [EMAIL 1]\n<img src=x>', { useInnerText: true });
  await expect(page.locator('#summary')).toHaveText('Masked: 1 email, 1 listed word.');
  await page.locator('#copy').click();
  await expect(page.locator('#copy-status')).toHaveText('Copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('[HIDDEN 1]: [EMAIL 1]\n<img src=x>');

  const email = page.locator('.item').nth(1);
  await email.focus();
  await page.keyboard.press('Enter');
  await expect(email).toHaveText('a@b.es');
  await expect(email).toBeFocused();
  await page.keyboard.press('Space');
  await expect(email).toHaveText('[EMAIL 1]');
});

test('a change drops the old result and the restored items', async ({ page }) => {
  await open(page);
  await input(page).fill('a@b.es');
  await page.locator('.item').click();
  await expect(output(page)).toHaveText('a@b.es');
  await input(page).fill('c@d.es');
  await expect(output(page)).toHaveText('[EMAIL 1]');
  await input(page).fill('');
  await expect(output(page)).toHaveText('');
  await expect(page.locator('#summary')).toHaveText('');
  await expect(page.locator('#copy')).toBeDisabled();
});

test('a long text has no stale result while it waits', async ({ page }) => {
  await open(page);
  await input(page).fill('a@b.es');
  const seen = await page.evaluate(() => {
    const box = document.getElementById('input');
    box.value = `${'x '.repeat(60000)}c@d.es`;
    box.dispatchEvent(new Event('input'));
    return { text: document.getElementById('output').textContent, off: document.getElementById('copy').disabled };
  });
  expect(seen).toEqual({ text: '', off: true });
  await expect(page.locator('.item')).toHaveText('[EMAIL 1]');
});

test('over 1,048,576 bytes is refused with no result', async ({ page }) => {
  await open(page);
  await input(page).fill('a@b.es');
  for (const long of ['a'.repeat(1048577), `${'ż'.repeat(524288)}a`]) {
    await input(page).fill(long);
    await expect(page.locator('#error')).toContainText('too long');
    await expect(output(page)).toHaveText('');
    await expect(page.locator('#copy')).toBeDisabled();
  }
  await input(page).fill('a'.repeat(1048576));
  await expect(page.locator('#summary')).toContainText('Nothing was masked');
  await expect(page.locator('#error')).toHaveText('');
});

for (const [name, breakIt] of [
  ['detection', () => { WebAssembly.Instance = function () { throw new Error('broken'); }; }],
  ['masking', () => { window.TextDecoder = function () { throw new Error('broken'); }; }],
]) {
  test(`when ${name} fails there is an error and no text`, async ({ page }) => {
    await page.addInitScript(breakIt);
    await open(page);
    await input(page).fill('mail a@b.es');
    await expect(page.locator('#error')).toContainText('was not checked');
    await expect(output(page)).toHaveText('');
    await expect(page.locator('#summary')).toHaveText('');
    await expect(page.locator('#copy')).toBeDisabled();
  });
}

test('nothing is stored and a reload is empty', async ({ page, context }) => {
  await open(page);
  await input(page).fill('a@b.es');
  await words(page).fill('Acme');
  await page.reload();
  await expect(input(page)).toHaveValue('');
  await expect(words(page)).toHaveValue('');
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(async () => (
    localStorage.length + sessionStorage.length + (await indexedDB.databases()).length
  ))).toBe(0);
});

test('a narrow screen does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of PAGES) {
    await open(page, path);
    await input(page).fill(`key a@b.es ${'x'.repeat(200)}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});

test('listed words can be separated by commas or semicolons', async ({ page }) => {
  await open(page);
  await words(page).fill('Acme, Marta; Bo');
  await input(page).fill('Acme, Marta and Bo');
  await expect(output(page)).toHaveText('[HIDDEN 1], [HIDDEN 2] and [HIDDEN 3]');
});

test('a whole entry with a comma still matches', async ({ page }) => {
  await open(page);
  await words(page).fill('Acme, Inc.');
  await input(page).fill('From Acme, Inc. today');
  await expect(output(page)).toHaveText('From [HIDDEN 1] today');
});

test('a decomposed accent is shown composed', async ({ page }) => {
  await open(page);
  await input(page).fill('jose\u0301 a@b.es');
  await expect(output(page)).toHaveText('jos\u00e9 [EMAIL 1]');
});

test('a double click does not leave an item revealed', async ({ page }) => {
  await open(page);
  await words(page).fill('Al');
  for (const [text, label] of [['a@b.es', '[EMAIL 1]'], ['Al', '[HIDDEN 1]']]) {
    await input(page).fill(text);
    const item = page.locator('.item');
    // Near the right edge, where a shorter original no longer is.
    const { width } = await item.boundingBox();
    await item.dblclick({ position: { x: width - 3, y: 5 } });
    await expect(item).toHaveText(label);
    await item.click();
    await expect(item).toHaveText(text);
    await page.waitForTimeout(600);
    await item.dblclick();
    await expect(item).toHaveText(label);
  }
});

test('the wheel scrolls with momentum, not in one jump', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 610 });
  await open(page);
  await expect(page.locator('html')).toHaveClass(/lenis/);
  await page.mouse.move(40, 300);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(100);
  const early = await page.evaluate(() => scrollY);
  expect(early).toBeGreaterThan(0);
  expect(early).toBeLessThan(380);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(400);
});
