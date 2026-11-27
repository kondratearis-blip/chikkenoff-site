"""Шаг 1: маска предмета на каждом кадре (ISNet через rembg, ONNX на CPU).

Сохраняет «сырую» альфу нейросети без постобработки — выбор камеры среди других предметов
(ручка, кабель, бумага) и сглаживание делает composite.py, чтобы правки не требовали нового прогона.

Запуск:
  uv run --no-project --python 3.12 --with "rembg[cpu]" --with pillow --with numpy python -I segment.py <папка кадров> <папка масок> [номер ...]
Уже готовые маски пропускаются — прогон можно прервать и продолжить.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

from PIL import Image


def main() -> None:
    frames_dir, masks_dir = Path(sys.argv[1]), Path(sys.argv[2])
    only = {int(value) for value in sys.argv[3:]}
    masks_dir.mkdir(parents=True, exist_ok=True)

    from rembg import new_session, remove

    session = new_session("isnet-general-use")
    frames = sorted(frames_dir.glob("f*.png"))
    for frame in frames:
        number = int(frame.stem[1:])
        target = masks_dir / frame.name
        if (only and number not in only) or target.exists():
            continue
        started = time.time()
        image = Image.open(frame).convert("RGB")
        mask = remove(image, session=session, only_mask=True, post_process_mask=False)
        mask.save(target)
        print(f"{frame.name}: {time.time() - started:.1f} с", flush=True)


if __name__ == "__main__":
    main()
