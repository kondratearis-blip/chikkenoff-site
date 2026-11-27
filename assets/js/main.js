// Главный скрипт сайта Chikkenoff: название по буквам, лента комбо, вход первого экрана, курочка-ходок,
// панель заказа, комбо и меню из данных, точки со статусом, появление секций, отложенная игра.
import { brand, branches, combos, extraCards, menu, texts, whatsappLink, formatPrice } from './data.js';
import { bishkekHours, isOpen, openSummary, branchLinks, branchLine } from './branches.js';
import { createCarousel, cardGeometry } from './carousel.js';

// ?static=1 выключает движение так же, как prefers-reduced-motion (для проверок и снимков)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('static');
const mobile = matchMedia('(max-width: 820px)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// Размер единицы кадра в px: читаем через элемент-щуп, чтобы совпадать с CSS (--u задан формулой с vw/vh).
// Значение кешируется и обновляется только при изменении размера окна.
const unitProbe = document.createElement('span');
unitProbe.style.cssText = 'position:absolute;left:0;top:0;width:calc(var(--u) * 1000);height:0;visibility:hidden;pointer-events:none';
document.body.append(unitProbe);
let unitCache = 0;
const measureUnit = () => { unitCache = (unitProbe.getBoundingClientRect().width / 1000) || 1; return unitCache; };
const unit = () => unitCache || measureUnit();
addEventListener('resize', measureUnit, { passive: true });

const MOBILE_FRAME = { frameWidth: 520, centerY: 190, curve: 520 };
const DESKTOP_FRAME = { frameWidth: 1440, centerY: 880, curve: 706 };
const frameOptions = () => (mobile.matches ? MOBILE_FRAME : DESKTOP_FRAME);
const EASE = 'cubic-bezier(.16,1,.3,1)';
const SPRING = 'cubic-bezier(.34,1.56,.64,1)';

/** Анимация, которая после окончания отдаёт элемент обратно CSS (иначе fill навсегда перебивает transform) */
function play(el, keyframes, options) {
  const animation = el.animate(keyframes, { fill: 'both', ...options });
  animation.finished.then(() => { el.style.opacity = ''; animation.cancel(); }).catch(() => {});
  return animation;
}

/* ---------- Название по буквам ---------- */
function renderTitle() {
  const title = $('#hero-title');
  const letters = [...brand.nameRu.toUpperCase()];
  title.innerHTML = letters.map((letter, i) => `<span class="hero__letter" style="--i:${i}" aria-hidden="true">${letter}</span>`).join('');
  // Буква подпрыгивает от касания на телефоне, где нет наведения
  title.addEventListener('pointerdown', (event) => {
    const letter = event.target.closest('.hero__letter');
    if (!letter || reduced) return;
    letter.animate([
      { translate: '0 0', rotate: '0deg', scale: '1' },
      { translate: `0 ${-34 * unit()}px`, rotate: '-10deg', scale: '1.15', offset: 0.4 },
      { translate: '0 0', rotate: '0deg', scale: '1' },
    ], { duration: 650, easing: SPRING });
  });
}

/* ---------- Лента комбо ---------- */
const railCards = [
  ...combos.map((combo) => ({ tile: combo.tile, label: combo.name, price: combo.price, id: combo.id, combo })),
  ...extraCards.map((card) => ({ tile: card.tile, label: card.name, price: card.price, badge: card.badge, id: card.id, extra: card })),
].sort((a, b) => a.tile - b.tile);
const video = $('#combo-video');
const poster = new Image();
poster.src = 'assets/media/combo-grid.webp';
let carousel = null;
let railObserver = null;
let walkerRunning = false;
let walkerRaf = 0;

function mountCarousel() {
  // Чистая лента без старых обработчиков: заменяем элемент копией без детей
  const old = $('#rail');
  const rail = old.cloneNode(false);
  old.replaceWith(rail);
  const caption = $('#rail-caption');
  const options = frameOptions();
  carousel = createCarousel({
    rail,
    cards: railCards,
    media: { video: reduced ? null : video, poster },
    reducedMotion: reduced,
    unit,
    // Лента шире кадра: начало координат кадра сдвинуто от левого края ленты
    origin: () => (rail.clientWidth - options.frameWidth * unit()) / 2,
    options,
    onSelect: (card) => {
      if (card.combo) openSheet(card.combo);
      else document.getElementById('roll').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    },
    onCenter: (card, index) => {
      const price = card.price ? ` · ${formatPrice(card.price)}` : (card.badge ? ` · ${card.badge}` : '');
      caption.textContent = `${index + 1} / ${railCards.length} · ${card.label}${price}`;
    },
  });
  // Подпись читается скринридером только после действия пользователя, а не каждые 4 секунды автохода
  const speak = () => caption.setAttribute('aria-live', 'polite');
  rail.addEventListener('pointerdown', speak, { once: true });
  rail.addEventListener('keydown', speak, { once: true });
  railObserver?.disconnect();
  railObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) { carousel.resume(); startWalker(); }
      else { carousel.pause(); stopWalker(); }
    }
  }, { threshold: 0.05 });
  railObserver.observe(rail);
  return carousel;
}

function startVideo() {
  if (reduced) return;
  video.play().catch(() => { /* автозапуск запретили: останется постер, play() повторится по касанию */ });
  const kick = () => { video.play().catch(() => {}); };
  document.addEventListener('pointerdown', kick, { once: true });
  document.addEventListener('scroll', kick, { once: true, passive: true });
}

/* ---------- Курочка-ходок: стоит в центре кадра и опирается на ребро карточки под собой ---------- */
const walker = $('#walker');
function walkerTick() {
  walkerRaf = 0;
  if (!walkerRunning || !carousel) return;
  const options = frameOptions();
  const pitch = 196;
  const loop = railCards.length * pitch;
  const size = mobile.matches ? 48 : 64;
  const u = unit();
  const x = options.frameWidth / 2;
  const pos = carousel.position();
  let info = null;
  for (let i = 0; i < railCards.length; i++) {
    let t = (i * pitch + pos) % loop;
    if (t < 0) t += loop;
    if (t >= loop / 2) t -= loop;
    const g = cardGeometry(t, options);
    if (x >= g.left && x <= g.right) {
      const k = (x - g.left) / g.width;
      info = { top: (g.cy - g.hL / 2) * (1 - k) + (g.cy - g.hR / 2) * k, gap: 0 };
      break;
    }
    const gap = x < g.left ? g.left - x : x - g.right;
    if (!info || gap < info.gap) info = { top: g.cy - g.hL / 2, gap };
  }
  if (info) {
    const nowMs = performance.now();
    if (info.gap > 2 && nowMs > walker.hopUntil) walker.hopUntil = nowMs + 320;
    const hopping = nowMs < walker.hopUntil;
    const hop = hopping ? Math.sin(((walker.hopUntil - nowMs) / 320) * Math.PI) * 26 : 0;
    walker.classList.toggle('is-hopping', hopping);
    // Ходок лежит в системе координат кадра (как и карточки), поэтому сдвиг ленты не нужен
    const px = (x - size * 0.55) * u;
    const py = (info.top - size * 0.9) * u - hop * u;
    walker.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
  }
  walkerRaf = requestAnimationFrame(walkerTick);
}
function startWalker() {
  if (reduced || !walker) return;
  walkerRunning = true;
  if (!walkerRaf) walkerRaf = requestAnimationFrame(walkerTick);
}
function stopWalker() {
  walkerRunning = false;
  if (walkerRaf) cancelAnimationFrame(walkerRaf);
  walkerRaf = 0;
}
if (walker) { walker.hopUntil = 0; if (reduced) walker.style.display = 'none'; }

/* ---------- Вход первого экрана (один раз) ---------- */
function enter() {
  const root = document.documentElement;
  const title = $('#hero-title');
  const letters = $$('.hero__letter', title);
  const q = (name) => $$(`[data-enter="${name}"]`);
  const drawPaths = $$('[data-draw]');
  if (reduced || !('animate' in Element.prototype)) {
    root.classList.remove('pre-enter');
    return;
  }
  const all = [...q('badge'), ...q('tagline'), ...q('sub'), ...q('cta'), ...q('rail'), ...q('note'), ...q('sticker'), ...q('rays')];
  all.forEach((el) => { el.style.opacity = '0'; });
  letters.forEach((el) => { el.style.opacity = '0'; });
  root.classList.remove('pre-enter');
  const isMobile = mobile.matches;
  const shift = isMobile ? '' : 'translateX(-50%) ';
  play($('#topbar'), [{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, easing: EASE });
  const run = (elements, keyframes, options) => elements.forEach((el, i) => {
    play(el, keyframes, { ...options, delay: (options.delay || 0) + (options.stagger || 0) * i });
  });
  // Буквы названия падают сверху с поворотом и размытием, каждая со своей задержкой, с перелётом
  const u = unit();
  letters.forEach((letter, i) => {
    const sign = i % 2 ? 1 : -1;
    play(letter, [
      { opacity: 0, transform: `translateY(${-260 * u}px) rotate(${sign * 28}deg) scale(1.6)`, filter: 'blur(14px)' },
      { opacity: 1, transform: `translateY(${10 * u}px) rotate(${-sign * 4}deg) scale(1)`, filter: 'blur(0)', offset: 0.62 },
      { opacity: 1, transform: `translateY(${-6 * u}px) rotate(${sign * 1.5}deg) scale(1.02)`, offset: 0.82 },
      { opacity: 1, transform: 'translateY(0) rotate(0) scale(1)', filter: 'blur(0)' },
    ], { duration: 1100, delay: 160 + i * 75, easing: 'cubic-bezier(.2,.9,.3,1)' });
  });
  const titleDone = 160 + letters.length * 75 + 700;
  setTimeout(() => { title.classList.add('is-alive'); crumbs(); }, titleDone);
  run(q('badge'), [{ opacity: 0, transform: `${shift}rotate(-3deg) scale(.6)` }, { opacity: 1, transform: `${shift}rotate(${isMobile ? -2 : -3}deg) scale(1)` }], { duration: 650, delay: 80, easing: SPRING });
  run(q('rays'), [{ opacity: 0, scale: '.4' }, { opacity: 1, scale: '1' }], { duration: 500, delay: titleDone - 300, easing: SPRING });
  run(q('tagline'), [{ opacity: 0, transform: 'translateY(26px)', filter: 'blur(10px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 800, delay: titleDone - 420, easing: EASE });
  run(q('sticker'), [{ opacity: 0, transform: 'rotate(40deg) scale(.3)' }, { opacity: 1, transform: 'rotate(9deg) scale(1)' }], { duration: 700, delay: titleDone - 200, easing: SPRING });
  run(q('sub'), [{ opacity: 0, transform: `${shift}translateY(24px)` }, { opacity: 1, transform: `${shift}translateY(0)` }], { duration: 700, delay: titleDone - 300, easing: EASE });
  run(q('rail'), [{ opacity: 0, transform: 'translateY(90px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: titleDone - 500, easing: EASE });
  run(q('cta'), [{ opacity: 0, transform: `${shift}scale(.8)` }, { opacity: 1, transform: `${shift}scale(1)` }], { duration: 600, delay: titleDone - 150, easing: SPRING });
  q('note').forEach((note, i) => {
    const delay = titleDone + 100 + i * 220;
    play(note, [{ opacity: 0 }, { opacity: 1 }], { duration: 10, delay });
    play($('.note__text', note), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: delay + 420, easing: EASE });
  });
  drawPaths.forEach((path, i) => {
    const length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration: 700, delay: titleDone + 100 + i * 220, easing: EASE, fill: 'both' });
  });
}

/** Крошки панировки разлетаются от названия, когда оно приземлилось */
function crumbs() {
  if (mobile.matches || reduced) return;
  const frame = $('.hero__frame');
  const u = unit();
  for (let i = 0; i < 22; i++) {
    const crumb = document.createElement('span');
    crumb.className = 'crumb';
    frame.append(crumb);
    const angle = (Math.PI * 2 * i) / 22 + (i % 3) * 0.4;
    const distance = (160 + (i % 5) * 60) * u;
    const dx = Math.cos(angle) * distance * 1.6;
    const dy = Math.sin(angle) * distance * 0.7 + 80 * u;
    crumb.animate([
      { opacity: 1, transform: 'translate(0, 0) scale(.6) rotate(0)' },
      { opacity: 1, transform: `translate(${dx * 0.7}px, ${dy * 0.5 - 60 * u}px) scale(1.1) rotate(180deg)`, offset: 0.45 },
      { opacity: 0, transform: `translate(${dx}px, ${dy + 120 * u}px) scale(.5) rotate(420deg)` },
    ], { duration: 1100 + (i % 4) * 160, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }).finished.then(() => crumb.remove()).catch(() => crumb.remove());
  }
}

/* ---------- Панель заказа ---------- */
const sheet = $('#sheet');
let lastFocus = null;
function openSheet(combo) {
  const title = $('#sheet-title');
  const price = $('#sheet-price');
  const items = $('#sheet-items');
  const pick = $('#sheet-pick');
  const list = $('#sheet-branches');
  title.textContent = combo ? combo.name : 'Заказ в Чиккенофф';
  if (combo) { price.textContent = formatPrice(combo.price); price.hidden = false; } else { price.hidden = true; }
  items.innerHTML = combo ? combo.items.map((item) => `<li>${item}</li>`).join('') : '';
  items.hidden = !combo;
  // Без выбранного комбо сначала предлагаем выбрать комбо, а точки остаются ниже
  pick.hidden = !!combo;
  if (!combo) {
    $('#sheet-combos').innerHTML = combos.map((item) => `<li><button class="sheet__combo" type="button" data-pick="${item.id}">
      <strong>${item.name}</strong><span>${item.items.join(' + ')}</span><span class="price-tag">${formatPrice(item.price)}</span></button></li>`).join('');
  }
  const message = texts.orderMessage(combo);
  const hours = bishkekHours();
  list.innerHTML = branches.map((branch) => {
    const open = isOpen(branch, hours);
    return `<li class="sheet__branch">
      <strong><span class="dot ${open ? 'dot--open' : 'dot--closed'}" aria-hidden="true"></span>${branch.name}</strong>
      <span>${branchLine(branch)} · ${branch.hours}${open ? '' : ' · сейчас закрыто'}</span>
      <a class="btn" href="${whatsappLink(branch.phone, message)}" target="_blank" rel="noopener" aria-label="Написать в WhatsApp точке ${branch.name}"><svg aria-hidden="true"><use href="#i-whatsapp"/></svg>WhatsApp</a>
    </li>`;
  }).join('');
  if (sheet.hidden) lastFocus = document.activeElement;
  sheet.hidden = false;
  $('.sheet__scroll', sheet).scrollTop = 0;
  document.body.classList.add('has-sheet');
  $$('main, footer, .sitebar').forEach((el) => { el.inert = true; });
  $('.sheet__close', sheet).focus();
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.hidden = true;
  document.body.classList.remove('has-sheet');
  $$('main, footer').forEach((el) => { el.inert = false; });
  syncSitebar();
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
sheet.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]')) { closeSheet(); return; }
  const pick = event.target.closest('[data-pick]');
  if (pick) openSheet(combos.find((item) => item.id === pick.dataset.pick));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSheet();
  if (event.key === 'Tab' && !sheet.hidden) {
    const focusable = $$('button, a[href], [tabindex]:not([tabindex="-1"])', sheet).filter((el) => !el.closest('[hidden]'));
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
$$('[data-order]').forEach((button) => button.addEventListener('click', () => openSheet(null)));

/* ---------- Комбо ---------- */
function renderBoard() {
  for (const group of ['combo', 'super']) {
    const list = $(`.menu-list[data-group="${group}"]`);
    list.innerHTML = combos.filter((combo) => combo.group === group).map((combo, i) => `
      <li class="board__item reveal-row" style="--d:${(i * 0.08).toFixed(2)}s">
        <button class="board__row" type="button" data-combo="${combo.id}">
          <span class="board__name">${combo.name}<span class="visually-hidden">, заказать</span></span>
          <span class="price-tag board__price">${formatPrice(combo.price)}</span>
          <span class="board__items">${combo.items.join(' + ')}</span>
        </button>
      </li>`).join('');
  }
  document.addEventListener('click', (event) => {
    const row = event.target.closest('[data-combo]');
    if (!row) return;
    const combo = combos.find((item) => item.id === row.dataset.combo);
    if (combo) openSheet(combo);
  });
}

/* ---------- Меню ---------- */
function renderMenu() {
  const grid = $('#menu-grid');
  grid.innerHTML = menu.map((section) => {
    const wide = section.items.length > 5 && section.items.every((item) => item.variants.length === 1);
    const rows = section.items.map((item) => {
      if (item.variants.length === 1) {
        const [size, price] = item.variants[0];
        return `<li class="menu-row"><span class="menu-row__name">${item.name}</span><span class="menu-row__size">${size}</span><span class="menu-row__price">${formatPrice(price)}</span></li>`;
      }
      return `<li class="menu-row"><span class="menu-row__name">${item.name}</span><span class="menu-row__sub">${item.variants.map(([size, price]) => `<span class="menu-row__variant"><span class="menu-row__size">${size}</span><span class="menu-row__price">${formatPrice(price)}</span></span>`).join('')}</span></li>`;
    }).join('');
    return `<article class="sheet-paper menu__card reveal ${wide ? 'menu__card--wide' : ''} ${section.photo ? 'menu__card--photo' : ''}" id="menu-${section.id}">
      <span class="blob" aria-hidden="true"></span>
      ${section.photo ? `<div class="menu__photo" aria-hidden="true"><img src="${section.photo}" alt="" loading="lazy"></div>` : ''}
      <h3 class="menu-title">${section.title}</h3>
      <ul class="menu-list">${rows}</ul>
    </article>`;
  }).join('');
}

/* ---------- Точки ---------- */
function renderPoints() {
  const grid = $('#points-grid');
  const hours = bishkekHours();
  grid.innerHTML = branches.map((branch, i) => {
    const open = isOpen(branch, hours);
    const links = branchLinks(branch, texts.orderMessage(null));
    return `<li class="receipt reveal" style="transition-delay:${(i * 0.06).toFixed(2)}s">
      <h3>${branch.name}<span class="receipt__status ${open ? 'receipt__status--open' : 'receipt__status--closed'}">${open ? 'Открыто' : 'Закрыто'}</span></h3>
      <p class="receipt__addr">${branchLine(branch)}</p>
      <p class="receipt__hours">${branch.hours}</p>
      ${branch.note ? `<p class="receipt__note">${branch.note}</p>` : ''}
      <div class="receipt__actions">
        <a class="btn" href="${links.whatsapp}" target="_blank" rel="noopener" aria-label="Написать в WhatsApp точке ${branch.name}"><svg aria-hidden="true"><use href="#i-whatsapp"/></svg>WhatsApp</a>
        <a class="btn btn--cream" href="${links.tel}" aria-label="Позвонить в точку ${branch.name}: ${branch.phone}"><svg aria-hidden="true"><use href="#i-phone"/></svg>${branch.phone}</a>
        ${branch.gis ? `<a class="btn btn--cream" href="${branch.gis}" target="_blank" rel="noopener" aria-label="${branch.name} на карте 2ГИС"><svg aria-hidden="true"><use href="#i-pin"/></svg>2ГИС</a>` : ''}
      </div>
    </li>`;
  }).join('');
  updateStatus();
  setInterval(updateStatus, 60000);
}
function updateStatus() {
  const summary = openSummary();
  $('#open-count').textContent = summary.open ? `Сейчас открыто: ${summary.open} из ${summary.total}` : 'Сейчас все точки закрыты';
  $('#open-pill .dot').className = `dot ${summary.open ? 'dot--open' : 'dot--closed'}`;
  const hours = bishkekHours();
  const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
  const stamp = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const time = $('#bishkek-time');
  time.textContent = `в Бишкеке сейчас ${stamp}`;
  time.setAttribute('datetime', stamp);
}

/* ---------- Чикен ролл: место и часы из данных, вопрос в WhatsApp точке Бишкек Парк ---------- */
function wireRoll() {
  const park = branches.find((branch) => branch.id === 'bishkek-park');
  $('#roll-ask').href = whatsappLink(park.phone, 'Здравствуйте! Подскажите, есть ли сейчас Чикен ролл и сколько стоит?');
  const [from, to] = park.hours.split('–');
  $('#roll-where span').textContent = `${park.place}. С ${from} до ${to}`;
}

/* ---------- Подвал: бегущая строка ---------- */
function renderMarquee() {
  $('#marquee').innerHTML = Array.from({ length: 8 }, () => '<span class="marquee__item">ОЧЧЕННЬ ВКУСНО ·</span>').join('');
}

/* ---------- Появление по прокрутке ---------- */
function reveals() {
  const targets = $$('.reveal');
  if (reduced || !('IntersectionObserver' in window)) { targets.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); io.unobserve(entry.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  targets.forEach((el) => io.observe(el));
}

/* ---------- Липкая шапка: на десктопе появляется после первого экрана, скрытая недоступна с клавиатуры ---------- */
let heroPassed = false;
function syncSitebar() {
  const bar = $('#sitebar');
  const visible = heroPassed && !mobile.matches;
  bar.classList.toggle('is-visible', visible);
  bar.setAttribute('aria-hidden', String(!visible));
  bar.inert = !visible || !sheet.hidden;
}
function stickyBar() {
  const topbar = $('#topbar');
  const io = new IntersectionObserver(([entry]) => {
    heroPassed = !entry.isIntersecting;
    if (mobile.matches) topbar.classList.toggle('is-stuck', heroPassed || entry.intersectionRatio < 0.98);
    syncSitebar();
  }, { threshold: [0, 0.98] });
  io.observe($('#hero'));
  syncSitebar();
}

/* ---------- Игра: отложенная загрузка ---------- */
let gameLoaded = false;
async function loadGame() {
  if (gameLoaded) return;
  gameLoaded = true;
  const frame = $('#game-frame');
  const placeholder = $('#game-placeholder');
  try {
    const [{ mountGame }] = await Promise.all([
      import('./game.js'),
      new Promise((resolve) => { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'assets/css/game.css'; link.onload = resolve; link.onerror = resolve; document.head.append(link); }),
    ]);
    placeholder.remove();
    const root = document.createElement('div');
    frame.append(root);
    mountGame(root, { reducedMotion: reduced, onFinish: () => { $('#game-after').classList.add('is-visible'); } });
  } catch (error) {
    console.error('Игра не загрузилась', error);
    placeholder.innerHTML = '<p>Игра пока не загрузилась. Зато комбо на месте: выбирайте выше.</p>';
    gameLoaded = false;
  }
}
function wireGame() {
  $('#game-load').addEventListener('click', loadGame);
  const io = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { loadGame(); io.disconnect(); } }, { rootMargin: '100% 0px' });
  io.observe($('#game'));
}

/* ---------- Смена раскладки телефон/десктоп: пересобираем только ленту, без перезагрузки ---------- */
function onLayoutChange() {
  measureUnit();
  stopWalker();
  carousel?.destroy();
  mountCarousel();
  syncSitebar();
  $('#topbar').classList.remove('is-stuck');
}

/* ---------- Запуск ---------- */
function boot() {
  measureUnit();
  renderTitle();
  renderBoard();
  renderMenu();
  renderPoints();
  wireRoll();
  renderMarquee();
  reveals();
  stickyBar();
  wireGame();
  mountCarousel();
  startVideo();
  const start = () => enter();
  // Ждём шрифт названия, но не дольше 2,5 с: вход не должен играть на невидимом тексте
  const fontReady = document.fonts && document.fonts.load ? document.fonts.load('900 1em Rubik', 'ЧИКЕНОФ') : Promise.resolve();
  Promise.race([fontReady, new Promise((resolve) => setTimeout(resolve, 2500))]).then(start, start);
  mobile.addEventListener('change', onLayoutChange);
}
boot();
