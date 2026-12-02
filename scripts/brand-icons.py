"""Generate DARB's original raster app mark with the Python standard library."""

from pathlib import Path
import shutil
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
RED = (214, 40, 57, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)


def rounded(x, y, left, top, right, bottom, radius):
    cx = min(max(x, left + radius), right - radius)
    cy = min(max(y, top + radius), bottom - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2


def pixel(x, y, adaptive):
    background = CLEAR if adaptive else RED
    body = rounded(x, y, 29, 26, 71, 69, 8)
    foot = y < 75 and (34 < x < 43 or 57 < x < 66) and y > 65
    if not (body or foot):
        return background
    window = rounded(x, y, 34, 32, 66, 50, 3)
    lights = min((x - 39) ** 2, (x - 61) ** 2) + (y - 59) ** 2 < 2.4 ** 2
    return background if window or lights else WHITE


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def draw(path, size, adaptive=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = b"".join(b"\x00" + bytes(
        channel for x in range(size) for channel in pixel((x + 0.5) * 100 / size, (y + 0.5) * 100 / size, adaptive)
    ) for y in range(size))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


draw(ROOT / "apps/mobile/assets/icon.png", 1024)
draw(ROOT / "apps/mobile/assets/adaptive.png", 1024, adaptive=True)
draw(ROOT / "apps/web/public/icon.png", 192)
for app in ("operator", "admin"):
    target = ROOT / f"apps/{app}/public/icon.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "apps/web/public/icon.png", target)
