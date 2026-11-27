// Изогнутая лента карточек комбо: «внутренняя стенка цилиндра» по формулам брифа Reelmark.
// Десять карточек едут справа налево, ловятся пальцем (1:1), после броска летят с инерцией и снова едут сами.
// Медиа: одно видео-сетка 5×2 (10 плиток), каждая карточка рисует свою плитку на своём холсте, поэтому
// видео декодируется один раз, и все карточки всегда на одном кадре.

const DEFAULTS = {
  frameWidth: 1440,      // ширина кадра в единицах
  centerY: 687,          // вертикальный центр карточек (единицы)
  pitch: 196,            // шаг карточек
  curve: 706,            // радиус нормировки расстояния от центра
  autoSpeed: -50,        // единиц в секунду (влево)
  boxW: 240, boxH: 430,  // запас под самую большую карточку
  corner: 15,
  tileAspect: 384 / 540,
  cols: 5, rows: 2,
};

/** Геометрия карточки по её несмещённому отступу t от центра (единицы) */
export function cardGeometry(t, options) {
  const { frameWidth, centerY, curve } = options;
  const centerX = frameWidth / 2;
  const x = centerX + t * (1 + 0.083 * (t / curve) ** 2);
  const d = Math.abs(x - centerX) / curve;
  const width = 170 + 48 * d * d;
  const edgeHeight = (edgeX) => {
    const q = Math.abs(edgeX - centerX) / curve;
    return 280 + 92 * q ** 2.6;
  };
  const left = x - width / 2;
  const right = x + width / 2;
  const hL = edgeHeight(left);
  const hR = edgeHeight(right);
  const cy = centerY - 12 * d * d;
  return { x, width, left, right, hL, hR, cy, d };
}

/** Скруглённый четырёхугольник (единицы) → строка path() в локальных координатах (px) */
function roundedQuad(points, radius, scale) {
  // points: [tl, tr, br, bl] в единицах относительно бокса
  const p = points.map(([x, y]) => [x * scale, y * scale]);
  const r = radius * scale;
  const n = p.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = p[(i + n - 1) % n];
    const cur = p[i];
    const next = p[(i + 1) % n];
    const v1 = [prev[0] - cur[0], prev[1] - cur[1]];
    const v2 = [next[0] - cur[0], next[1] - cur[1]];
    const l1 = Math.hypot(v1[0], v1[1]) || 1;
    const l2 = Math.hypot(v2[0], v2[1]) || 1;
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const a = [cur[0] + (v1[0] / l1) * rr, cur[1] + (v1[1] / l1) * rr];
    const b = [cur[0] + (v2[0] / l2) * rr, cur[1] + (v2[1] / l2) * rr];
    d += (i === 0 ? `M${a[0].toFixed(2)} ${a[1].toFixed(2)}` : `L${a[0].toFixed(2)} ${a[1].toFixed(2)}`);
    d += `Q${cur[0].toFixed(2)} ${cur[1].toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`;
  }
  return d + 'Z';
}

/**
 * @param {Object} config
 * @param {HTMLElement} config.rail      контейнер ленты (position: relative, overflow скрывает лишнее)
 * @param {Array} config.cards           [{ tile, label, price, id }]
 * @param {Object} config.media          { video: HTMLVideoElement|null, poster: HTMLImageElement|null }
 * @param {Function} config.unit         () => px в одной единице
 * @param {Function} config.onSelect     (card, index) => void
 * @param {Function} config.onCenter     (card, index) => void
 * @param {Object} config.options        переопределения DEFAULTS
 */
export function createCarousel(config) {
  const options = { ...DEFAULTS, ...(config.options || {}) };
  const rail = config.rail;
  const cards = config.cards;
  const count = cards.length;
  const loop = count * options.pitch;
  const media = config.media;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const reduced = !!config.reducedMotion;

  // Часы: долгая анимация Web Animations, время не зависит от setTimeout и вкладок
  const clock = document.documentElement.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1e9 });
  const now = () => (clock.currentTime || 0) / 1000;

  const state = {
    pos: 0,                 // смещение ленты (единицы)
    velocity: reduced ? 0 : options.autoSpeed,
    dragging: false,
    pointerId: null,
    lastX: 0,
    lastT: 0,
    samples: [],
    moved: 0,
    lastTime: now(),
    centerIndex: -1,
    unit: 1,
    raf: 0,
    running: true,
    mediaReady: false,
  };

  // Создаём элементы карточек
  const elements = cards.map((card, index) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rail-card';
    el.setAttribute('aria-label', card.price ? `${card.label}, ${card.price} сом` : card.label);
    el.dataset.index = String(index);
    const canvas = document.createElement('canvas');
    canvas.className = 'rail-card__media';
    canvas.setAttribute('aria-hidden', 'true');
    const play = document.createElement('span');
    play.className = 'rail-card__play';
    play.setAttribute('aria-hidden', 'true');
    play.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
    const tag = document.createElement('span');
    tag.className = 'rail-card__tag';
    tag.setAttribute('aria-hidden', 'true');
    tag.textContent = card.price ? `${card.price} сом` : (card.badge || '');
    if (!tag.textContent) tag.hidden = true;
    el.append(canvas, play, tag);
    rail.append(el);
    el.addEventListener('click', (event) => {
      if (state.moved > 6) { event.preventDefault(); return; }
      config.onSelect?.(card, index);
    });
    return { el, canvas, ctx: canvas.getContext('2d'), play, tag, card, index };
  });

  function resizeCanvases() {
    const unit = config.unit();
    state.unit = unit;
    const w = Math.round(options.boxW * unit);
    const h = Math.round(options.boxH * unit);
    for (const item of elements) {
      item.el.style.width = `${w}px`;
      item.el.style.height = `${h}px`;
      item.canvas.width = Math.round(w * dpr);
      item.canvas.height = Math.round(h * dpr);
      item.canvas.style.width = `${w}px`;
      item.canvas.style.height = `${h}px`;
    }
  }

  /** Источник кадра: видео, если играет, иначе постер */
  function frameSource() {
    const video = media.video;
    if (video && !reduced && video.readyState >= 2 && !video.paused && !video.ended) return { source: video, w: video.videoWidth, h: video.videoHeight };
    const poster = media.poster;
    if (poster && poster.complete && poster.naturalWidth) return { source: poster, w: poster.naturalWidth, h: poster.naturalHeight };
    return null;
  }

  function drawCard(item, geometry, boxLeft, boxTop, source, quad) {
    const { ctx, canvas, card } = item;
    const unit = state.unit;
    const s = unit * dpr; // единицы → пиксели холста
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Ограничивающий прямоугольник четырёхугольника в единицах относительно бокса
    const top = Math.min(geometry.cy - geometry.hL / 2, geometry.cy - geometry.hR / 2) - boxTop;
    const bottom = Math.max(geometry.cy + geometry.hL / 2, geometry.cy + geometry.hR / 2) - boxTop;
    const left = geometry.left - boxLeft;
    const width = geometry.width;
    const height = bottom - top;
    // Плитка подгоняется по cover: высота плитки = max(высота карточки, ширина / aspect)
    const tileH = Math.max(height, width / options.tileAspect);
    const tileW = tileH * options.tileAspect;
    const dx = left + (width - tileW) / 2;
    const dy = top + (height - tileH) / 2;
    if (!source) {
      ctx.fillStyle = '#F6C400';
      ctx.fillRect(left * s, top * s, width * s, height * s);
      return;
    }
    const col = card.tile % options.cols;
    const row = Math.floor(card.tile / options.cols);
    const sw = source.w / options.cols;
    const sh = source.h / options.rows;
    ctx.drawImage(source.source, col * sw, row * sh, sw, sh, dx * s, dy * s, tileW * s, tileH * s);
    // Фокус с клавиатуры: clip-path срезает outline, поэтому рамку рисуем прямо на холсте
    if (quad && item.el.matches(':focus-visible')) {
      ctx.beginPath();
      quad.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
      ctx.closePath();
      ctx.lineWidth = 10 * s;
      ctx.strokeStyle = '#2E1A0C';
      ctx.stroke();
      ctx.lineWidth = 4 * s;
      ctx.strokeStyle = '#FFD400';
      ctx.stroke();
    }
  }

  function layout() {
    const unit = state.unit;
    const originX = config.origin ? config.origin() : 0;
    const viewLeft = -originX / unit;
    const viewRight = viewLeft + rail.clientWidth / unit;
    const half = loop / 2;
    let bestIndex = -1;
    let bestDistance = Infinity;
    const source = frameSource();
    if (source && !state.mediaReady) {
      state.mediaReady = true;
      rail.classList.add('is-ready');
    }
    for (const item of elements) {
      let t = (item.index * options.pitch + state.pos) % loop;
      if (t < 0) t += loop;
      if (t >= half) t -= loop; // t в [-half, half)
      const g = cardGeometry(t, options);
      const boxLeft = g.x - options.boxW / 2;
      const boxTop = g.cy - options.boxH / 2;
      const visible = g.right > viewLeft - 20 && g.left < viewRight + 20;
      item.el.style.transform = `translate(${(originX + boxLeft * unit).toFixed(2)}px, ${(boxTop * unit).toFixed(2)}px)`;
      item.el.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      const tl = [g.left - boxLeft, g.cy - g.hL / 2 - boxTop];
      const tr = [g.right - boxLeft, g.cy - g.hR / 2 - boxTop];
      const br = [g.right - boxLeft, g.cy + g.hR / 2 - boxTop];
      const bl = [g.left - boxLeft, g.cy + g.hL / 2 - boxTop];
      item.el.style.clipPath = `path('${roundedQuad([tl, tr, br, bl], options.corner, unit)}')`;
      // Кнопка-плей у нижнего левого угла, ценник у верхнего левого
      item.play.style.transform = `translate(${((bl[0] + 12) * unit).toFixed(1)}px, ${((bl[1] - 12) * unit).toFixed(1)}px) translateY(-100%)`;
      item.tag.style.transform = `translate(${((tl[0] + 10) * unit).toFixed(1)}px, ${((tl[1] + 10) * unit).toFixed(1)}px) rotate(-4deg)`;
      drawCard(item, g, boxLeft, boxTop, source, [tl, tr, br, bl]);
      const distance = Math.abs(g.x - options.frameWidth / 2);
      if (distance < bestDistance) { bestDistance = distance; bestIndex = item.index; }
    }
    if (bestIndex !== state.centerIndex) {
      state.centerIndex = bestIndex;
      config.onCenter?.(cards[bestIndex], bestIndex);
    }
  }

  /** Запустить цикл, если он стоит (после паузы в режиме «меньше движения») */
  function wake() {
    if (!state.running || state.raf) return;
    state.lastTime = now();
    state.raf = requestAnimationFrame(tick);
  }

  function tick() {
    state.raf = 0;
    if (!state.running) return;
    const time = now();
    const dt = Math.min(0.1, Math.max(0, time - state.lastTime));
    state.lastTime = time;
    if (!state.dragging) {
      if (reduced) {
        // Меньше движения: лента стоит, кадр рисуем один раз и ждём действия пользователя
        state.velocity = 0;
        layout();
        return;
      } else {
        // Лишняя скорость после броска затухает ~95 % в секунду, остаётся медленное автодвижение
        const extra = state.velocity - options.autoSpeed;
        const decayed = extra * Math.pow(0.05, dt);
        state.velocity = Math.abs(decayed) < 2 ? options.autoSpeed : options.autoSpeed + decayed;
      }
      state.pos += state.velocity * dt;
    }
    layout();
    state.raf = requestAnimationFrame(tick);
  }

  // Перетаскивание: указатель и касание
  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastT = now();
    state.samples = [];
    state.moved = 0;
    rail.classList.add('is-dragging');
    try { rail.setPointerCapture(event.pointerId); } catch { /* старые браузеры */ }
    wake();
  }
  function onPointerMove(event) {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.lastX;
    const t = now();
    state.lastX = event.clientX;
    state.moved += Math.abs(dx);
    state.pos += dx / state.unit;
    state.samples.push({ dx: dx / state.unit, t });
    state.samples = state.samples.filter((sample) => t - sample.t < 0.12);
    state.lastT = t;
    if (state.moved > 6) event.preventDefault();
  }
  function onPointerUp(event) {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    state.dragging = false;
    rail.classList.remove('is-dragging');
    const t = now();
    const recent = state.samples.filter((sample) => t - sample.t < 0.12);
    const distance = recent.reduce((sum, sample) => sum + sample.dx, 0);
    const span = recent.length ? Math.max(0.016, t - recent[0].t) : 1;
    const velocity = recent.length ? distance / span : 0;
    state.velocity = Math.max(-2600, Math.min(2600, velocity));
    if (reduced && Math.abs(state.velocity) < 40) state.velocity = 0;
    state.lastTime = t;
    try { rail.releasePointerCapture(event.pointerId); } catch { /* ничего */ }
    // Сбрасываем счётчик сдвига чуть позже, чтобы click после перетаскивания не сработал
    setTimeout(() => { state.moved = 0; }, 0);
  }

  rail.addEventListener('pointerdown', onPointerDown);
  rail.addEventListener('pointermove', onPointerMove);
  rail.addEventListener('pointerup', onPointerUp);
  rail.addEventListener('pointercancel', onPointerUp);
  rail.addEventListener('lostpointercapture', onPointerUp);
  rail.addEventListener('dragstart', (event) => event.preventDefault());

  // Клавиатура: стрелки двигают ленту на одну карточку
  rail.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') { state.pos += options.pitch; event.preventDefault(); }
    if (event.key === 'ArrowRight') { state.pos -= options.pitch; event.preventDefault(); }
    wake();
  });
  // Перерисовать рамку фокуса, когда фокус переходит между карточками
  rail.addEventListener('focusin', () => { layout(); wake(); });
  rail.addEventListener('focusout', () => { requestAnimationFrame(() => { layout(); }); });
  if (media.poster && !media.poster.complete) media.poster.addEventListener('load', () => { layout(); wake(); }, { once: true });

  const observer = new ResizeObserver(() => { resizeCanvases(); layout(); wake(); });
  observer.observe(rail);
  resizeCanvases();
  layout();
  state.raf = requestAnimationFrame(tick);

  return {
    elements,
    /** Остановить и запустить цикл (например, когда лента вне экрана) */
    pause() { state.running = false; cancelAnimationFrame(state.raf); state.raf = 0; },
    resume() { if (state.running) return; state.running = true; wake(); },
    /** Докрутить до карточки index (ближайшим путём) */
    goTo(index) {
      const target = -index * options.pitch;
      let delta = ((target - state.pos) % loop + loop * 1.5) % loop - loop / 2;
      state.velocity = options.autoSpeed;
      state.pos += delta;
    },
    position() { return state.pos; },
    redraw() { resizeCanvases(); layout(); },
    destroy() { state.running = false; cancelAnimationFrame(state.raf); observer.disconnect(); clock.cancel(); },
  };
}
