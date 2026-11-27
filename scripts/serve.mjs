// Локальный сервер сайта Chikkenoff. Только встроенные модули Node.
// Запуск: node scripts/serve.mjs  (порт: переменная PORT, по умолчанию 5190)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT) || 5190;

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/** Отдаёт файл с поддержкой Range (нужно для видео на iPhone) */
async function sendFile(file, request, response) {
  const info = await stat(file);
  const type = mimeTypes[extname(file).toLowerCase()] || 'application/octet-stream';
  const range = request.headers.range;
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    const start = match && match[1] ? Number(match[1]) : 0;
    const end = match && match[2] ? Number(match[2]) : info.size - 1;
    const data = await readFile(file);
    response.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1 });
    response.end(data.subarray(start, end + 1));
    return;
  }
  const data = await readFile(file);
  response.writeHead(200, { ...headers, 'Content-Length': data.length });
  response.end(data);
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://localhost:${port}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = normalize(join(root, pathname));
    if (!file.startsWith(root + sep) || file.includes(`${sep}raw${sep}`) || file.includes(`${sep}.specify${sep}`)) {
      response.writeHead(403); response.end('Нет доступа'); return;
    }
    try {
      const info = await stat(file);
      if (info.isDirectory()) { response.writeHead(301, { Location: pathname + '/' }); response.end(); return; }
    } catch {
      const notFound = join(root, '404.html');
      try {
        const page = await readFile(notFound);
        response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(page);
      } catch { response.writeHead(404); response.end('Не найдено'); }
      return;
    }
    await sendFile(file, request, response);
  } catch (error) {
    response.writeHead(500); response.end(String(error));
  }
}).listen(port, () => console.log(`Chikkenoff: http://localhost:${port}/`));
