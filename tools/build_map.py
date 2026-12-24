"""白地図データ content/maps/japan.json を作る。

もとデータ: Natural Earth (https://www.naturalearthdata.com/) ― パブリックドメイン。
  ne_10m_admin_1_states_provinces / ne_10m_rivers_lake_centerlines / ne_10m_lakes / ne_50m_admin_0_countries
使い方:  python tools/build_map.py <Natural Earth の geojson を置いたフォルダ>
一度作れば、アプリの実行時にもとデータは不要（外部通信もしない）。
"""
import json, math, sys
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'content' / 'maps' / 'japan.json'

LON0, LON1, LAT0, LAT1 = 128.4, 149.2, 30.0, 45.8      # 本図の範囲
KY = 60.0
KX = KY * math.cos(math.radians(37))
W, H = round((LON1 - LON0) * KX), round((LAT1 - LAT0) * KY)
# 沖縄は右下の枠（挿入図）に縮小して表示する
INSET = dict(lon0=123.5, lon1=128.5, lat0=24.0, lat1=27.2, scale=1.15)
INSET['w'] = round((INSET['lon1'] - INSET['lon0']) * KX * INSET['scale'])
INSET['h'] = round((INSET['lat1'] - INSET['lat0']) * KY * INSET['scale'])
INSET['x'] = W - INSET['w'] - 8
INSET['y'] = H - INSET['h'] - 8

REGIONS = [
    ('hokkaido', '北海道地方', [1]), ('tohoku', '東北地方', range(2, 8)), ('kanto', '関東地方', range(8, 15)),
    ('chubu', '中部地方', range(15, 24)), ('kinki', '近畿地方', range(24, 31)),
    ('chugoku-shikoku', '中国・四国地方', range(31, 40)), ('kyushu', '九州地方', range(40, 48)),
]
CAPITALS = {1: '札幌市', 2: '青森市', 3: '盛岡市', 4: '仙台市', 5: '秋田市', 6: '山形市', 7: '福島市', 8: '水戸市', 9: '宇都宮市',
            10: '前橋市', 11: 'さいたま市', 12: '千葉市', 13: '東京', 14: '横浜市', 15: '新潟市', 16: '富山市', 17: '金沢市',
            18: '福井市', 19: '甲府市', 20: '長野市', 21: '岐阜市', 22: '静岡市', 23: '名古屋市', 24: '津市', 25: '大津市', 26: '京都市',
            27: '大阪市', 28: '神戸市', 29: '奈良市', 30: '和歌山市', 31: '鳥取市', 32: '松江市', 33: '岡山市', 34: '広島市', 35: '山口市',
            36: '徳島市', 37: '高松市', 38: '松山市', 39: '高知市', 40: '福岡市', 41: '佐賀市', 42: '長崎市', 43: '熊本市', 44: '大分市',
            45: '宮崎市', 46: '鹿児島市', 47: '那覇市'}

def load(name):
    return json.load(open(SRC / f'{name}.geojson', encoding='utf-8'))['features']

def rings(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [r for p in polys for r in p]

def main_xy(lon, lat):
    return ((lon - LON0) * KX, (LAT1 - lat) * KY)

def inset_xy(lon, lat):
    s = INSET['scale']
    return (INSET['x'] + (lon - INSET['lon0']) * KX * s, INSET['y'] + (INSET['lat1'] - lat) * KY * s)

def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2

def simplify(pts, tol):
    """近すぎる点を間引く"""
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= tol:
            out.append(p)
    return out

def path(ring_list, closed=True):
    parts = []
    for pts in ring_list:
        parts.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + ('Z' if closed else ''))
    return ''.join(parts)

def clip(pts, xmin, ymin, xmax, ymax):
    """多角形を長方形で切り取る（Sutherland–Hodgman）"""
    def run(pts, inside, cross):
        out = []
        for i, cur in enumerate(pts):
            prev = pts[i - 1]
            if inside(cur):
                if not inside(prev): out.append(cross(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cross(prev, cur))
        return out
    def cx(x):
        return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))
    def cy(y):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)
    for inside, cross in [(lambda p: p[0] >= xmin, cx(xmin)), (lambda p: p[0] <= xmax, cx(xmax)),
                          (lambda p: p[1] >= ymin, cy(ymin)), (lambda p: p[1] <= ymax, cy(ymax))]:
        if not pts: break
        pts = run(pts, inside, cross)
    return pts

admin = load('ne_10m_admin_1_states_provinces')
shapes, boxes = [], {}
for f in admin:
    p = f['properties']
    if p.get('iso_a2') != 'JP': continue
    code = int(p['iso_3166_2'].split('-')[1])
    out = []
    for r in rings(f['geometry']):
        lons = [c[0] for c in r]; lats = [c[1] for c in r]
        clon, clat = sum(lons) / len(lons), sum(lats) / len(lats)
        if code == 47:
            if not (INSET['lon0'] < clon < INSET['lon1'] and INSET['lat0'] < clat < INSET['lat1']): continue
            pts = [inset_xy(*c[:2]) for c in r]
        else:
            if clat < LAT0 or clon > 142.5 and clat < 34: continue   # 奄美・小笠原などは省略
            pts = [main_xy(*c[:2]) for c in r]
        if area(pts) < 2.0: continue                                  # ごく小さな島は省略
        out.append(simplify(pts, 0.6))
    out.sort(key=area, reverse=True)
    main = out[0]
    xs = [q[0] for q in main]; ys = [q[1] for q in main]
    boxes[code] = (min(xs), min(ys), max(xs), max(ys))
    region = next(r[0] for r in REGIONS if code in r[2])
    shapes.append(dict(id=f'JP-{code:02d}', name=p['name_ja'], region=region, capital=CAPITALS[code],
                       d=path(out), c=[round((boxes[code][0] + boxes[code][2]) / 2, 1), round((boxes[code][1] + boxes[code][3]) / 2, 1)]))

# 北方領土（択捉島・国後島・色丹島・歯舞群島）は、もとデータでは別扱いなので北海道に加える
extra = []
for f in admin:
    if f['properties'].get('iso_a2') != 'RU': continue
    for r in rings(f['geometry']):
        lons = [c[0] for c in r]; lats = [c[1] for c in r]
        clon, clat = sum(lons) / len(lons), sum(lats) / len(lats)
        if 145.3 < clon < 149.0 and 43.3 < clat < 45.6 and max(lons) < 149.1:
            pts = [main_xy(*c[:2]) for c in r]
            if area(pts) >= 2.0: extra.append(simplify(pts, 0.6))
hk = next(s for s in shapes if s['id'] == 'JP-01')
hk['d'] += path(extra)
shapes.sort(key=lambda s: s['id'])

# 周辺の国（背景）
context = []
for f in load('ne_50m_admin_0_countries'):
    if f['properties'].get('ISO_A2') == 'JP' or f['properties'].get('ADM0_A3') == 'JPN': continue
    for r in rings(f['geometry']):
        lons = [c[0] for c in r]; lats = [c[1] for c in r]
        if max(lons) < LON0 or min(lons) > LON1 or max(lats) < LAT0 or min(lats) > LAT1: continue
        if 145.3 < sum(lons) / len(lons) < 149.0 and 43.3 < sum(lats) / len(lats) < 45.6: continue  # 北方領土は上で追加済み
        pts = clip([main_xy(*c[:2]) for c in r], 0, 0, W, H)
        if len(pts) >= 3 and area(pts) >= 4: context.append(simplify(pts, 1.0))

# 川と湖（もとデータにあるものだけ。そのほかの川は japan-features.json に模式的に描く）
def line_d(f):
    g = f['geometry']
    lines = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    return [[[round(c[0], 3), round(c[1], 3)] for c in l][::2] + [[round(l[-1][0], 3), round(l[-1][1], 3)]] for l in lines]
rivers = {}
for f in load('ne_10m_rivers_lake_centerlines'):
    if f['properties'].get('name') in ('Ishikari', 'Tone', 'Mogami') and f['geometry']:
        rivers.setdefault(f['properties']['name'].lower(), []).extend(line_d(f))
lakes = []
for f in load('ne_10m_lakes'):
    if f['properties'].get('name') == 'Biwa Ko':
        lakes += [simplify([main_xy(*c[:2]) for c in r], 0.5) for r in rings(f['geometry'])[:1]]

def view(codes, pad=14):
    b = [boxes[c] for c in codes]
    x0, y0 = min(v[0] for v in b) - pad, min(v[1] for v in b) - pad
    x1, y1 = max(v[2] for v in b) + pad, max(v[3] for v in b) + pad
    return [round(max(0, x0)), round(max(0, y0)), round(min(W, x1) - max(0, x0)), round(min(H, y1) - max(0, y0))]

views = {'all': dict(title='日本全体', box=[0, 0, W, H])}
for rid, title, codes in REGIONS:
    views[rid] = dict(title=title, box=view([c for c in codes if c != 47]))
hb = views['hokkaido']['box']; views['hokkaido']['box'] = [hb[0], 0, W - hb[0], hb[3] + hb[1]]   # 北方領土まで入れる
views['honshu-west'] = dict(title='西日本', box=view(list(range(24, 47))))
views['honshu-east'] = dict(title='東日本', box=view(list(range(1, 24))))
views['honshu-center'] = dict(title='本州中央部', box=view(list(range(8, 31))))

data = dict(
    schemaVersion=1, id='japan', title='日本', features='maps/japan-features.json',
    source='Natural Earth（パブリックドメイン）をもとに作成。小さな島などは省略しています。',
    size=[W, H],
    proj=dict(lon0=LON0, lat1=LAT1, kx=round(KX, 4), ky=KY),
    inset=dict(box=[INSET['x'], INSET['y'], INSET['w'], INSET['h']], lon0=INSET['lon0'], lat1=INSET['lat1'],
               kx=round(KX * INSET['scale'], 4), ky=KY * INSET['scale'], latMax=LAT0),
    regions=[dict(id=r[0], title=r[1]) for r in REGIONS],
    views=views, shapes=shapes, context=path(context), lakes=path(lakes), rivers=rivers,
)
OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(shapes)} 都道府県, size {W}x{H}, 北方領土の島 {len(extra)}, 背景 {len(context)}')
for k, v in views.items(): print(' ', k, v['box'])
