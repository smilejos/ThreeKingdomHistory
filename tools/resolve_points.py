"""開發用：把單元集的縣名解析成 data/geo/<單元集>-points.yaml。

座標參考 CHGIS V6 縣級時間序列點位（本機 raw/ 目錄，不進版控）。
手動修正寫入 <單元集>-points-manual.yaml，重跑時會保留。
han140 另支援原有的內嵌 src: manual 與年代差標記。

用法：python3 -I tools/resolve_points.py [單元集] [--target 起年 迄年]
"""
import argparse
import json
import os
import re
import struct
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DBF = os.path.join(ROOT, 'raw/chgis-cnty/v6_time_cnty_pts_utf_wgs84.dbf')
TARGETS = {'han140': (184, 220), 'xihan2': (2, 2), 'qin': (-221, -207), 'jin281': (280, 282), 'dongjin382': (382, 382), 'nanbei497': (497, 497), 'sui609': (609, 609), 'tang741': (741, 741), 'wudai943': (943, 943), 'beisong1111': (1111, 1111), 'nansong1208': (1208, 1208), 'yuan1330': (1330, 1330), 'ming1582': (1582, 1582), 'qing1820': (1820, 1820), 'roc1911': (1911, 1911)}


def read_dbf(path):
    with open(path, 'rb') as f:
        hdr = f.read(32)
        n = struct.unpack('<I', hdr[4:8])[0]
        hl = struct.unpack('<H', hdr[8:10])[0]
        rl = struct.unpack('<H', hdr[10:12])[0]
        fields = []
        while True:
            b = f.read(32)
            if b[0] == 0x0D:
                break
            fields.append((b[:11].split(b'\0')[0].decode(), b[16]))
        f.seek(hl)
        rows = []
        for _ in range(n):
            r = f.read(rl)
            pos, d = 1, {}
            for name, l in fields:
                d[name] = r[pos:pos + l].decode('utf-8', 'replace').strip()
                pos += l
            rows.append(d)
    return rows


def load_yaml(path):
    # 用 node 的 js-yaml 解析，避免 Python 端額外依賴
    out = subprocess.check_output(
        ['node', '-e', "const y=require('js-yaml');const fs=require('fs');"
         "process.stdout.write(JSON.stringify(y.load(fs.readFileSync(process.argv[1],'utf8'))||{}))", path],
        cwd=ROOT)
    return json.loads(out)


def load_points(path):
    return load_yaml(path).get('points', {}) if os.path.exists(path) else {}


SUFFIXES = ['', '縣', '侯國', '國', '道', '邑']
# CHGIS 的繁體欄位有一些機械轉換的異寫
VARIANTS = [('鉅', '巨'), ('坂', '阪'), ('里', '裏'), ('谿', '溪'), ('嶲', '巂'), ('菑', '淄')]


def alternatives(raw):
    out = []
    for alt in raw.split('|'):
        out.append(alt)
        for a, b in VARIANTS:
            if a in alt:
                out.append(alt.replace(a, b))
    return out


def time_gap(r, target):
    b, e = int(r['BEG_YR']), int(r['END_YR'])
    if b <= target[1] and e >= target[0]:
        return 0
    return min(abs(b - target[1]), abs(e - target[0]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('unit_set', nargs='?', default='han140')
    parser.add_argument('--target', nargs=2, type=int, metavar=('FROM', 'TO'))
    args = parser.parse_args()
    if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', args.unit_set):
        parser.error('單元集名稱限小寫英數及連字號')
    target = args.target or TARGETS.get(args.unit_set)
    if target is None or target[0] > target[1]:
        parser.error('請用 --target 指定有效的起迄年代')
    prefix = os.path.join(ROOT, 'data/geo', args.unit_set)
    out_path = prefix + '-points.yaml'
    legacy = args.unit_set == 'han140'

    rows = read_dbf(DBF)
    by_name = {}
    for r in rows:
        by_name.setdefault(r['NAME_FT'], []).append(r)
    data = load_yaml(prefix + '-units.yaml')
    existing = load_points(out_path) if legacy else {}
    manual = {} if legacy else load_points(prefix + '-points-manual.yaml')
    points, missing, near = {}, [], []
    requested = set()
    for u in data['units']:
        bbox = data['zhou_bbox'][u['zhou']]
        for raw in [u['seat']] + list(u.get('anchors') or []):
            key = f"{u['zhou']}/{raw.split('|')[0]}"
            requested.add(key)
            if key in points or key in manual:
                continue
            if existing.get(key, {}).get('src') == 'manual':
                points[key] = existing[key]
                continue
            cands = []
            for alt in alternatives(raw):
                for s in SUFFIXES:
                    for r in by_name.get(alt + s, []):
                        try:
                            x, y = float(r['X_COOR']), float(r['Y_COOR'])
                        except ValueError:
                            # DBF 以星號表示部分縣治的座標缺值。
                            continue
                        if bbox[0] - 1 <= x <= bbox[2] + 1 and bbox[1] - 1 <= y <= bbox[3] + 1:
                            cands.append(r)
            if not cands:
                missing.append(f"{u['name']}:{raw}")
                continue
            best = min(cands, key=lambda r: time_gap(r, target))
            gap = time_gap(best, target)
            if gap > 80:  # 年代差太大，多半是異代同名，寧缺勿錯
                missing.append(f"{u['name']}:{raw}(年代差{gap})")
                continue
            points[key] = {
                'coord': [round(float(best['X_COOR']), 3), round(float(best['Y_COOR']), 3)],
                'src': f'chgis-v6(年代差{gap})' if legacy and gap else 'chgis-v6',
            }
            if gap and not legacy:
                near.append(f"{u['name']}:{raw}(年代差{gap})")
    if legacy:
        # 舊表已被發布，保留其順序與未被現行單元引用的點位。
        points = {k: v for k, v in {**existing, **points}.items()
                  if k in points or k not in requested}
    with open(out_path, 'w', encoding='utf-8') as f:
        header = '可手動修正；手改請設 src: manual' if legacy else '手動修正請另存至單元集的 -points-manual.yaml'
        f.write(f'# 縣治座標表（由 tools/resolve_points.py 產生，{header}）\n')
        f.write('# 位置參考：CHGIS V6（Harvard / Fudan），座標取至小數三位。\n')
        f.write('points:\n')
        for k, v in points.items():
            f.write(f'  "{k}": {{coord: [{v["coord"][0]}, {v["coord"][1]}], src: "{v["src"]}"}}\n')
    print(f'resolved {len(points)}, missing {len(missing)}')
    print(' '.join(missing))
    if near:
        print('鄰近年代點位：' + ' '.join(near))


if __name__ == '__main__':
    main()
