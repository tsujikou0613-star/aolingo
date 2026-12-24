"""「都道府県マスター」の問題ファイルを、白地図データ(content/maps/japan.json)から自動で作る。

  ・都道府県の位置を地図タップで答える問題（47問）
  ・県名と県庁所在地名が異なる県について、色のついた県の県庁所在地を選ぶ問題（18問）
使い方: python tools/build_prefecture_pack.py   （先に tools/build_map.py で地図を作っておく）
"""
import json, random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = json.loads((ROOT / 'content/maps/japan.json').read_text(encoding='utf-8'))
UNIT_ID = 'jhs-map-prefectures'
MAP_PATH = 'maps/japan.json'

# 位置の手がかり（解説に使う）
HINT = {
    1: '日本のいちばん北にあり、面積が最も大きい都道府県です', 2: '本州のいちばん北にあり、津軽海峡をはさんで北海道と向かい合っています',
    3: '東北地方の太平洋側にあり、面積は北海道に次いで大きい県です', 4: '東北地方の太平洋側にあり、仙台平野が広がっています',
    5: '東北地方の日本海側にあり、男鹿半島が突き出ています', 6: '東北地方の日本海側にあり、最上川が流れています',
    7: '東北地方のいちばん南にあり、関東地方と接しています', 8: '関東地方の北東部にあり、太平洋に面しています',
    9: '関東地方の北部にあり、海に面していない内陸県です', 10: '関東地方の北西部にあり、海に面していない内陸県です',
    11: '関東地方の中央部にあり、東京都の北にある内陸県です', 12: '房総半島を中心とし、太平洋と東京湾に面しています',
    13: '関東地方の南部にあり、東京湾に面した日本の首都です', 14: '関東地方の南西部にあり、東京都の南にあります',
    15: '中部地方の日本海側に細長くのび、越後平野が広がっています', 16: '北陸にあり、富山湾に面しています',
    17: '北陸にあり、能登半島が日本海に突き出ています', 18: '北陸のいちばん西にあり、若狭湾に面しています',
    19: '中央高地にある内陸県で、富士山の北側にあります', 20: '中央高地にある内陸県で、8つの県と接しています',
    21: '中部地方の内陸県で、愛知県の北にあります', 22: '東海にあり、太平洋に面して東西に長い県です',
    23: '東海にあり、知多半島と渥美半島が海に突き出ています', 24: '紀伊半島の東側にあり、伊勢湾に面しています',
    25: '近畿地方の内陸県で、中央に琵琶湖があります', 26: '南北に細長く、北部は日本海に面しています',
    27: '大阪湾に面し、面積は小さいものの人口が多い府です', 28: '近畿地方の西部にあり、日本海と瀬戸内海の両方に面しています',
    29: '紀伊半島の中央にあり、海に面していない内陸県です', 30: '紀伊半島の南西部にあり、太平洋に面しています',
    31: '中国地方の日本海側（山陰）の東側にあります', 32: '中国地方の日本海側（山陰）の西側にあり、鳥取県の西にあります',
    33: '中国地方の瀬戸内海側（山陽）の東側にあります', 34: '中国地方の瀬戸内海側（山陽）にあり、岡山県の西にあります',
    35: '本州のいちばん西にあり、関門海峡をはさんで九州と向かい合っています', 36: '四国の東部にあり、淡路島を通って兵庫県と結ばれています',
    37: '四国の北東部にあり、面積が最も小さい都道府県です', 38: '四国の北西部にあり、瀬戸内海に面しています',
    39: '四国の南部にあり、太平洋に面して弓なりに広がっています', 40: '九州の北部にあり、関門海峡をはさんで本州と向かい合っています',
    41: '九州の北西部にあり、福岡県と長崎県の間にあります', 42: '九州の西のはしにあり、島や半島が多い県です',
    43: '九州の中央部の西側にあり、阿蘇山があります', 44: '九州の北東部にあり、瀬戸内海に面しています',
    45: '九州の南東部にあり、太平洋に面しています', 46: '九州本土のいちばん南にあり、薩摩半島と大隅半島があります',
    47: '九州の南西の海上にあり、多くの島からなる県です',
}
# 県名と県庁所在地名が異なる都道府県
DIFFERENT = [1, 3, 4, 8, 9, 10, 11, 14, 17, 19, 23, 24, 25, 28, 32, 37, 38, 47]

regions = {r['id']: r['title'] for r in MAP['regions']}
theme_of = {rid: f't{i}' for i, rid in enumerate(regions, 1)}
shapes = {int(s['id'][3:]): s for s in MAP['shapes']}
rng = random.Random(20260101)

def capital_text(code):
    s = shapes[code]
    return '都庁は新宿区にあります。' if code == 13 else f"{'道' if code == 1 else '府' if code in (26, 27) else '県'}庁所在地は{s['capital']}です。"

questions = []
for code, s in shapes.items():
    rid = s['region']
    expl = f"{s['name']}は、{HINT[code]}。{capital_text(code)}"
    if code == 47:   # 沖縄県は地図の枠内に小さく示されるので、タップではなく選択にする
        questions.append(dict(
            id=f'p{code:02d}', theme=theme_of[rid], type='choice', difficulty=1,
            prompt='地図の右下の枠の中に示されている、色のついた県はどこですか。（実際には九州の南西の海上にあります）',
            material=dict(kind='map', map=MAP_PATH, view='all', shade={s['id']: 'hi'}, alt='日本全体の地図。右下の枠内の島に色がついている'),
            choices=[dict(text='沖縄県'), dict(text='鹿児島県', why='鹿児島県は九州本土のいちばん南にあります。'),
                     dict(text='長崎県', why='長崎県は九州の西のはしにあります。'), dict(text='高知県', why='高知県は四国の南部にあります。')],
            answer=0, explanation=expl, tags=['都道府県', '位置']))
    else:
        questions.append(dict(
            id=f'p{code:02d}', theme=theme_of[rid], type='map-tap', difficulty=1,
            prompt=f"{s['name']}をタップしましょう。",
            material=dict(kind='map', map=MAP_PATH, view='honshu-east' if code == 1 else rid),
            pick='shape', answer=s['id'], answerText=s['name'], explanation=expl, tags=['都道府県', '位置']))

for code in DIFFERENT:
    s = shapes[code]
    rid = s['region']
    same = [c for c, x in shapes.items() if x['region'] == rid and c not in (code, 13)]
    others = [c for c in DIFFERENT if c != code and c not in same]
    pool = rng.sample(same, min(3, len(same)))
    while len(pool) < 3:
        c = rng.choice(others)
        if c not in pool: pool.append(c)
    kind = '道' if code == 1 else '県'
    questions.append(dict(
        id=f'c{code:02d}', theme=theme_of[rid], type='choice', difficulty=2,
        prompt=f'地図で色のついた都道府県の、{kind}庁所在地はどこですか。',
        material=dict(kind='map', map=MAP_PATH, view='all' if code == 47 else 'honshu-east' if code == 1 else rid, shade={s['id']: 'hi'},
                      alt=f"{regions[rid]}の地図。1つの都道府県に色がついている"),
        choices=[dict(text=s['capital'])] + [dict(text=shapes[c]['capital'], why=f"{shapes[c]['capital']}は{shapes[c]['name']}の県庁所在地です。".replace('北海道の県庁', '北海道の道庁')) for c in pool],
        answer=0,
        explanation=f"色のついているのは{s['name']}です。{s['name']}は、{HINT[code]}。{capital_text(code)}県名と県庁所在地名が異なる県は、テストでよく問われます。".replace('。県名と', '。都道府県名と') ,
        tags=['都道府県', '県庁所在地']))

pack = dict(schemaVersion=1, unitId=UNIT_ID,
            source='Aolingoオリジナル問題（tools/build_prefecture_pack.py が地図データから自動生成。地図は Natural Earth をもとに作成）',
            questions=questions)
out = ROOT / 'content' / 'questions' / f'{UNIT_ID}.json'
out.write_text(json.dumps(pack, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(out.name, len(questions), '問')
