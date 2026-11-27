// Мини-игра «Сбей курочку» для сайта Chikkenoff. Canvas 2D, вся графика рисуется кодом: ни картинок, ни библиотек.
// По жёлтому полю бегут курочки, игрок бросает крылышко из ведра в точку касания; попадание считается в момент приземления.
// Подключение: const game = mountGame(root, { reducedMotion, onFinish }); game.start() / pause() / resume() / destroy().

const ROUND_S = 30;
const THROW_S = 0.35;
const MAX_WINGS = 3;
const MAX_CHICKENS = 6;
const STREAK_WINDOW_S = 2;
const MAX_MULT = 5;
const HIT_POINTS = 10;
const GOLD_FACTOR = 3;
const BEST_KEY = 'chikkenoff.game.best';
const LANES = [0.37, 0.55, 0.73];      // линия лапок каждой дорожки, доля высоты поля
const LANE_SCALE = [0.82, 0.91, 1];    // дальняя дорожка мельче
const LANE_SPEED = [1, 1.35, 1.7];
const GROUND = 0.845;                  // верх оранжевой земли, доля высоты
const RANKS = [[1200, 'Король крылышек'], [600, 'Шеф по крылышкам'], [250, 'Мастер панировки'], [80, 'Ловкий повар'], [0, 'Новичок фритюра']];
const FALLBACK = { yellow: '#FFD400', choc: '#3A1E0F', orange: '#F26A1B', cream: '#FFF4CC' };
const RED = '#E6402E';
const GOLD = '#FFA21A';
const SHADOW = 'rgba(58,30,15,0.16)';
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TAU = Math.PI * 2;
const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
const lerp = (a, b, t) => a + (b - a) * t;

function hash(n, salt) {
  let h = Math.imul(n | 0, 374761393) ^ Math.imul(salt + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function plural(n, forms) {
  const a = n % 100;
  const b = n % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  return b === 1 ? forms[0] : forms[2];
}

function readStorage(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* приватный режим: рекорд живёт до перезагрузки */ }
}

/** Цвета страницы с запасными значениями */
function readColors(element) {
  const style = getComputedStyle(element);
  const colors = {};
  for (const [name, fallback] of Object.entries(FALLBACK)) colors[name] = style.getPropertyValue('--c-' + name).trim() || fallback;
  return colors;
}

const rankFor = (score) => RANKS.find(([min]) => score >= min)[1];

function template() {
  return `
<div class="chk-game" data-state="idle">
  <div class="chk-game__stage" tabindex="-1" role="group" aria-label="Игровое поле">
    <canvas class="chk-game__canvas" role="img" aria-label="Игровое поле: по жёлтому полю бегут нарисованные курочки, из ведра Chikkenoff внизу вылетают крылышки"></canvas>
    <div class="chk-game__hud" aria-hidden="true">
      <p class="chk-game__pill"><span>Очки</span><b data-score>0</b></p>
      <p class="chk-game__pill chk-game__pill--time"><b data-time>30</b><span>сек</span></p>
      <p class="chk-game__pill chk-game__pill--mult"><b data-mult>×1</b></p>
      <p class="chk-game__pill"><span>Рекорд</span><b data-best>0</b></p>
    </div>
    <div class="chk-game__screen" data-screen="start">
      <div class="chk-game__panel">
        <h3 class="chk-game__title">Сбей курочку</h3>
        <p class="chk-game__text">Нажмите на поле: крылышко полетит из ведра. Попадайте подряд, и множитель вырастет до ×5.</p>
        <button class="chk-game__btn" type="button" data-action="start">Играть</button>
        <p class="chk-game__hint">${matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Мышь или стрелки и пробел. Esc ставит паузу.' : 'Нажимайте прямо на поле, с упреждением: курочки бегут.'}</p>
      </div>
    </div>
    <div class="chk-game__screen" data-screen="pause" hidden>
      <div class="chk-game__panel">
        <h3 class="chk-game__title">Пауза</h3>
        <p class="chk-game__text">Курочки подождут.</p>
        <button class="chk-game__btn" type="button" data-action="resume">Продолжить</button>
      </div>
    </div>
    <div class="chk-game__screen" data-screen="over" hidden>
      <div class="chk-game__panel">
        <p class="chk-game__kicker">Время вышло</p>
        <p class="chk-game__score"><b data-final>0</b><span data-final-word>очков</span></p>
        <h3 class="chk-game__title chk-game__title--rank" data-rank></h3>
        <p class="chk-game__text" data-best-line></p>
        <button class="chk-game__btn" type="button" data-action="again">Ещё раз</button>
      </div>
    </div>
  </div>
  <p class="chk-game__live" aria-live="polite" data-live></p>
</div>`;
}

/**
 * Монтирует игру в пустой контейнер.
 * @param {Element} root
 * @param {{ reducedMotion?: boolean, onFinish?: (score: number) => void }} options
 * @returns {{ start(): void, pause(): void, resume(): void, destroy(): void }}
 */
export function mountGame(root, options = {}) {
  if (!root || typeof root.querySelector !== 'function') throw new TypeError('mountGame: нужен элемент-контейнер');
  const reduceQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = typeof options.reducedMotion === 'boolean' ? options.reducedMotion : !!(reduceQuery && reduceQuery.matches);
  const onFinish = typeof options.onFinish === 'function' ? options.onFinish : null;

  root.innerHTML = template();
  const q = (selector) => root.querySelector(selector);
  const ui = {
    host: q('.chk-game'), stage: q('.chk-game__stage'), canvas: q('.chk-game__canvas'),
    score: q('[data-score]'), time: q('[data-time]'), mult: q('[data-mult]'), best: q('[data-best]'),
    final: q('[data-final]'), finalWord: q('[data-final-word]'), rank: q('[data-rank]'), bestLine: q('[data-best-line]'), live: q('[data-live]'),
    screens: { start: q('[data-screen="start"]'), pause: q('[data-screen="pause"]'), over: q('[data-screen="over"]') },
    startBtn: q('[data-action="start"]'), resumeBtn: q('[data-action="resume"]'), againBtn: q('[data-action="again"]'),
  };
  const ctx = ui.canvas.getContext('2d', { alpha: false });
  const col = readColors(root);

  // ---------- Состояние ----------
  const view = { w: 0, h: 0, dpr: 1, u: 48 };   // u: единица размера, от неё считаются курочки и крылышки
  const aim = { x: 0, y: 0, visible: false };
  const keys = new Set();
  const laneNext = [0.2, 0.9, 1.6];
  let bg = null;
  let phase = 'idle';                 // idle | playing | paused | over
  let time = 0;                       // время сцены, с; идёт только пока крутится цикл
  let timeLeft = ROUND_S;
  let score = 0;
  let streak = 0;
  let lastHitAt = -10;
  let best = Number(readStorage(BEST_KEY)) || 0;
  let chickens = [];
  let wings = [];
  let parts = [];
  let texts = [];
  let squash = 0;                     // ведро пружинит после броска
  let shownTime = -1;
  let liveAt = 0;
  let hidden = !!document.hidden;
  let inView = true;
  let visibleRatio = 1;
  let rafId = 0;
  let lastFrame = 0;
  let destroyed = false;

  const laneY = (lane) => view.h * LANES[lane];

  // ---------- Размеры ----------
  function layout() {
    const rect = ui.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === view.w && h === view.h && dpr === view.dpr) return false;
    const kx = view.w > 1 ? w / view.w : 0;
    const ky = view.h > 1 ? h / view.h : 0;
    view.w = w;
    view.h = h;
    view.dpr = dpr;
    view.u = clamp(Math.min(w / 7, h / 8.5), 44, 110);
    ui.canvas.width = Math.round(w * dpr);
    ui.canvas.height = Math.round(h * dpr);
    if (kx) {
      for (const c of chickens) c.x *= kx;
      aim.x *= kx;
      aim.y *= ky;
    } else {
      aim.x = w / 2;
      aim.y = h * 0.5;
    }
    buildBackground();
    return true;
  }

  /** Фон рисуется один раз на размер: жёлтое поле, бледный белый узор как на стене кафе, оранжевая земля */
  function buildBackground() {
    const { w, h, dpr, u } = view;
    bg = bg || document.createElement('canvas');
    bg.width = Math.round(w * dpr);
    bg.height = Math.round(h * dpr);
    const g = bg.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = col.yellow;
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    const cell = u * 1.5;
    const m = u * 0.5;
    const cols = Math.ceil(w / cell) + 1;
    const rows = Math.ceil(h / cell) + 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < cols; i++) {
        const n = r * 131 + i;
        g.save();
        g.translate((i + 0.15 + hash(n, 1) * 0.7) * cell, (r + 0.15 + hash(n, 2) * 0.7) * cell);
        g.rotate((hash(n, 3) - 0.5) * 1.1);
        g.scale(m, m);
        g.lineWidth = 2 / m;
        motif(g, hash(n, 4));
        g.restore();
      }
    }
    // дорожки: едва заметный пунктир под лапками
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 2;
    g.setLineDash([u * 0.35, u * 0.3]);
    for (let lane = 0; lane < 3; lane++) {
      g.beginPath();
      g.moveTo(0, laneY(lane) + 0.08 * u);
      g.lineTo(w, laneY(lane) + 0.08 * u);
      g.stroke();
    }
    g.setLineDash([]);
    g.fillStyle = col.orange;
    g.fillRect(0, h * GROUND, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, h * GROUND);
    g.lineTo(w, h * GROUND);
    g.stroke();
  }

  /** Один мотив узора в единичных координатах: курочка, крылышко, капля или точки */
  function motif(g, kind) {
    g.beginPath();
    if (kind < 0.42) {
      g.ellipse(0, 0, 0.5, 0.36, 0, 0, TAU);
      g.moveTo(0.72, -0.42);
      g.arc(0.5, -0.42, 0.22, 0, TAU);
      g.moveTo(0.36, -0.62);
      g.quadraticCurveTo(0.42, -0.84, 0.5, -0.64);
      g.quadraticCurveTo(0.58, -0.86, 0.64, -0.64);
      g.moveTo(0.72, -0.47);
      g.lineTo(0.92, -0.4);
      g.lineTo(0.72, -0.33);
      g.moveTo(-0.42, -0.22);
      g.lineTo(-0.8, -0.58);
      g.moveTo(-0.48, -0.06);
      g.lineTo(-0.88, -0.3);
      g.moveTo(-0.15, 0.34);
      g.lineTo(-0.2, 0.62);
      g.moveTo(0.15, 0.34);
      g.lineTo(0.2, 0.62);
    } else if (kind < 0.7) {
      g.moveTo(-0.6, 0.05);
      g.quadraticCurveTo(-0.1, -0.35, 0.35, -0.15);
      g.arc(0.45, 0.05, 0.25, -1.2, 1.4);
      g.quadraticCurveTo(-0.1, 0.35, -0.6, 0.05);
      g.moveTo(-0.58, 0.05);
      g.arc(-0.68, 0.05, 0.1, 0, TAU);
    } else if (kind < 0.88) {
      g.moveTo(0, -0.5);
      g.bezierCurveTo(0.3, -0.1, 0.35, 0.15, 0, 0.45);
      g.bezierCurveTo(-0.35, 0.15, -0.3, -0.1, 0, -0.5);
    } else {
      g.moveTo(-0.22, 0);
      g.arc(-0.3, 0, 0.08, 0, TAU);
      g.moveTo(0.18, -0.2);
      g.arc(0.1, -0.2, 0.08, 0, TAU);
      g.moveTo(0.4, 0.25);
      g.arc(0.32, 0.25, 0.08, 0, TAU);
    }
    g.stroke();
  }

  // ---------- Курочки ----------
  function spawnChicken(lane, difficulty) {
    const { u, h, w } = view;
    const s = LANE_SCALE[lane];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const gold = Math.random() < 0.08 && !chickens.some((c) => c.gold);
    // лететь можно, если между дорожкой и HUD хватает места
    const room = (laneY(lane) - 1.75 * u * s - 0.13 * h) / (u * s);
    const fly = room > 0.5 && Math.random() < (gold ? 0.5 : 0.22);
    chickens.push({
      lane, s, dir, gold, fly, state: 'run', t: 0, rot: 0, alt: 0, hitAlt: 0, dustAt: 0, sparkAt: 0, gone: false,
      x: dir > 0 ? -1.5 * u * s : w + 1.5 * u * s,
      v: 2.2 * LANE_SPEED[lane] * (0.85 + Math.random() * 0.3) * (1 + 0.3 * difficulty) * (gold ? 1.3 : 1),   // в единицах u за секунду
      run: Math.random() * TAU, bob: Math.random() * TAU,
      hopIn: 0.4 + Math.random() * 1.2, hop: -1, hopH: 0.45 + Math.random() * 0.45,
      flyH: fly ? Math.min(room, 0.9 + Math.random() * 0.5) : 0,
    });
  }

  function spawnStep() {
    const difficulty = phase === 'playing' ? 1 - timeLeft / ROUND_S : 0.25;
    for (let lane = 0; lane < 3 && chickens.length < MAX_CHICKENS; lane++) {
      if (time < laneNext[lane]) continue;
      let onLane = 0;
      for (const c of chickens) if (c.lane === lane) onLane++;
      if (onLane >= 2) {
        laneNext[lane] = time + 0.5;
        continue;
      }
      spawnChicken(lane, difficulty);
      laneNext[lane] = time + lerp(1.8, 1, difficulty) + Math.random() * 1.2;
    }
  }

  function stepChicken(c, dt) {
    const u = view.u;
    c.t += dt;
    if (c.state === 'hit') {
      // кувырок с подскоком, потом курочка убегает
      const k = Math.min(1, c.t / 0.55);
      c.rot = c.dir * k * TAU;
      c.alt = c.hitAlt + 4 * k * (1 - k) * 0.8 * u * c.s;
      if (c.t >= 0.55) {
        c.state = 'flee';
        c.t = 0;
        c.rot = 0;
        c.hop = -1;
      }
      return;
    }
    const boost = c.state === 'flee' ? 2.4 : 1;
    c.x += c.dir * c.v * u * boost * dt;
    c.run += dt * (c.fly ? 7 : 13) * boost;
    if (c.fly) {
      c.alt = (c.flyH + Math.sin(time * 3 + c.bob) * 0.12) * u * c.s;
    } else {
      if (c.hop < 0) {
        c.hopIn -= dt;
        if (c.hopIn <= 0) c.hop = 0;
      }
      if (c.hop >= 0) {
        c.hop += dt / 0.45;
        if (c.hop >= 1) {
          c.hop = -1;
          c.hopIn = 0.5 + Math.random() * 1.4;
          if (!reduced) puff(c.x, laneY(c.lane), 2, 0.45);
        }
      }
      c.alt = c.hop >= 0 ? 4 * c.hop * (1 - c.hop) * c.hopH * u * c.s : 0;
    }
    if (c.state === 'flee' && !reduced && time - c.dustAt > 0.12) {
      c.dustAt = time;
      puff(c.x - c.dir * 0.4 * u * c.s, laneY(c.lane), 1, 0.4);
    }
    if (c.gold && !reduced && time - c.sparkAt > 0.16) {
      c.sparkAt = time;
      spark(c.x + (Math.random() - 0.5) * 1.5 * u * c.s, laneY(c.lane) - c.alt - (0.2 + Math.random() * 1.4) * u * c.s);
    }
    const margin = 1.6 * u * c.s;
    if ((c.dir > 0 && c.x > view.w + margin) || (c.dir < 0 && c.x < -margin)) c.gone = true;
  }

  /** Курочка, в хитбокс которой попала точка; ближние дорожки в приоритете */
  function targetAt(x, y) {
    const u = view.u;
    for (let lane = 2; lane >= 0; lane--) {
      for (const c of chickens) {
        if (c.lane !== lane || c.state !== 'run') continue;
        const k = u * c.s;
        const feet = laneY(lane) - c.alt;
        if (Math.abs(x - c.x) <= 0.95 * k && y >= feet - 1.8 * k && y <= feet + 0.15 * k) return c;
      }
    }
    return null;
  }

  // ---------- Крылышки ----------
  function throwWing(px, py) {
    if (phase !== 'playing') return;
    let flying = 0;
    for (const wg of wings) if (wg.t < 1) flying++;
    if (flying >= MAX_WINGS) return;
    const { w, h, u } = view;
    const mouthY = h * 0.985 - 1.65 * u;
    wings.push({
      x0: w / 2, y0: mouthY, x1: clamp(px, 0.03 * w, 0.97 * w), y1: clamp(py, 0.06 * h, 0.97 * h),
      t: 0, rest: 0, hit: false, rot: Math.random() * TAU, spin: (12 + Math.random() * 5) * (Math.random() < 0.5 ? -1 : 1),
    });
    squash = 1;
    if (!reduced) puff(w / 2, mouthY, 2, 0.35);
  }

  function stepWings(dt) {
    for (let i = wings.length - 1; i >= 0; i--) {
      const wg = wings[i];
      if (wg.hit) {
        wings.splice(i, 1);
      } else if (wg.t < 1) {
        wg.t += dt / THROW_S;
        wg.rot += wg.spin * dt;
        if (wg.t >= 1) {
          wg.t = 1;
          land(wg);
        }
      } else {
        wg.rest += dt;
        if (wg.rest > 0.45) wings.splice(i, 1);
      }
    }
  }

  function land(wg) {
    const u = view.u;
    const c = targetAt(wg.x1, wg.y1);
    if (!c) {
      streak = 0;
      syncHud();
      puff(wg.x1, wg.y1, reduced ? 2 : 5, 0.6);
      return;
    }
    wg.hit = true;
    c.state = 'hit';
    c.t = 0;
    c.hitAlt = c.alt;
    streak = time - lastHitAt <= STREAK_WINDOW_S ? streak + 1 : 1;
    lastHitAt = time;
    const mult = Math.min(MAX_MULT, streak);
    const gain = HIT_POINTS * (c.gold ? GOLD_FACTOR : 1) * mult;
    score += gain;
    const k = u * c.s;
    const top = laneY(c.lane) - c.alt - 1.7 * k;
    pop('+' + gain, c.x, top - 0.3 * u, 0.5 * u, c.gold);
    pop('упс', c.x + c.dir * 0.7 * k, top + 0.45 * k, 0.3 * u, false);
    feathers(c.x, top + 0.9 * k, reduced ? 4 : 10, c.gold);
    pulse(ui.mult.parentElement);
    syncHud();
  }

  // ---------- Частицы и всплывающие надписи ----------
  function addPart(part) {
    if (parts.length >= 70) parts.shift();
    parts.push(part);
  }

  function puff(x, y, count, size) {
    const u = view.u;
    for (let i = 0; i < count; i++) {
      addPart({
        kind: 'dust', x: x + (Math.random() - 0.5) * 0.5 * u, y: y + (Math.random() - 0.5) * 0.2 * u,
        vx: (Math.random() - 0.5) * 1.2 * u, vy: -(0.2 + Math.random() * 0.6) * u,
        r: size * u * (0.3 + Math.random() * 0.3), life: 0.45, t: 0,
      });
    }
  }

  function feathers(x, y, count, gold) {
    const u = view.u;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const speed = (1.5 + Math.random() * 3) * u;
      addPart({
        kind: 'feather', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5 * u,
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 10, sway: Math.random() * TAU,
        color: gold ? (i % 2 ? GOLD : '#fff') : i % 3 === 0 ? col.cream : i % 5 === 0 ? col.orange : '#fff',
        life: 0.9 + Math.random() * 0.6, t: 0,
      });
    }
  }

  function spark(x, y) {
    addPart({ kind: 'spark', x, y, vx: 0, vy: -0.3 * view.u, life: 0.45, t: 0 });
  }

  function stepParts(dt) {
    const u = view.u;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) {
        parts.splice(i, 1);
        continue;
      }
      if (p.kind === 'feather') {
        p.vy = Math.min(p.vy + 7 * u * dt, 1.6 * u);
        p.vx *= 1 - 2.5 * dt;
        p.sway += dt * 6;
        p.x += (p.vx + Math.sin(p.sway) * 0.8 * u) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      texts[i].t += dt;
      if (texts[i].t >= texts[i].life) texts.splice(i, 1);
    }
  }

  function pop(text, x, y, size, gold) {
    if (texts.length > 12) texts.shift();
    texts.push({ text, x, y, size, gold, t: 0, life: 0.85 });
  }

  // ---------- Шаг игры ----------
  function update(dt) {
    time += dt;
    if (phase === 'playing') {
      timeLeft -= dt;
      if (streak > 0 && time - lastHitAt > STREAK_WINDOW_S) {
        streak = 0;
        syncHud();
      }
      moveAim(dt);
      syncTime();
      if (time - liveAt >= 1) {
        liveAt = time;
        const s = Math.ceil(timeLeft);
        announce(`Очки ${score}, осталось ${s} ${plural(s, ['секунда', 'секунды', 'секунд'])}`);
      }
    }
    spawnStep();
    for (const c of chickens) stepChicken(c, dt);
    if (chickens.some((c) => c.gone)) chickens = chickens.filter((c) => !c.gone);
    stepWings(dt);
    stepParts(dt);
    if (squash > 0) squash = Math.max(0, squash - dt * 6);
    if (phase === 'playing' && timeLeft <= 0) {
      timeLeft = 0;
      finish();
    }
  }

  function moveAim(dt) {
    let dx = 0;
    let dy = 0;
    for (const code of keys) {
      dx += ARROWS[code][0];
      dy += ARROWS[code][1];
    }
    if (!dx && !dy) return;
    const speed = Math.max(view.w, view.h) * 0.8;
    aim.x = clamp(aim.x + dx * speed * dt, 0, view.w);
    aim.y = clamp(aim.y + dy * speed * dt, 0, view.h);
    aim.visible = true;
  }

  // ---------- Отрисовка ----------
  function render() {
    if (!view.w || !bg) return;
    const { u, dpr } = view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;
    // дальние дорожки раньше, ближние поверх
    for (let lane = 0; lane < 3; lane++) for (const c of chickens) if (c.lane === lane) drawChicken(c);
    for (const wg of wings) if (wg.t >= 1) drawWing(wg.x1, wg.y1, wg.rot, 0.8 * u, 1 - wg.rest / 0.45);
    drawBucket();
    for (const wg of wings) {
      if (wg.t >= 1) continue;
      const t = wg.t;
      const x = lerp(wg.x0, wg.x1, t);
      const y = lerp(wg.y0, wg.y1, t);
      const arc = 0.5 * u + 0.22 * Math.hypot(wg.x1 - wg.x0, wg.y1 - wg.y0);
      ctx.fillStyle = SHADOW;
      ctx.beginPath();
      ctx.ellipse(x, y, 0.28 * u, 0.12 * u, 0, 0, TAU);
      ctx.fill();
      drawWing(x, y - arc * 4 * t * (1 - t), wg.rot, 0.95 * u * lerp(1.1, 0.8, t), 1);
    }
    drawParts();
    drawTexts();
    if (phase === 'playing' && aim.visible) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, 0.3 * u, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = col.choc;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = col.choc;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, 2.5, 0, TAU);
      ctx.fill();
    }
  }

  function drawChicken(c) {
    const u = view.u;
    const k = u * c.s;
    const feet = laneY(c.lane);
    const fill = c.gold ? GOLD : col.cream;
    ctx.fillStyle = SHADOW;
    ctx.beginPath();
    ctx.ellipse(c.x, feet + 0.08 * k, 0.6 * k * clamp(1 - c.alt / (3 * k), 0.5, 1), 0.15 * k, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(c.x, feet - c.alt);
    if (c.rot) {
      ctx.translate(0, -0.75 * k);
      ctx.rotate(c.rot);
      ctx.translate(0, 0.75 * k);
    }
    ctx.scale(k * c.dir, k);
    if (c.state === 'flee') ctx.rotate(-0.1);
    if (!c.fly) ctx.translate(0, Math.sin(c.run * 2) * 0.03);
    const lw = 3 / k;
    // лапки
    ctx.strokeStyle = col.orange;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    if (c.fly) {
      ctx.moveTo(0.02, -0.5);
      ctx.lineTo(-0.26, -0.3);
      ctx.lineTo(-0.4, -0.36);
      ctx.moveTo(0.16, -0.5);
      ctx.lineTo(-0.1, -0.28);
      ctx.lineTo(-0.24, -0.34);
    } else {
      leg(c.run);
      leg(c.run + Math.PI);
    }
    ctx.stroke();
    // силуэт: сначала белый контур всех частей, потом заливка поверх; внутри остаётся чистый цвет
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw * 2;
    shapes(() => ctx.stroke());
    ctx.fillStyle = fill;
    shapes(() => ctx.fill());
    // крыло
    ctx.save();
    ctx.translate(0.12, -0.9);
    ctx.rotate(c.fly ? -0.35 + Math.sin(time * 40 + c.bob) * 0.75 : -0.15 + Math.sin(c.run) * 0.06);
    ctx.beginPath();
    ctx.ellipse(-0.28, 0.16, 0.36, 0.19, -0.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.restore();
    // гребешок, клюв, бородка
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw * 0.8;
    ctx.fillStyle = RED;
    for (const [x, y, r] of [[0.4, -1.5, 0.1], [0.56, -1.58, 0.11], [0.72, -1.5, 0.1]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = col.orange;
    ctx.beginPath();
    ctx.moveTo(0.82, -1.34);
    ctx.lineTo(1.12, -1.22);
    ctx.lineTo(0.82, -1.11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.arc(0.8, -1.03, 0.07, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // глаз: открытый на бегу, довольный прищур после «упс»
    ctx.fillStyle = col.choc;
    if (c.state === 'run') {
      ctx.beginPath();
      ctx.arc(0.66, -1.32, 0.065, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0.685, -1.345, 0.022, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = col.choc;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(0.66, -1.28, 0.08, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function leg(phase) {
    const fx = 0.05 - 0.24 * Math.cos(phase);
    const fy = -Math.max(0, Math.sin(phase)) * 0.2;
    ctx.moveTo(0.05, -0.5);
    ctx.lineTo(fx, fy);
    ctx.moveTo(fx - 0.12, fy + 0.02);
    ctx.lineTo(fx, fy);
    ctx.lineTo(fx + 0.17, fy);
  }

  /** Части силуэта курочки: три пера хвоста, тело, шея, голова */
  function shapes(paint) {
    for (let i = 0; i < 3; i++) {
      const a = Math.PI + 0.3 + i * 0.38;
      ctx.beginPath();
      ctx.ellipse(-0.5 + 0.3 * Math.cos(a), -0.82 + 0.3 * Math.sin(a), 0.3, 0.11, a, 0, TAU);
      paint();
    }
    ctx.beginPath();
    ctx.ellipse(0, -0.72, 0.62, 0.47, -0.1, 0, TAU);
    paint();
    ctx.beginPath();
    ctx.moveTo(0.25, -1);
    ctx.lineTo(0.5, -1.4);
    ctx.lineTo(0.78, -1.1);
    ctx.lineTo(0.55, -0.72);
    ctx.closePath();
    paint();
    ctx.beginPath();
    ctx.arc(0.56, -1.26, 0.3, 0, TAU);
    paint();
  }

  /** Жареное крылышко: шоколадный контур, оранжевая мякоть, косточка, крошки панировки */
  function drawWing(x, y, rot, size, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(size, size);
    for (const [color, width, r] of [[col.choc, 0.44, 0.27], [col.orange, 0.32, 0.21]]) {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-0.3, 0);
      ctx.quadraticCurveTo(0, -0.1, 0.28, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.3, 0.02, r, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = col.choc;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(-0.46, 0, 0.1, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.cream;
    ctx.beginPath();
    ctx.moveTo(-0.06, -0.06);
    ctx.arc(-0.1, -0.06, 0.04, 0, TAU);
    ctx.moveTo(0.155, 0.05);
    ctx.arc(0.12, 0.05, 0.035, 0, TAU);
    ctx.moveTo(0.37, -0.08);
    ctx.arc(0.33, -0.08, 0.04, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBucket() {
    const { w, h, u } = view;
    const bh = 1.55 * u;
    const tw = 1.5 * u;
    const bw = 1.2 * u;
    ctx.save();
    ctx.translate(w / 2, h * 0.985);
    ctx.scale(1 + squash * 0.1, 1 - squash * 0.12);
    drawWing(-0.3 * u, -bh - 0.05 * u, -1.9, 0.8 * u, 1);
    drawWing(0.28 * u, -bh - 0.12 * u, -1.2, 0.8 * u, 1);
    drawWing(0, -bh - 0.2 * u, -1.55, 0.8 * u, 1);
    ctx.lineWidth = 3;
    ctx.strokeStyle = col.choc;
    ctx.fillStyle = col.yellow;
    ctx.beginPath();
    ctx.moveTo(-tw / 2, -bh);
    ctx.lineTo(tw / 2, -bh);
    ctx.lineTo(bw / 2, 0);
    ctx.lineTo(-bw / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 0.05 * u, -bh - 0.04 * u, tw + 0.1 * u, 0.26 * u, 0.08 * u);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -bh * 0.5, 0.36 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.orange;
    ctx.font = `900 ${Math.round(0.5 * u)}px "Rubik", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ч', 0, -bh * 0.5 + 0.03 * u);
    ctx.restore();
  }

  function drawParts() {
    const u = view.u;
    for (const p of parts) {
      const life = 1 - p.t / p.life;
      if (p.kind === 'feather') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, life * 2);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.14 * u, 0.06 * u, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'dust') {
        ctx.globalAlpha = 0.45 * life;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1.4 - life * 0.6), 0, TAU);
        ctx.fill();
      } else {
        const r = 0.14 * u * Math.sin(Math.PI * (1 - life));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(p.x - r, p.y);
        ctx.lineTo(p.x + r, p.y);
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x, p.y + r);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTexts() {
    if (!texts.length) return;
    const u = view.u;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    for (const t of texts) {
      const p = t.t / t.life;
      const scale = 1 + 0.4 * Math.max(0, 1 - p * 5);
      ctx.globalAlpha = p > 0.7 ? (1 - p) / 0.3 : 1;
      ctx.font = `900 ${Math.round(t.size * scale)}px "Rubik", sans-serif`;
      ctx.strokeStyle = t.gold ? col.choc : '#fff';
      ctx.fillStyle = t.gold ? col.orange : col.choc;
      const y = t.y - p * 0.8 * u;
      ctx.strokeText(t.text, t.x, y);
      ctx.fillText(t.text, t.x, y);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD и экраны ----------
  function syncHud() {
    ui.score.textContent = String(score);
    const mult = Math.min(MAX_MULT, Math.max(1, streak));
    ui.mult.textContent = '×' + mult;
    ui.mult.parentElement.classList.toggle('chk-game__pill--hot', mult > 1);
    ui.best.textContent = String(best);
  }

  function syncTime() {
    const s = Math.ceil(timeLeft);
    if (s === shownTime) return;
    shownTime = s;
    ui.time.textContent = String(s);
  }

  function pulse(element) {
    element.classList.remove('chk-game__pill--pop');
    void element.offsetWidth;
    element.classList.add('chk-game__pill--pop');
  }

  function announce(text) {
    ui.live.textContent = text;
  }

  function showScreen(name) {
    for (const [key, element] of Object.entries(ui.screens)) element.hidden = key !== name;
    ui.host.dataset.state = phase;
  }

  function startRound() {
    phase = 'playing';
    timeLeft = ROUND_S;
    score = 0;
    streak = 0;
    lastHitAt = -10;
    wings = [];
    texts = [];
    liveAt = time;
    shownTime = -1;
    for (let lane = 0; lane < 3; lane++) laneNext[lane] = Math.min(laneNext[lane], time + lane * 0.4);
    syncHud();
    syncTime();
    showScreen(null);
    ui.stage.focus({ preventScroll: true });
    announce('Игра началась, 30 секунд. Нажимайте на поле.');
    lastFrame = 0;
    ensureLoop();
  }

  function finish() {
    phase = 'over';
    keys.clear();
    wings = [];
    const newBest = score > best;
    if (newBest) {
      best = score;
      writeStorage(BEST_KEY, String(best));
    }
    const rank = rankFor(score);
    ui.final.textContent = String(score);
    ui.finalWord.textContent = plural(score, ['очко', 'очка', 'очков']);
    ui.rank.textContent = rank;
    ui.bestLine.textContent = newBest ? 'Новый рекорд!' : 'Ваш рекорд: ' + best;
    syncHud();
    showScreen('over');
    announce(`Время вышло. Очки ${score}, звание ${rank}.`);
    ui.againBtn.focus({ preventScroll: true });
    if (onFinish) {
      try { onFinish(score); } catch (error) { console.error(error); }
    }
    ensureLoop();
  }

  function pause(focusButton) {
    if (phase !== 'playing') return;
    phase = 'paused';
    keys.clear();
    showScreen('pause');
    if (focusButton) ui.resumeBtn.focus({ preventScroll: true });
    ensureLoop();
    render();
  }

  function resume() {
    if (phase !== 'paused') return;
    phase = 'playing';
    showScreen(null);
    ui.stage.focus({ preventScroll: true });
    lastFrame = 0;
    ensureLoop();
  }

  // ---------- Цикл ----------
  function wantsLoop() {
    if (destroyed || hidden || !inView) return false;
    if (phase === 'playing') return true;
    if (phase === 'paused') return false;
    return !reduced || parts.length > 0 || texts.length > 0;
  }

  function frame(now) {
    rafId = 0;
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    update(dt);
    render();
    if (wantsLoop()) rafId = requestAnimationFrame(frame);
  }

  function ensureLoop() {
    if (wantsLoop()) {
      if (!rafId) {
        lastFrame = 0;
        rafId = requestAnimationFrame(frame);
      }
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // ---------- Ввод ----------
  function pointInCanvas(event) {
    const rect = ui.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    ui.stage.focus({ preventScroll: true });
    const point = pointInCanvas(event);
    if (event.pointerType === 'touch') {
      aim.visible = false;
    } else {
      aim.x = point.x;
      aim.y = point.y;
    }
    if (phase !== 'playing') return;
    event.preventDefault();
    throwWing(point.x, point.y);
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return;
    const point = pointInCanvas(event);
    aim.x = clamp(point.x, 0, view.w);
    aim.y = clamp(point.y, 0, view.h);
    aim.visible = true;
  }

  function onPointerLeave() {
    aim.visible = false;
  }

  function onKeyDown(event) {
    const code = event.code;
    if (code === 'Escape') {
      if (phase === 'playing') pause(true);
      else if (phase === 'paused') resume();
      else return;
      event.preventDefault();
      return;
    }
    if (phase !== 'playing') return;
    if (ARROWS[code]) {
      keys.add(code);
      aim.visible = true;
      event.preventDefault();
    } else if (code === 'Space' || code === 'Enter') {
      aim.visible = true;
      throwWing(aim.x, aim.y);
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onVisibility() {
    hidden = !!document.hidden;
    if (hidden) pause(false);
    ensureLoop();
  }

  function onBlur() {
    pause(false);
  }

  function onContextMenu(event) {
    if (phase === 'playing') event.preventDefault();
  }

  ui.canvas.addEventListener('pointerdown', onPointerDown);
  ui.canvas.addEventListener('pointermove', onPointerMove);
  ui.canvas.addEventListener('pointerleave', onPointerLeave);
  ui.canvas.addEventListener('contextmenu', onContextMenu);
  ui.host.addEventListener('keydown', onKeyDown);
  ui.host.addEventListener('keyup', onKeyUp);
  ui.stage.addEventListener('blur', () => keys.clear());
  ui.startBtn.addEventListener('click', startRound);
  ui.againBtn.addEventListener('click', startRound);
  ui.resumeBtn.addEventListener('click', resume);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onBlur);

  const drawOnce = () => {
    if (view.w) render();
  };
  const onResize = () => {
    if (layout()) drawOnce();
  };
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  if (resizeObserver) resizeObserver.observe(ui.stage);
  else window.addEventListener('resize', onResize);

  const intersectionObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        const previous = visibleRatio;
        inView = entry.isIntersecting;
        visibleRatio = entry.intersectionRatio;
        // пауза только когда поле уходит с экрана, а не когда его докручивают в кадр
        if (!inView || (visibleRatio < 0.5 && visibleRatio < previous)) pause(false);
        ensureLoop();
      }, { threshold: [0, 0.25, 0.5, 0.75, 1] })
    : null;
  if (intersectionObserver) intersectionObserver.observe(ui.stage);

  // ---------- Старт ----------
  syncHud();
  syncTime();
  layout();
  // три курочки сразу на поле, чтобы стартовый экран не был пустым
  for (let lane = 0; lane < 3; lane++) {
    spawnChicken(lane, 0);
    chickens[lane].x = view.w * [0.3, 0.68, 0.45][lane];
    laneNext[lane] = 1 + lane * 0.7;
  }
  drawOnce();
  if (document.fonts && typeof document.fonts.load === 'function') {
    document.fonts.load('900 24px "Rubik"').then(drawOnce, () => {});
  }
  ensureLoop();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (resizeObserver) resizeObserver.disconnect();
    else window.removeEventListener('resize', onResize);
    if (intersectionObserver) intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', onBlur);
    root.replaceChildren();
  }

  return {
    start() {
      if (destroyed) return;
      if (phase === 'paused') resume();
      else if (phase !== 'playing') startRound();
    },
    pause: () => pause(false),
    resume,
    destroy,
  };
}
