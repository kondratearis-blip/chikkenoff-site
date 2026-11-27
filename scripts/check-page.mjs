// Проверка страницы в headless Chrome через CDP: ошибки консоли и сети, горизонтальная прокрутка, скриншот всей страницы.
// Запуск: node scripts/check-page.mjs <url> <out.jpg> [ширина]x[высота] [--reduce] [--eval "js-выражение"] [--init файл.js] [--wait 2500]
// Пример: node scripts/check-page.mjs http://localhost:5180/ shots/home-375.jpg 375x812
// Нужен запущенный сервер: node scripts/serve.mjs. Несколько проверок можно запускать параллельно.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const args = process.argv.slice(2);
const [url, out, size = '1440x900'] = args;
if (!url || !out) {
  console.error('Использование: node scripts/check-page.mjs <url> <out.jpg> [WxH] [--reduce] [--eval "js"] [--wait ms]');
  process.exit(2);
}
const flag = (name) => args.includes(name);
const option = (name, fallback) => { const index = args.indexOf(name); return index > -1 ? args[index + 1] : fallback; };
const [W, H] = size.split('x').map(Number);
const wait = Number(option('--wait', 2500));
const evalExpression = option('--eval', null);
// --init file.js — скрипт, который выполнится до загрузки страницы (например, положить корзину в localStorage)
const initFile = option('--init', null);

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = join(tmpdir(), `chikkenoff-check-${process.pid}-${Date.now()}`);
const port = 9300 + Math.floor(Math.random() * 600);
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
  // WebGL в headless: программный рендер SwiftShader (без этих флагов новые Chrome отключают WebGL без GPU)
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket, nextId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});

async function connect() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((item) => item.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* Chrome ещё стартует */ }
    await sleep(200);
  }
  throw new Error('Chrome не запустился');
}

const logs = [], failed = [];
try {
  socket = new WebSocket(await connect());
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      logs.push(`${message.params.type}: ${message.params.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
    }
    if (message.method === 'Runtime.exceptionThrown') logs.push(`EXCEPTION: ${message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text}`);
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') logs.push(`log: ${message.params.entry.text} ${message.params.entry.url || ''}`);
    if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) failed.push(`${message.params.response.status} ${message.params.response.url}`);
    if (message.method === 'Network.loadingFailed' && !message.params.canceled) failed.push(`FAILED ${message.params.errorText} ${message.params.requestId}`);
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  await send('Network.enable');
  if (flag('--reduce')) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  if (initFile) await send('Page.addScriptToEvaluateOnNewDocument', { source: (await import('node:fs')).readFileSync(initFile, 'utf8') });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 });
  if (W < 768) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url });
  await sleep(wait);

  // Прокручиваем страницу, чтобы сработали появления при прокрутке и ленивые картинки
  await send('Runtime.evaluate', { awaitPromise: true, expression: `(async () => {
    const step = innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 160)); }
    await new Promise(r => setTimeout(r, 900)); scrollTo({ top: 0, behavior: 'instant' }); await new Promise(r => setTimeout(r, 400));
  })()` });

  let evalResult = null;
  if (evalExpression) {
    evalResult = (await send('Runtime.evaluate', { expression: evalExpression, awaitPromise: true, returnByValue: true })).result.value;
    await sleep(600);
  }

  const overflow = (await send('Runtime.evaluate', { returnByValue: true, expression: `(() => {
    const vw = document.documentElement.clientWidth, items = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.right <= vw + 1) continue;
      if (getComputedStyle(el).position === 'fixed') continue;
      let p = el.parentElement, clipped = false;
      while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') { clipped = true; break; } p = p.parentElement; }
      if (!clipped) items.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' →' + Math.round(r.right - vw) + 'px');
    }
    return { scrollWidth: document.documentElement.scrollWidth, clientWidth: vw, offenders: items.slice(0, 12), title: document.title, lang: document.documentElement.lang };
  })()` })).result.value;

  const metrics = await send('Page.getLayoutMetrics');
  const fullHeight = Math.min(Math.ceil(metrics.cssContentSize?.height || metrics.contentSize.height), 16000);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: fullHeight, scale: 1 } });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));

  // --frames 0,1.2,2.5 — снимки ОКНА в этих точках прокрутки (в высотах экрана): для закреплённых блоков,
  // липкого холста и анимаций на прокрутке полностраничный снимок не показателен. Файлы: <out>-f0.jpg, -f1.jpg…
  const frames = option('--frames', null);
  if (frames) {
    const list = frames.split(',').map(Number).filter((value) => Number.isFinite(value));
    for (const [index, value] of list.entries()) {
      await send('Runtime.evaluate', { expression: `scrollTo({ top: innerHeight * ${value}, behavior: 'instant' })` });
      await sleep(Number(option('--frame-wait', 2200)));
      const frame = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
      writeFileSync(out.replace(/\.jpg$/i, `-f${index}.jpg`), Buffer.from(frame.data, 'base64'));
    }
  }
  console.log(JSON.stringify({ url, size, fullHeight, overflow, consoleErrors: logs, failedRequests: failed, eval: evalResult }, null, 1));
} catch (error) {
  console.error('Ошибка проверки:', error.message);
  process.exitCode = 1;
} finally {
  try { socket?.close(); } catch { /* уже закрыт */ }
  proc.kill();
  setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome держит файлы — уберёт ОС */ } }, 800);
}
