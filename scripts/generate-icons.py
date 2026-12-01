"""Rasterize the existing tabi torii mark without image-library dependencies."""
from pathlib import Path
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parent.parent / 'icons'
BACKGROUND = (40, 99, 79)
PAPER = (245, 247, 244)
SUN = (223, 130, 93)
SEGMENTS = [(9, 17, 31, 17), (13, 13, 13, 33), (27, 13, 27, 33), (9, 32, 17, 32), (23, 32, 31, 32)]
roof = []
for i in range(17):
    t = i / 16
    roof.append(((1-t)**3*7 + 3*(1-t)**2*t*15 + 3*(1-t)*t*t*25 + t**3*33,
                 (1-t)**3*10 + 3*(1-t)**2*t*12 + 3*(1-t)*t*t*12 + t**3*10))
SEGMENTS += [(*a, *b) for a, b in zip(roof, roof[1:])]


def near_line(x, y, line):
    ax, ay, bx, by = line
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy)))
    return (x-ax-t*dx)**2 + (y-ay-t*dy)**2 <= 1.5**2


def render(size, square=False):
    raw = bytearray()
    for row in range(size):
        raw.append(0)
        for column in range(size):
            samples = []
            for sy in (.25, .75):
                for sx in (.25, .75):
                    px, py = (column+sx)*512/size, (row+sy)*512/size
                    if not square:
                        dx, dy = max(104-px, 0, px-408), max(104-py, 0, py-408)
                        if dx*dx + dy*dy > 104**2:
                            samples.append((0, 0, 0, 0))
                            continue
                    x, y = (px-64)/9.6, (py-56)/9.6
                    color = SUN if (x-20)**2+(y-6)**2 <= 9 else PAPER if any(near_line(x, y, line) for line in SEGMENTS) else BACKGROUND
                    samples.append((*color, 255))
            alpha = sum(sample[3] for sample in samples)
            raw.extend([round(sum(sample[channel]*sample[3] for sample in samples)/alpha) if alpha else 0 for channel in range(3)] + [alpha//4])
    def chunk(name, data):
        return struct.pack('!I', len(data)) + name + data + struct.pack('!I', zlib.crc32(name+data))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


ROOT.mkdir(exist_ok=True)
svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="104" fill="#28634f"/><g transform="translate(64 56) scale(9.6)" fill="none" stroke="#f5f7f4" stroke-width="3" stroke-linecap="round"><path d="M7 10C15 12 25 12 33 10M9 17H31M13 13V33M27 13V33M9 32H17M23 32H31"/><circle cx="20" cy="6" r="3" stroke="none" fill="#df825d"/></g></svg>\n'
(ROOT / 'icon.svg').write_text(svg)
for filename, size, square in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('maskable-512.png', 512, True), ('apple-touch-icon.png', 180, True)]:
    (ROOT / filename).write_bytes(render(size, square))
    print(filename, size)
