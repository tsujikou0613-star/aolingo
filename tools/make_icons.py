"""アプリアイコン(PNG)を生成する。外部ライブラリ不要。  使い方: python tools/make_icons.py"""
import struct
import zlib
from pathlib import Path

BLUE, WHITE, YELLOW = (29, 111, 242), (255, 255, 255), (255, 184, 31)
# 512px基準の「にっこり ao」（icons/icon.svg と同じ形）: a＝輪＋縦棒、o＝輪、下に笑った口
STROKE = 20
RINGS = [((165, 222), 58), ((347, 222), 58)]
STEM = ((243, 164), (243, 280))
SMILE_Q = ((170, 356), (256, 426), (342, 356))  # 2次ベジェ曲線


def _smile_points(n=24):
    (x0, y0), (x1, y1), (x2, y2) = SMILE_Q
    return [((1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2,
             (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2) for t in (i / n for i in range(n + 1))]


SMILE = list(zip(_smile_points(), _smile_points()[1:]))


def seg_dist(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2) ** 0.5


def in_round_rect(x, y, r):
    cx = min(max(x, r), 512 - r)
    cy = min(max(y, r), 512 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def sample(x, y, maskable):
    """512px座標系での色。maskableは余白を広げ、背景を全面に塗る。"""
    if maskable:
        gx, gy = 256 + (x - 256) / 0.72, 256 + (y - 256) / 0.72
    else:
        if not in_round_rect(x, y, 112):
            return None
        gx, gy = x, y
    if any(seg_dist(gx, gy, a, b) <= STROKE for a, b in SMILE):
        return YELLOW
    if any(abs(((gx - cx) ** 2 + (gy - cy) ** 2) ** 0.5 - r) <= STROKE for (cx, cy), r in RINGS):
        return WHITE
    if seg_dist(gx, gy, *STEM) <= STROKE:
        return WHITE
    return BLUE


def render(size, maskable):
    ss = 3  # アンチエイリアス用のサンプル数
    rows = bytearray()
    for py in range(size):
        rows.append(0)
        for px in range(size):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    c = sample((px + (sx + .5) / ss) * 512 / size, (py + (sy + .5) / ss) * 512 / size, maskable)
                    if c:
                        r, g, b, a = r + c[0], g + c[1], b + c[2], a + 1
            n = ss * ss
            rows += bytes((r // a, g // a, b // a, 255 * a // n) if a else (0, 0, 0, 0))
    return rows


def png(size, data):
    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(data), 9)) + chunk(b'IEND', b''))


def main():
    out = Path(__file__).resolve().parent.parent / 'icons'
    out.mkdir(exist_ok=True)
    for name, size, maskable in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True)]:
        (out / name).write_bytes(png(size, render(size, maskable)))
        print('wrote', name)


if __name__ == '__main__':
    main()
