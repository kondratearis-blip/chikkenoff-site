// Сборка медиа для сайта: видео-сетка 5×2 для ленты комбо (10 плиток 384×540), постер к ней и фото секций в webp.
// Исходники: raw/instagram (ролики и фото из открытого Instagram Chikkenoff). Результат: assets/media.
// Запуск: node scripts/build-media.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const raw = join(root, 'raw', 'instagram');
const out = join(root, 'assets', 'media');
const tmp = join(root, 'raw', 'tmp-tiles');
const ffmpeg = process.env.FFMPEG || '/Users/arisboss/tools/ffmpeg/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

const TILE_W = 384, TILE_H = 540, FPS = 24, DURATION = 6;
const ASPECT = TILE_W / TILE_H; // 0.711

/** Размер картинки через ffprobe, чтобы не зависеть от записанных вручную чисел */
function probe(file) {
  const ffprobe = ffmpeg.replace(/ffmpeg(.exe)?$/, "ffprobe$1");
  const result = spawnSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [w, h] = result.stdout.trim().split(",").map(Number);
  if (!w || !h) throw new Error(`ffprobe не прочитал ${file}`);
  return [w, h];
}

function run(args, label) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg не справился: ${label}`);
}

/** Кроп под пропорцию плитки из кадра w×h; anchor 0..1 задаёт, какую часть по вертикали/горизонтали оставить (0.5 = центр) */
function cropExpr(w, h, anchorX = 0.5, anchorY = 0.5, zoomOut = 1) {
  let cw = Math.min(w, Math.round(h * ASPECT));
  let ch = Math.round(cw / ASPECT);
  if (ch > h) { ch = h; cw = Math.round(ch * ASPECT); }
  cw = Math.round(cw / zoomOut); ch = Math.round(ch / zoomOut);
  const x = Math.round((w - cw) * anchorX);
  const y = Math.round((h - ch) * anchorY);
  return `crop=${cw}:${ch}:${x}:${y}`;
}

/** Плитка из ролика: отрезок, кроп, палиндром (вперёд-назад), зацикливание до DURATION */
function videoTile(index, file, start, end, { anchorX = 0.5, anchorY = 0.5, zoomOut = 1 } = {}) {
  const src = join(raw, file);
  const pal = join(tmp, `pal-${index}.mp4`);
  const dst = join(tmp, `tile-${index}.mp4`);
  const crop = cropExpr(720, 1280, anchorX, anchorY, zoomOut);
  run(['-ss', String(start), '-t', String((end - start).toFixed(3)), '-i', src,
    '-filter_complex', `[0:v]${crop},scale=${TILE_W}:${TILE_H}:flags=lanczos,fps=${FPS},setpts=PTS-STARTPTS,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0[v]`,
    '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', pal], `палиндром ${index}`);
  run(['-stream_loop', '-1', '-i', pal, '-t', String(DURATION), '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', dst], `плитка ${index}`);
  return dst;
}

/** Плитка из фото: медленный наезд (Ken Burns) */
function photoTile(index, file, _w, _h, { anchorX = 0.5, anchorY = 0.5, zoomOut = 1, zoom = 0.1 } = {}) {
  const src = join(raw, file);
  const dst = join(tmp, `tile-${index}.mp4`);
  const [w, h] = probe(src);
  const crop = cropExpr(w, h, anchorX, anchorY, zoomOut);
  const scaleW = TILE_W * 2, scaleH = TILE_H * 2; // запас для наезда
  run(['-loop', '1', '-t', String(DURATION), '-i', src,
    '-vf', `${crop},scale=${scaleW}:${scaleH}:flags=lanczos,scale=w='ceil(${scaleW}*(1+${zoom}*t/${DURATION})/2)*2':h='ceil(${scaleH}*(1+${zoom}*t/${DURATION})/2)*2':eval=frame,crop=${scaleW}:${scaleH}:(iw-${scaleW})/2:(ih-${scaleH})/2,scale=${TILE_W}:${TILE_H}:flags=lanczos,fps=${FPS},format=yuv420p`,
    '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', dst], `фото-плитка ${index}`);
  return dst;
}

// Плитки по порядку сетки (ряд за рядом). Соответствие комбо: assets/js/data.js (поле tile).
const tiles = [
  videoTile(0, 'reel-Dd3tekUKvIY.mp4', 4.05, 4.95, { anchorY: 0.55 }),              // Бургер комбо 1: бургер в руке
  photoTile(1, 'DeMT2UqCIve-3.jpg', 0, 0, { anchorY: 0.5, zoomOut: 1.05 }),        // Бургер комбо 2: бургер, фри, кола (рисунок)
  photoTile(2, 'DeMT2UqCIve-2.jpg', 0, 0, { anchorY: 0.5 }),                       // Комбо 4: крылышки и бургер (рисунок)
  photoTile(3, 'DeMT2UqCIve-1.jpg', 0, 0, { anchorY: 0.55 }),                      // Комбо для одного: фри и бургер (рисунок)
  photoTile(4, 'Dd83A-qiDWa-3.jpg', 0, 0, { anchorX: 0.23, anchorY: 0.65, zoomOut: 2.3 }), // Бургер комбо 3: поднос без заголовка
  photoTile(5, 'Dd83A-qiDWa-4.jpg', 0, 0, { anchorX: 0.3, anchorY: 0.72, zoomOut: 2.7 }), // Комбо 5: ведро и бутылки
  videoTile(6, 'reel-DeCHiy2gycV.mp4', 3.75, 5.6, { anchorY: 1, zoomOut: 1.08 }),  // Супер комбо: ведро и компот, без подписи
  videoTile(7, 'reel-DemDuwlA4EZ.mp4', 8.0, 9.85, { anchorY: 0.6 }),              // Комбо 7: ведро в руках
  videoTile(8, 'reel-DerNXufghhW.mp4', 12.5, 13.9, { anchorY: 0.5 }),             // Чикен ролл: крупный план
  videoTile(9, 'reel-Dd3tekUKvIY.mp4', 5.4, 7.5, { anchorY: 0.55 }),              // Крылышки: крылышко в руке
];

const layout = tiles.map((_, i) => `${(i % 5) * TILE_W}_${Math.floor(i / 5) * TILE_H}`).join('|');
const inputs = tiles.flatMap((t) => ['-i', t]);
const grid = join(out, 'combo-grid.mp4');
run([...inputs, '-filter_complex', `${tiles.map((_, i) => `[${i}:v]`).join('')}xstack=inputs=${tiles.length}:layout=${layout}[v]`,
  '-map', '[v]', '-t', String(DURATION), '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', grid], 'сетка');
run(['-i', grid, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', join(out, 'combo-grid.webp')], 'постер сетки');
run(['-i', grid, '-vf', 'scale=960:-1', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '70', join(out, 'combo-grid-small.webp')], 'постер маленький');

// Фото секций: webp 1200 px по длинной стороне
const photos = [
  ['DeeVXT-CIT9-1.jpg', 'interior-counter.webp'],
  ['DeeVXT-CIT9-4.jpg', 'interior-balloons.webp'],
  ['DeeVXT-CIT9-6.jpg', 'interior-seats.webp'],
  ['DeeVXT-CIT9-3.jpg', 'interior-drinks.webp'],
  ['DeeVXT-CIT9-8.jpg', 'interior-tables.webp'],
  ['DeeVXT-CIT9-5.jpg', 'interior-bar.webp'],
  ['Deg6NGGk4Xb-3.jpg', 'roll-closeup.webp'],
  ['Deg6NGGk4Xb-4.jpg', 'roll-wrapped.webp'],
  ['DeMT2UqCIve-2.jpg', 'wings-doodle.webp'],
  ['DeMT2UqCIve-3.jpg', 'burger-doodle.webp'],
  ['DeMT2UqCIve-1.jpg', 'fries-doodle.webp'],
  ['Dd83A-qiDWa-2.jpg', 'super-combo-tray.webp'],
  ['Dd83A-qiDWa-3.jpg', 'burger-combo-3.webp'],
  ['Dd83A-qiDWa-4.jpg', 'combo-5.webp'],
  ['DeZLyP6gPJO-2.jpg', 'eating-burger.webp'],
  ['DemDuwlA4EZ-2.jpg', 'bucket-girl.webp'],
];
for (const [src, dst] of photos) {
  run(['-i', join(raw, src), '-vf', "scale='if(gt(iw,ih),1200,-2)':'if(gt(iw,ih),-2,1200)':flags=lanczos", '-c:v', 'libwebp', '-quality', '80', join(out, dst)], dst);
}

const size = (file) => (statSync(file).size / 1024).toFixed(0) + ' КБ';
console.log('combo-grid.mp4', size(grid));
console.log('combo-grid.webp', size(join(out, 'combo-grid.webp')));
for (const [, dst] of photos) console.log(dst, size(join(out, dst)));
