"""開發用：把 han140-units.yaml 中的縣名解析成座標，輸出 data/geo/han140-points.yaml。

座標參考 CHGIS V6 縣級時間序列點位（本機 raw/ 目錄，不進版控）。
產出的座標表是「我們的資料」，可手動修正；手動修正過的條目請把 src 改成 manual，
重新執行本工具時不會覆蓋 src: manual 的條目。

用法： python3 -I tools/resolve_points.py
"""
import json, os, re, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DBF = os.path.join(ROOT, 'raw/chgis-cnty/v6_time_cnty_pts_utf_wgs84.dbf')
UNITS = os.path.join(ROOT, 'data/geo/han140-units.yaml')
OUT = os.path.join(ROOT, 'data/geo/han140-points.yaml')
TARGET = (184, 220)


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


def load_units():
    # 用 node 的 js-yaml 解析，避免 Python 端額外依賴
    import subprocess
    out = subprocess.check_output(
        ['node', '-e', "const y=require('js-yaml');const fs=require('fs');"
         "process.stdout.write(JSON.stringify(y.load(fs.readFileSync(process.argv[1],'utf8'))))", UNITS],
        cwd=ROOT)
    return json.loads(out)


def load_existing():
    if not os.path.exists(OUT):
        return {}
    import subprocess
    out = subprocess.check_output(
        ['node', '-e', "const y=require('js-yaml');const fs=require('fs');"
         "process.stdout.write(JSON.stringify(y.load(fs.readFileSync(process.argv[1],'utf8'))||{}))", OUT],
        cwd=ROOT)
    return json.loads(out).get('points', {})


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


def time_gap(r):
    b, e = int(r['BEG_YR']), int(r['END_YR'])
    if b <= TARGET[1] and e >= TARGET[0]:
        return 0
    return min(abs(b - TARGET[1]), abs(e - TARGET[0]))


def main():
    rows = read_dbf(DBF)
    by_name = {}
    for r in rows:
        by_name.setdefault(r['NAME_FT'], []).append(r)
    data = load_units()
    existing = load_existing()
    points, missing = {}, []
    for u in data['units']:
        bbox = data['zhou_bbox'][u['zhou']]
        for raw in [u['seat']] + list(u.get('anchors') or []):
            key = f"{u['zhou']}/{raw.split('|')[0]}"
            if key in points:
                continue
            if existing.get(key, {}).get('src') == 'manual':
                points[key] = existing[key]
                continue
            cands = []
            for alt in alternatives(raw):
                for s in SUFFIXES:
                    for r in by_name.get(alt + s, []):
                        x, y = float(r['X_COOR']), float(r['Y_COOR'])
                        if bbox[0] - 1 <= x <= bbox[2] + 1 and bbox[1] - 1 <= y <= bbox[3] + 1:
                            cands.append(r)
            if not cands:
                missing.append(f"{u['name']}:{raw}")
                continue
            best = min(cands, key=time_gap)
            gap = time_gap(best)
            if gap > 80:  # 年代差太大，多半是異代同名，寧缺勿錯
                missing.append(f"{u['name']}:{raw}(年代差{gap})")
                continue
            points[key] = {
                'coord': [round(float(best['X_COOR']), 3), round(float(best['Y_COOR']), 3)],
                'src': 'chgis-v6' if gap == 0 else f'chgis-v6(年代差{gap})',
                'loc': best['PRES_LOC'][:40],
            }
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('# 縣治座標表（由 tools/resolve_points.py 產生，可手動修正；手改請設 src: manual）\n')
        f.write('# 位置參考：CHGIS V6（Harvard / Fudan），座標取至小數三位。\n')
        f.write('points:\n')
        for k, v in points.items():
            loc = v.get('loc', '').replace('"', '')
            f.write(f'  "{k}": {{coord: [{v["coord"][0]}, {v["coord"][1]}], src: "{v["src"]}", loc: "{loc}"}}\n')
    print(f'resolved {len(points)}, missing {len(missing)}')
    print(' '.join(missing))


if __name__ == '__main__':
    main()
