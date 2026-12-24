"""世界の白地図データ content/maps/world.json を作る。

もとデータ: Natural Earth (https://www.naturalearthdata.com/) ― パブリックドメイン。 ne_50m_admin_0_countries
使い方:  python tools/build_world_map.py <Natural Earth の geojson を置いたフォルダ>
太平洋を中心にしたミラー図法。国境はもとデータ（現在の国境）のまま。北方領土は日本にふくめる。
"""
import json, math, sys
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'content' / 'maps' / 'world.json'

LON0 = -30.0                 # 左はし（大西洋で切る）。これより西の経度は +360 して右側へ
LON_W = 380.0                # グリーンランドが右はしで切れないよう、少し広くとる
LAT1, LAT0 = 84.0, -80.0
K = 3.0                      # 赤道での 1度あたりの長さ


def miller(lat):
    return math.degrees(1.25 * math.log(math.tan(math.pi / 4 + 0.4 * math.radians(lat))))


Y_TOP = miller(LAT1)
W, H = round(LON_W * K), round((Y_TOP - miller(LAT0)) * K)


def xy(lon, lat):
    lat = max(LAT0, min(LAT1, lat))
    return ((lon - LON0) * K, (Y_TOP - miller(lat)) * K)


REGIONS = [('asia', 'アジア州'), ('europe', 'ヨーロッパ州'), ('africa', 'アフリカ州'), ('north-america', '北アメリカ州'),
           ('south-america', '南アメリカ州'), ('oceania', 'オセアニア州'), ('antarctica', '南極大陸')]
CONTINENT = {'Asia': 'asia', 'Europe': 'europe', 'Africa': 'africa', 'North America': 'north-america',
             'South America': 'south-america', 'Oceania': 'oceania', 'Antarctica': 'antarctica'}
# 教科書でふつうに使う呼び名
NAMES = {'CHN': '中国', 'KOR': '韓国', 'PRK': '北朝鮮', 'USA': 'アメリカ', 'GBR': 'イギリス', 'RUS': 'ロシア', 'ZAF': '南アフリカ共和国',
         'ARE': 'アラブ首長国連邦', 'COD': 'コンゴ民主共和国', 'COG': 'コンゴ共和国', 'CIV': 'コートジボワール', 'TWN': '台湾',
         'ATA': '南極大陸', 'VNM': 'ベトナム', 'LAO': 'ラオス', 'IRN': 'イラン', 'SYR': 'シリア', 'NLD': 'オランダ', 'TUR': 'トルコ',
         'CZE': 'チェコ', 'DOM': 'ドミニカ共和国', 'CAF': '中央アフリカ', 'PNG': 'パプアニューギニア', 'NZL': 'ニュージーランド',
         'SAU': 'サウジアラビア', 'DEU': 'ドイツ', 'FRA': 'フランス', 'ITA': 'イタリア', 'ESP': 'スペイン', 'IND': 'インド', 'BRA': 'ブラジル',
         'AUS': 'オーストラリア', 'CAN': 'カナダ', 'MEX': 'メキシコ', 'EGY': 'エジプト', 'JPN': '日本', 'MMR': 'ミャンマー', 'TZA': 'タンザニア',
         'THA': 'タイ', 'MLI': 'マリ', 'MNG': 'モンゴル', 'KOS': 'コソボ'}
MERGE = {'SOL': 'SOM', 'CYN': 'CYP', 'KAS': 'IND', 'SAH': 'SAH'}
# 州の区分を教科書に合わせる（もとデータの大陸区分とちがうもの）
REGION_FIX = {'RUS': 'europe', 'TUR': 'asia', 'CYP': 'asia', 'GEO': 'asia', 'ARM': 'asia', 'AZE': 'asia', 'KAZ': 'asia'}


def rings(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [p[0] for p in polys]          # 外周だけ（国の中の穴は別の国の形で上書きされる）


def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2


def simplify(pts, tol):
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= tol:
            out.append(p)
    return out


def path(ring_list):
    return ''.join('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + 'Z' for pts in ring_list)


countries = {}
for f in json.load(open(SRC / 'ne_50m_admin_0_countries.geojson', encoding='utf-8'))['features']:
    p = f['properties']
    code = MERGE.get(p['ADM0_A3'], p['ADM0_A3'])
    cont = CONTINENT.get(p['CONTINENT'])
    c = countries.setdefault(code, dict(rings=[], name=None, region=None))
    if p['ADM0_A3'] == code:
        c['name'] = NAMES.get(code, p.get('NAME_JA') or p['NAME'])
        c['region'] = REGION_FIX.get(code, cont)
    for r in rings(f['geometry']):
        lons = [q[0] for q in r]; lats = [q[1] for q in r]
        clon, clat = sum(lons) / len(lons), sum(lats) / len(lats)
        target = code
        if code == 'RUS' and 145.3 < clon < 149.0 and 43.3 < clat < 45.6:
            target = 'JPN'                # 北方領土
        shift = 360 if clon < LON0 else 0
        pts = [xy(q[0] + shift, q[1]) for q in r]
        countries.setdefault(target, dict(rings=[], name=None, region=None))['rings'].append(pts)

shapes = []
for code, c in countries.items():
    if not c['region'] or not c['rings']:
        continue                          # 外洋の小島など
    rs = sorted(c['rings'], key=area, reverse=True)
    keep = [simplify(r, 0.9) for i, r in enumerate(rs) if i == 0 or area(r) >= 1.2]
    keep = [r for r in keep if len(r) >= 3]
    if not keep:
        continue
    # 名前を出す位置：いちばん大きい陸地のまん中
    main = keep[0]
    xs = [q[0] for q in main]; ys = [q[1] for q in main]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    shapes.append(dict(id=code, name=c['name'], region=c['region'], d=path(keep), c=[round(cx, 1), round(cy, 1)],
                       a=round(area(main))))
shapes.sort(key=lambda s: -s['a'])       # 大きい国を先に描き、小さい国を上に重ねる（タップしやすくする）


def box(lon_a, lon_b, lat_a, lat_b):
    """経度（西→東。西経は負、-30より西は自動で右側へ）と緯度（南→北）から表示範囲を作る"""
    fix = lambda lon: lon + 360 if lon < LON0 else lon
    x0, y0 = xy(fix(lon_a), lat_b)
    x1, y1 = xy(fix(lon_b), lat_a)
    return [round(x0), round(y0), round(x1 - x0), round(y1 - y0)]


views = {
    'all': dict(title='世界全体', box=[0, 0, W, H]),
    'asia': dict(title='アジア州', box=box(25, 150, -12, 56)),
    'east-asia': dict(title='東アジア', box=box(95, 150, 17, 55)),
    'southeast-asia': dict(title='東南アジア', box=box(90, 142, -12, 29)),
    'south-asia': dict(title='南アジア', box=box(58, 100, 4, 38)),
    'west-asia': dict(title='西アジア・中央アジア', box=box(24, 90, 10, 52)),
    'europe': dict(title='ヨーロッパ州', box=box(-25, 45, 34, 72)),
    'africa': dict(title='アフリカ州', box=box(-22, 55, -37, 39)),
    'north-america': dict(title='北アメリカ州', box=box(-170, -50, 5, 75)),
    'usa': dict(title='アメリカ', box=box(-128, -64, 22, 52)),
    'south-america': dict(title='南アメリカ州', box=box(-88, -32, -57, 15)),
    'oceania': dict(title='オセアニア州', box=box(108, 184, -50, 6)),
    'japan-around': dict(title='日本とそのまわり', box=box(118, 158, 17, 49)),
    'eurasia': dict(title='ユーラシア大陸', box=box(-15, 150, 0, 75)),
    'atlantic': dict(title='ヨーロッパ・アフリカと大西洋', box=box(-30, 60, -37, 72)),
}

data = dict(
    schemaVersion=1, id='world', title='世界', features='maps/world-features.json', shapeLabel='国',
    source='Natural Earth（パブリックドメイン）をもとに作成。国境は現在のもの。小さな島などは省略しています。',
    size=[W, H],
    proj=dict(type='miller', lon0=LON0, lat1=LAT1, latMin=LAT0, kx=K, ky=K, yTop=round(Y_TOP, 4)),
    regions=[dict(id=r[0], title=r[1]) for r in REGIONS],
    views=views, shapes=[{k: v for k, v in s.items() if k != 'a'} for s in shapes],
)
OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(shapes)} か国・地域, size {W}x{H}')
for k, v in views.items(): print(' ', k, v['box'])
print(' '.join(f"{s['id']}:{s['name']}" for s in sorted(shapes, key=lambda s: s['id'])))
