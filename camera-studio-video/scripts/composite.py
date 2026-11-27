"""Шаг 2: камера на студийном фоне + цветокор.

Исходник снят в Blackmagic Cam (iPhone 15 Pro) в Apple Log, Rec.2020: картинка плоская и пересвеченная.
Порядок на каждом кадре:
  1. Apple Log → линейный свет, экспозиция, Rec.2020 → Rec.709.
  2. Маска камеры: сырая маска ISNet (segment.py) → только сама камера (без ручки, держателя, бумаги)
     → края подтягиваются к изображению guided-фильтром в полном разрешении.
  3. Тень — настоящая, со стола: отношение яркости стола к его «чистой» яркости (плавная поверхность).
  4. Фон — студийная циклорама: линия перехода пол/стена повторяет линию стола и стены в кадре,
     световое пятно идёт за камерой — фон двигается вместе со съёмкой.
  5. Сведение в линейном свете → плёночная кривая → лёгкий «look» → зерно на фон.

Запуск:
  uv run --no-project --python 3.12 --with pillow --with numpy --with scipy python -I composite.py <рабочая папка> [--style dark|light] [--preview 0,36,76]
В рабочей папке: full/ (кадры 4K), small/ (кадры 1080), masks/ (маски ISNet). Результат: out-<style>/ (кадры PNG).
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# ---------- цвет ----------

# Apple Log Profile White Paper (Apple, 2023): кодовое значение P → линейное отражение R
LOG_R0, LOG_RT = -0.05641088, 0.01
LOG_C, LOG_BETA, LOG_GAMMA, LOG_DELTA = 47.28711236, 0.00964052, 0.08550479, 0.69336945
LOG_PT = LOG_C * (LOG_RT - LOG_R0) ** 2

REC2020_TO_REC709 = np.array(
    [
        [1.660491, -0.587641, -0.072850],
        [-0.124550, 1.132900, -0.008349],
        [-0.018151, -0.100579, 1.118730],
    ],
    dtype=np.float32,
)

# Исходник переэкспонирован примерно на 2,3 ступени (стол ≈ 1,7 при отражении ~0,35)
EXPOSURE_STOPS = -2.3


def apple_log_to_linear(code: np.ndarray) -> np.ndarray:
    code = code.astype(np.float32)
    upper = np.exp2((code - LOG_DELTA) / LOG_GAMMA) - LOG_BETA
    lower = np.sqrt(np.maximum(code, 0) / LOG_C) + LOG_R0
    return np.where(code >= LOG_PT, upper, lower).astype(np.float32)


def to_scene_linear(code_rgb: np.ndarray) -> np.ndarray:
    """Кадр Apple Log (0…1) → линейный Rec.709 с поправкой экспозиции."""
    linear = apple_log_to_linear(code_rgb) * np.float32(2.0**EXPOSURE_STOPS)
    return np.maximum(linear @ REC2020_TO_REC709.T, 0)


def filmic(linear: np.ndarray) -> np.ndarray:
    """Плёночная кривая (аппроксимация ACES, Narkowicz) → дисплейный линейный."""
    x = np.maximum(linear, 0)
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)


def encode_display(linear: np.ndarray) -> np.ndarray:
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(np.maximum(linear, 0.0031308), 1 / 2.4) - 0.055)


def look(display: np.ndarray, style: dict) -> np.ndarray:
    """Лёгкий «look»: прохладные тени, тёплые света, немного насыщенности."""
    luma = display @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    shadows = np.clip(1 - luma / 0.45, 0, 1)[..., None] ** 2
    highlights = np.clip((luma - 0.55) / 0.45, 0, 1)[..., None] ** 2
    display = display + shadows * np.array(style["shadow_tint"], dtype=np.float32) + highlights * np.array(style["highlight_tint"], dtype=np.float32)
    luma = (display @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    display = luma + (display - luma) * style["saturation"]
    return np.clip(display, 0, 1)


# ---------- стили фона (значения в линейном свете сцены, 0,18 = средний серый) ----------

STYLES = {
    # тёмная графитовая студия: пятно света на полу под камерой и мягкое свечение стены за ней
    "dark": {
        "floor_base": 0.022,
        "floor_pool": 0.20,
        "wall_top": 0.006,
        "wall_horizon": 0.030,
        "wall_glow": 0.070,
        "tint": (0.94, 0.985, 1.06),
        "shadow_strength": 1.0,
        "shadow_tint": (-0.006, 0.002, 0.010),
        "highlight_tint": (0.012, 0.004, -0.010),
        "saturation": 1.06,
        "grain": 0.010,
    },
    # светлая студия: тёплый светло-серый бесшовный фон
    "light": {
        "floor_base": 0.30,
        "floor_pool": 0.42,
        "wall_top": 0.16,
        "wall_horizon": 0.40,
        "wall_glow": 0.18,
        "tint": (1.02, 1.0, 0.97),
        "shadow_strength": 1.0,
        "shadow_tint": (-0.004, 0.001, 0.008),
        "highlight_tint": (0.006, 0.002, -0.006),
        "saturation": 1.04,
        "grain": 0.008,
    },
}

# ---------- маска ----------


def disk(radius: int) -> np.ndarray:
    y, x = np.ogrid[-radius : radius + 1, -radius : radius + 1]
    return x * x + y * y <= radius * radius


def largest_component(solid: np.ndarray) -> np.ndarray:
    labels, count = ndimage.label(solid)
    if count <= 1:
        return solid
    areas = ndimage.sum(solid, labels, range(1, count + 1))
    return labels == (int(np.argmax(areas)) + 1)


def camera_mask(raw: np.ndarray, code_luma: np.ndarray) -> np.ndarray:
    """Сырая маска ISNet (1080) → мягкая маска только камеры (1080)."""
    camera = largest_component(raw > 0.5)
    # тонкие отростки (держатель, ручка) отрезаем «открытием»: всё, что уже 18 px, уходит
    opened = ndimage.binary_dilation(largest_component(ndimage.binary_erosion(camera, disk(9))), disk(9))
    camera = camera & ndimage.binary_dilation(opened, disk(5))
    # тёмные детали, которые сеть не видит (откидной экран на фоне белой бумаги, уверенность 0,03–0,2):
    # добираем целиком тёмные области, касающиеся камеры; провод и штангу держателя (тоньше 11 px)
    # сначала отрезаем «открытием», чтобы шар держателя не прирос к экрану
    candidates = code_luma < 0.62
    thick = ndimage.binary_opening(candidates, disk(5))
    labels, _ = ndimage.label(thick | ndimage.binary_erosion(camera, disk(2)))
    touching = np.unique(labels[ndimage.binary_erosion(camera, disk(2))])
    attached = np.isin(labels, touching[touching > 0]) & ~camera
    # экран отличаем от контактной тени: по яркости они одинаковые (тень даже темнее, 0,55 против 0,58),
    # но на экране сеть хоть немного уверена (медиана 0,03–0,2), а на тени — ровно ноль
    pieces, count = ndimage.label(attached)
    if count:
        confidence = ndimage.median(raw, pieces, range(1, count + 1))
        area = ndimage.sum(attached, pieces, range(1, count + 1))
        chosen = np.nonzero((np.asarray(confidence) > 0.015) & (np.asarray(area) >= 40))[0] + 1
        screen = np.isin(pieces, chosen)
        camera = camera | (ndimage.binary_dilation(screen, disk(5)) & candidates)
    # белая бумага у края: светлые пятна, которые выходят на край маски, — не камера
    bright_labels, _ = ndimage.label((code_luma > 0.86) & camera)
    edge = camera & ~ndimage.binary_erosion(camera, disk(1))
    on_edge = np.unique(bright_labels[edge])
    paper = ndimage.binary_dilation(np.isin(bright_labels, on_edge[on_edge > 0]), disk(2))
    camera = largest_component(camera & ~paper)
    camera = ndimage.binary_fill_holes(camera)
    zone = ndimage.binary_dilation(camera, disk(4)) & ~paper
    alpha = np.where(zone, np.maximum(raw, camera * np.clip((0.66 - code_luma) / 0.08, 0, 1)), 0)
    alpha = np.maximum(alpha, ndimage.binary_fill_holes(alpha > 0.5))
    return alpha.astype(np.float32)


def box(image: np.ndarray, radius: int) -> np.ndarray:
    return ndimage.uniform_filter(image, size=2 * radius + 1, mode="reflect")


def guided_filter(guide: np.ndarray, source: np.ndarray, radius: int, eps: float) -> np.ndarray:
    mean_guide = box(guide, radius)
    mean_source = box(source, radius)
    covariance = box(guide * source, radius) - mean_guide * mean_source
    variance = box(guide * guide, radius) - mean_guide * mean_guide
    a = covariance / (variance + eps)
    b = mean_source - a * mean_guide
    return box(a, radius) * guide + box(b, radius)


def refine_alpha(alpha_small: np.ndarray, guide_full: np.ndarray) -> np.ndarray:
    height, width = guide_full.shape
    alpha = np.asarray(Image.fromarray(alpha_small).resize((width, height), Image.BILINEAR), dtype=np.float32)
    refined = np.clip(guided_filter(guide_full, alpha, 10, 2e-3), 0, 1)
    # guided-фильтр не должен уводить край дальше ~8 px от маски сети (тень у камеры тоже тёмная)
    solid = alpha > 0.5
    inner = ndimage.binary_erosion(solid, disk(8))
    outer = ndimage.binary_dilation(solid, disk(8))
    refined = np.where(inner, 1.0, np.where(outer, refined, 0.0))
    # чуть поджать край (−1 px), чтобы не оставалось ореола от светлого стола
    refined = ndimage.grey_erosion(refined, size=(3, 3))
    return np.clip((refined - 0.08) / 0.84, 0, 1).astype(np.float32)


def defringe(color: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Цвет полупрозрачного края = цвет ближайшей сплошной части камеры (без светлого стола)."""
    solid = ndimage.binary_erosion(alpha > 0.97, disk(2)).astype(np.float32)
    weight = ndimage.gaussian_filter(solid, 6)
    inner = np.stack([ndimage.gaussian_filter(color[..., c] * solid, 6) for c in range(3)], -1) / np.maximum(weight, 1e-4)[..., None]
    mix = np.clip((alpha - 0.6) / 0.37, 0, 1)[..., None] * (weight[..., None] > 1e-3)
    mix = np.where(weight[..., None] > 1e-3, mix, 1.0)
    return color * mix + inner * (1 - mix)


# ---------- геометрия сцены ----------


def find_horizon(code_luma: np.ndarray) -> tuple[float, float] | None:
    """Линия стены и стола y = a + b·x (в долях высоты/ширины) по кадру 1080."""
    height, width = code_luma.shape
    smooth = ndimage.uniform_filter1d(code_luma, 7, axis=0)
    points = []
    for x in range(8, width - 8, 6):
        column = smooth[:, x]
        below = np.nonzero(column[20 : int(height * 0.7)] < 0.85)[0]
        if not len(below):
            continue
        y = int(below[0]) + 20
        above_window = column[max(y - 40, 0) : y - 6]
        below_window = column[y + 6 : y + 40]
        if len(above_window) < 10 or len(below_window) < 10:
            continue
        above_level, below_level = np.median(above_window), np.median(below_window)
        # над линией — стена (0,89…0,96), а не белая бумага (≈1,0); под ней — стол
        if 0.885 < above_level < 0.962 and below_level < 0.82:
            points.append((x / width, y / height))
    if len(points) < 12:
        return None
    points = np.array(points)
    best, best_count = None, 0
    generator = np.random.default_rng(7)
    for _ in range(300):
        i, j = generator.choice(len(points), 2, replace=False)
        if abs(points[i, 0] - points[j, 0]) < 0.1:
            continue
        slope = (points[j, 1] - points[i, 1]) / (points[j, 0] - points[i, 0])
        intercept = points[i, 1] - slope * points[i, 0]
        residual = np.abs(points[:, 1] - (intercept + slope * points[:, 0]))
        count = int((residual < 0.006).sum())
        if count > best_count:
            best, best_count = (intercept, slope), count
    if best is None:
        return None
    residual = np.abs(points[:, 1] - (best[0] + best[1] * points[:, 0]))
    inliers = points[residual < 0.006]
    slope, intercept = np.polyfit(inliers[:, 0], inliers[:, 1], 1)
    return float(intercept), float(slope)


def shadow_map(code_rgb_small: np.ndarray, raw: np.ndarray, camera: np.ndarray, horizon: tuple[float, float]) -> np.ndarray:
    """Множитель тени со стола (1 — без тени) в разрешении 1/2 от 1080."""
    step = 2
    code = code_rgb_small[::step, ::step]
    height, width = code.shape[:2]
    luma_code = code.mean(-1)
    luma = np.maximum(apple_log_to_linear(luma_code), 1e-4)
    camera_low = camera[::step, ::step] > 0.5
    raw_low = raw[::step, ::step]
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    horizon_y = (horizon[0] + horizon[1] * xx / width) * height
    table = yy > horizon_y + 6
    # чужие предметы: бумага, блокнот (светлые), ручка, кабель, держатель (тёмные и вдали от камеры —
    # настоящая тень так далеко светлее 0,66)
    distance = ndimage.distance_transform_edt(~camera_low)
    near_body = ndimage.binary_dilation(camera_low, disk(3))
    # то, что сеть нашла отдельно от камеры (ручка, блокнот); мягкий край сети, захвативший тень у корпуса, — не в счёт
    found_labels, _ = ndimage.label((raw_low > 0.2) & ~camera_low)
    others = (found_labels > 0) & ~np.isin(found_labels, np.unique(found_labels[near_body]))
    others |= luma_code > 0.84
    others |= (luma_code < 0.66) & (distance > 40)
    # шар держателя и провод так же темны, как глубокая тень у корпуса, но тень примыкает к камере,
    # а они — отдельные пятна
    dark_labels, _ = ndimage.label(luma_code < 0.56)
    attached = np.unique(dark_labels[near_body])
    others |= (dark_labels > 0) & ~np.isin(dark_labels, attached)
    others = ndimage.binary_dilation(others, disk(5))
    valid = table & (distance > 3) & ~others
    # «чистый» стол — гладкая поверхность 2-го порядка по log-яркости; тени отбрасываются итерациями
    log_luma = np.log(luma)
    u, v = xx / width, yy / height
    basis = np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], -1)
    keep = valid.copy()
    for _ in range(4):
        coefficients, *_ = np.linalg.lstsq(basis[keep], log_luma[keep], rcond=None)
        fit = basis @ coefficients
        keep = valid & (log_luma - fit > -0.08)
    ratio = np.minimum(np.exp(log_luma - fit), 1.0)
    # под камерой и на месте чужих предметов — гладкое заполнение из соседнего стола
    known = table & (distance > 1) & ~others
    # мелкие островки «стола» посреди бумаги — это печатный текст, не стол
    island_labels, island_count = ndimage.label(known)
    if island_count:
        island_area = ndimage.sum(known, island_labels, range(1, island_count + 1))
        known &= np.isin(island_labels, np.nonzero(np.asarray(island_area) >= 300)[0] + 1)
    known = known.astype(np.float32)
    weight = ndimage.gaussian_filter(known, 8)
    blurred = ndimage.gaussian_filter(ratio * known, 8) / np.maximum(weight, 1e-4)
    # чужие предметы вдали от камеры — без тени (иначе остаются «призраки» бумаги и держателя)
    filler = np.where((camera_low | (distance < 15)) & (weight > 0.08), blurred, 1.0)
    ratio = np.where(known > 0, ratio, filler)
    # текстура бетона ±5% — не тень: размываем и отсекаем мелкие колебания
    ratio = ndimage.gaussian_filter(ratio, 4)
    shade = np.clip(ratio / 0.94, 0, 1)
    # над линией стола тени нет (мягкий переход)
    shade = 1 - (1 - shade) * np.clip((yy - horizon_y - 4) / 10, 0, 1)
    # тень только рядом с камерой: дальше мягко гасим
    falloff = np.clip(1 - (distance - 30) / 60, 0, 1)
    shade = 1 - (1 - shade) * falloff
    return shade.astype(np.float32)


# ---------- фон ----------


def background(width: int, height: int, horizon: tuple[float, float], pool: tuple[float, float], style: dict) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    u, v = xx / width, yy / height
    horizon_v = horizon[0] + horizon[1] * u
    below = v - horizon_v  # > 0 — пол
    # пол: пятно света под камерой (эллипс в перспективе) + общий уровень
    pool_light = np.exp(-(((u - pool[0]) / 0.62) ** 2 + ((v - pool[1]) / 0.30) ** 2))
    floor = style["floor_base"] + style["floor_pool"] * pool_light
    # стена: темнее кверху, мягкое свечение за камерой
    wall_fade = np.clip(1 + (v - horizon_v) / np.maximum(horizon_v, 0.05), 0, 1) ** 1.6
    glow = np.exp(-(((u - pool[0]) / 0.55) ** 2 + ((v - horizon_v) / 0.16) ** 2))
    wall = style["wall_top"] + (style["wall_horizon"] - style["wall_top"]) * wall_fade + style["wall_glow"] * glow
    # циклорама: стена плавно переходит в пол (изгиб ~6% высоты)
    blend = np.clip(below / 0.06 + 0.5, 0, 1)
    blend = blend * blend * (3 - 2 * blend)
    floor_at_curve = style["floor_base"] + style["floor_pool"] * np.exp(-(((u - pool[0]) / 0.62) ** 2 + ((horizon_v - pool[1]) / 0.30) ** 2))
    curve_light = 1 + 0.25 * np.exp(-((below / 0.03) ** 2))  # лёгкий блик на изгибе
    value = (wall * (1 - blend) + np.maximum(floor, floor_at_curve * 0.9) * blend) * curve_light
    # виньетка по краям кадра
    vignette = 1 - 0.35 * (np.clip(np.hypot((u - 0.5) / 0.75, (v - 0.55) / 0.85), 0, 1) ** 2.2)
    return (value * vignette).astype(np.float32)


def resize_float(image: np.ndarray, width: int, height: int) -> np.ndarray:
    return np.asarray(Image.fromarray(image.astype(np.float32), "F").resize((width, height), Image.BICUBIC), dtype=np.float32)


# ---------- проход по кадрам ----------


def load_code(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255


def analyse(work: Path, names: list[str], smooth: bool = True) -> list[dict]:
    """Первый проход: линия горизонта и точка под камерой на каждом кадре, затем сглаживание по времени."""
    cache = work / "scene.json"
    if smooth and cache.exists():
        stored = json.loads(cache.read_text(encoding="utf-8"))
        if [item["name"] for item in stored] == names:
            return stored
    raw_items = []
    for name in names:
        code = load_code(work / "small" / name)
        luma = code.mean(-1)
        raw = np.asarray(Image.open(work / "masks" / name), dtype=np.float32) / 255
        camera = camera_mask(raw, luma) > 0.5
        rows, cols = np.nonzero(camera)
        height, width = luma.shape
        raw_items.append(
            {
                "name": name,
                "horizon": find_horizon(luma),
                "center": (float(cols.mean() / width), float(rows.mean() / height)),
                "bottom": float(np.percentile(rows, 97) / height),
            }
        )
        print(f"анализ {name}: горизонт {raw_items[-1]['horizon']}", flush=True)
    # пропуски горизонта — интерполяция, потом сглаживание (камера движется плавно)
    count = len(raw_items)
    index = np.arange(count)
    known = np.array([item["horizon"] is not None for item in raw_items])
    params = np.zeros((count, 2))
    sigma = 1.0 if smooth else 0.0
    for k in range(2):
        values = np.array([item["horizon"][k] if item["horizon"] else np.nan for item in raw_items])
        params[:, k] = np.interp(index, index[known], values[known])
        if smooth:
            params[:, k] = ndimage.median_filter(params[:, k], 5, mode="nearest")
            params[:, k] = ndimage.gaussian_filter1d(params[:, k], 2.0, mode="nearest")
    centers = np.array([item["center"] for item in raw_items])
    bottoms = np.array([item["bottom"] for item in raw_items])
    if smooth:
        centers = ndimage.gaussian_filter1d(centers, 3.0 * sigma, axis=0, mode="nearest")
        bottoms = ndimage.gaussian_filter1d(bottoms, 3.0 * sigma, mode="nearest")
    scene = []
    for i, item in enumerate(raw_items):
        # пятно света — чуть ниже центра камеры, между центром и нижним краем
        pool = (float(centers[i, 0]), float(centers[i, 1] * 0.4 + bottoms[i] * 0.6))
        scene.append({"name": item["name"], "horizon": [float(params[i, 0]), float(params[i, 1])], "pool": pool, "detected": item["horizon"] is not None})
    if smooth:
        cache.write_text(json.dumps(scene, ensure_ascii=False, indent=1), encoding="utf-8")
    return scene


def render(work: Path, item: dict, style_name: str, frame_index: int, debug: bool) -> np.ndarray:
    style = STYLES[style_name]
    name = item["name"]
    code_full = load_code(work / "full" / name)
    code_small = load_code(work / "small" / name)
    raw = np.asarray(Image.open(work / "masks" / name), dtype=np.float32) / 255
    horizon = tuple(item["horizon"])

    alpha_small = camera_mask(raw, code_small.mean(-1))
    alpha = refine_alpha(alpha_small, code_full.mean(-1))
    height, width = alpha.shape

    subject = to_scene_linear(code_full)
    subject = defringe(subject, alpha)

    shade_low = shadow_map(code_small, raw, alpha_small, horizon)
    # фон и тень плавные — считаем в 1/4 и растягиваем
    back_low = background(width // 4, height // 4, horizon, tuple(item["pool"]), style)
    shade_quarter = resize_float(shade_low, width // 4, height // 4) ** style["shadow_strength"]
    back_value = resize_float(back_low * shade_quarter, width, height)
    back = np.maximum(back_value, 0)[..., None] * np.array(style["tint"], dtype=np.float32)
    mixed = subject * alpha[..., None] + back * (1 - alpha[..., None])

    display = encode_display(filmic(mixed))
    display = look(display, style)
    # зерно только на фон: камера уже со своим шумом ISO 3072, фон без него выглядел бы «пластиком»
    generator = np.random.default_rng(1000 + frame_index)
    grain = ndimage.gaussian_filter(generator.standard_normal((height, width)).astype(np.float32), 0.7) * style["grain"] * 2.2
    display = display + (grain * (1 - alpha))[..., None]
    display = np.clip(display, 0, 1)

    if debug:
        debug_dir = work / f"debug-{style_name}"
        debug_dir.mkdir(exist_ok=True)
        Image.fromarray((alpha * 255 + 0.5).astype(np.uint8)).resize((540, 960)).save(debug_dir / f"alpha-{name}")
        Image.fromarray((np.clip(shade_low, 0, 1) * 255).astype(np.uint8)).save(debug_dir / f"shade-{name}")
    return display


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--style", default="dark", choices=sorted(STYLES))
    parser.add_argument("--preview", default="")
    args = parser.parse_args()

    names = sorted(path.name for path in (args.work / "full").glob("f*.png"))
    wanted = sorted(int(value) for value in args.preview.split(",") if value)
    if wanted:
        # предпросмотр отдельных кадров — без сглаживания по времени и без кэша
        indices = wanted
        scene = analyse(args.work, [names[i] for i in wanted], smooth=False)
    else:
        indices = list(range(len(names)))
        scene = analyse(args.work, names)
    out_dir = args.work / (f"preview-{args.style}" if wanted else f"out-{args.style}")
    out_dir.mkdir(exist_ok=True)
    for index, item in zip(indices, scene):
        target = out_dir / item["name"]
        if not wanted and target.exists():
            continue
        started = time.time()
        display = render(args.work, item, args.style, index, debug=bool(wanted))
        Image.fromarray((display * 255 + 0.5).astype(np.uint8)).save(target)
        print(f"{item['name']}: {time.time() - started:.1f} с", flush=True)


if __name__ == "__main__":
    main()
