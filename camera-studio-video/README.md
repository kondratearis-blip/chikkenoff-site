# Камера в студии — цветокор и студийный фон

Исходник: `/Users/arisboss/Downloads/IMG_2181.MOV` — 3,2 с, 4K вертикальное (2160×3840), 24 к/с.
Снято в Blackmagic Cam на iPhone 15 Pro (ширик 13 мм, ISO 3072) в **Apple Log / Rec.2020** — поэтому картинка
плоская и пересвеченная (весь кадр в диапазоне 0,41–1,0, бумага выбита в белый).

Исходник не изменяется — результат в `output/`:

| Файл | Что |
|---|---|
| `IMG_2181_studio-dark_4k.mp4` | тёмная графитовая студия, 2160×3840 |
| `IMG_2181_studio-dark_1080.mp4` | то же, 1080×1920 (телефон, Reels) |
| `IMG_2181_studio-light_4k.mp4` | светлая студия (бесшовный светло-серый фон), 2160×3840 |
| `IMG_2181_studio-light_1080.mp4` | то же, 1080×1920 |
| `before-after.jpg` | сравнение: исходник / тёмный / светлый |

## Как сделано
1. **Цвет.** Apple Log → линейный свет (формула из Apple Log Profile White Paper), экспозиция −2,3 ступени,
   Rec.2020 → Rec.709, плёночная кривая (ACES-аппроксимация), лёгкий look: прохладные тени, тёплые света.
2. **Вырезка.** ISNet (rembg, на CPU) на каждом кадре → из маски оставлена только камера (без ручки, держателя,
   бумаги); откидной экран, который сеть почти не видит, добран по яркости; край подтянут guided-фильтром в 4K.
3. **Тень** — настоящая, со стола: отношение яркости стола к его «чистой» гладкой поверхности.
4. **Фон** — студийная циклорама: линия «стена — пол» повторяет линию стола в каждом кадре, пятно света идёт
   за камерой — фон двигается вместе со съёмкой. На фон — лёгкое зерно под шум исходника.

## Пересобрать
Нужны: ffmpeg (`/Users/arisboss/tools/ffmpeg/...`), uv с Python 3.12 (`$env:UV_PYTHON_INSTALL_DIR='/Users/arisboss/.local/share/uv/python'`).
Рабочая папка (временные кадры) — любая, например во временной папке.

```powershell
$ff = "/Users/arisboss/tools/ffmpeg/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe"
$work = "<рабочая папка>"
& $ff -i "/Users/arisboss/Downloads/IMG_2181.MOV" -vf "scale=in_range=tv:out_range=pc,format=rgb24" -start_number 0 "$work\full\f%03d.png"
& $ff -i "/Users/arisboss/Downloads/IMG_2181.MOV" -vf "scale=1080:-2:in_range=tv:out_range=pc:flags=lanczos,format=rgb24" -start_number 0 "$work\small\f%03d.png"
cd scripts
uv run --no-project --python 3.12 --with "rembg[cpu]" --with pillow --with numpy python -I segment.py "$work\small" "$work\masks"   # ~10 с на кадр
uv run --no-project --python 3.12 --with pillow --with numpy --with scipy python -I composite.py $work --style dark        # ~16–20 с на кадр
powershell -File encode.ps1 $work dark
```

Настройки фона — словарь `STYLES` в `scripts/composite.py`, экспозиция — `EXPOSURE_STOPS`.
Пробные кадры без полной сборки: `composite.py <папка> --preview 0,36,76`.
