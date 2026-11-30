/**
 * 單元集（郡界）共用工具：一個朝代一套單元集，檔案都以單元集名稱開頭：
 *   data/geo/<單元集>-units.yaml          郡國單元＋地圖設定（map:）
 *   data/geo/<單元集>-points.yaml         縣治座標（工具產生）
 *   data/geo/<單元集>-points-manual.yaml  手動補的縣治座標（選填，優先）
 *   data/geo/<單元集>-decor.yaml          插畫裝飾（山、民族、海、河名）
 * 產出：public/data/geo/<單元集>.json、<單元集>-base.json、<單元集>-relief*.{jpg,json}
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { UnitSetMap, type UnitSetMapT } from '../src/data/schema';

export const ROOT = path.resolve(import.meta.dirname, '..');
const GEO = path.join(ROOT, 'data/geo');

/** 所有單元集名稱（依 data/geo/*-units.yaml） */
export function unitSetIds(): string[] {
  return fs.readdirSync(GEO).filter((f) => f.endsWith('-units.yaml')).map((f) => f.slice(0, -'-units.yaml'.length)).sort();
}

/** 命令列指定的單元集（未指定 = 全部） */
export function unitSetsFromArgs(argv = process.argv.slice(2)): string[] {
  const all = unitSetIds();
  const want = argv.filter((a) => !a.startsWith('-'));
  for (const w of want) if (!all.includes(w)) throw new Error(`找不到單元集 ${w}（data/geo/${w}-units.yaml）；現有：${all.join(', ')}`);
  return want.length ? want : all;
}

/** 讀單元集的地圖設定；格式錯誤直接丟出 */
export function unitSetMap(id: string): UnitSetMapT {
  const doc = yaml.load(fs.readFileSync(path.join(GEO, `${id}-units.yaml`), 'utf8')) as { map?: unknown };
  const r = UnitSetMap.safeParse(doc.map);
  if (!r.success) {
    throw new Error(`data/geo/${id}-units.yaml 的 map: 設定有誤\n` + r.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n'));
  }
  return r.data;
}
