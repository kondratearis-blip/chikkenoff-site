// Сборка папки publish/ для Netlify: только файлы сайта, без исходников Instagram, спек, стендов и скриптов.
// Запуск: node scripts/build-publish.mjs [--out publish-2] [--clean]
// Медиа копируются только те, на которые есть ссылки в страницах, стилях и скриптах.
// Добавляет _headers: защита от встраивания в чужие сайты, CSP (скрипты только свои), кеш для медиа.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outName = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'publish';
const out = join(root, outName);

// Старую сборку молча не стираем: пересборка поверх только с флагом --clean
if (existsSync(out)) {
  if (!process.argv.includes('--clean')) {
    console.error(`Папка ${outName}/ уже есть. Собрать в новую: --out publish-2, или поверх: --clean`);
    process.exit(1);
  }
  rmSync(out, { recursive: true, force: true });
}
mkdirSync(out, { recursive: true });

let files = 0; let bytes = 0;
const copy = (rel) => {
  const target = join(out, rel);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(root, rel), target);
  files++; bytes += statSync(join(root, rel)).size;
};
const walk = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const rel = `${dir}/${name}`;
  return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
});

// Стили, скрипты и шрифты целиком (стенд узоров patterns.css больше не подключён, его не берём)
for (const rel of [...walk('assets/css'), ...walk('assets/js'), ...walk('assets/fonts')]) {
  if (rel.endsWith('patterns.css')) continue;
  copy(rel);
}

// Медиа: только упомянутые в коде сайта
const sources = ['index.html', '404.html', ...walk('assets/css'), ...walk('assets/js')].map((rel) => readFileSync(join(root, rel), 'utf8')).join('\n');
const usedMedia = walk('assets/media').filter((rel) => sources.includes(rel.replace(/^assets\//, '')) || sources.includes(rel));
for (const rel of usedMedia) copy(rel);
const skipped = walk('assets/media').filter((rel) => !usedMedia.includes(rel));

// Страницы и хеши встроенных скриптов для CSP
const inlineHashes = new Set();
for (const page of ['index.html', '404.html']) {
  const html = readFileSync(join(root, page), 'utf8');
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    inlineHashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  }
  copy(page);
}
copy('favicon.svg');

const csp = [
  "default-src 'self'",
  `script-src 'self' ${[...inlineHashes].join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

writeFileSync(join(out, '_headers'), `/*
  Content-Security-Policy: ${csp}
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=86400
`);
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
files += 2;

console.log(`${outName}/: ${files} файлов, ${(bytes / 1048576).toFixed(1)} МБ`);
console.log(`медиа в сборке: ${usedMedia.map((rel) => rel.split('/').pop()).join(', ')}`);
if (skipped.length) console.log(`не вошли (не используются): ${skipped.map((rel) => rel.split('/').pop()).join(', ')}`);
