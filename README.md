# Сайт Chikkenoff

Одностраничный сайт сети быстрого питания Chikkenoff (@chikkenoff, Бишкек): лента комбо с видео, полное меню с ценами, восемь точек со статусом «открыто», заказ в WhatsApp за два нажатия, игра «Сбей курочку».

## Запуск
```powershell
node scripts/serve.mjs
```
Сайт: http://localhost:5190/ (порт меняется переменной `PORT`).

## Структура
- `index.html`, `404.html`, `favicon.svg`, `robots.txt`
- `assets/css/`: `site.css` (стили сайта), `rail.css` (лента комбо), `game.css` (игра), `fonts.css`
- `assets/js/`: `data.js` (комбо, меню, точки, тексты), `branches.js` (статус точек по времени Бишкека), `carousel.js` (лента, геометрия «стенка цилиндра»), `main.js` (страница), `game.js` (игра)
- `assets/media/`: `combo-grid.mp4` (видео-сетка 5×2 для ленты) и `combo-grid.webp` (постер), фото секций
- `assets/fonts/`: Rubik, Golos Text, Caveat (woff2, лицензия OFL)
- `scripts/`: `serve.mjs` (локальный сервер), `build-media.mjs` (сборка видео-сетки и фото из `raw/instagram`, нужен ffmpeg), `check-page.mjs` (проверка в headless Chrome)
- `specs/001-chikkenoff-site/`: спецификация, план, задачи (Spec Kit)
- `dev/`: стенды (`rail.html`, `type.html`, `game.html`) и снимки
- `raw/`: исходники из открытого Instagram Chikkenoff, не публикуются

## Как менять данные
Все цены, составы комбо, точки и телефоны: `assets/js/data.js`. Разметка секций строится из него.

## Что осталось решить владельцу
- Подтвердить часы точек (Ак-Ордо, Тунгуч, Орто-Сай расходятся между постами и taplink) и цены на напитки 0,3 / 0,4 / 0,5 л.
- Согласие на использование фото и роликов из Instagram.
- Публикация и домен.
