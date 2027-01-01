// Serves dist/ with the headers of vercel.json.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const dist = new URL('../dist/', import.meta.url);
const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };

createServer(async (request, response) => {
  let path = new URL(request.url, 'http://localhost').pathname;
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(new URL(`.${path}`, dist));
    response.writeHead(200, { ...headers, 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404, headers);
    response.end();
  }
}).listen(Number(process.env.PORT ?? 4173), '127.0.0.1');
