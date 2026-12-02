---
name: project-guide
description: 互動歷史地圖專案的交接手冊：專案目標、已確定的設計決策、使用者偏好、程式架構、開發／驗證／部署流程、已知問題與未來規劃。新接手這個 repo、要改前端程式（地圖、時間軸、事件卡、播放節奏）、要部署、要規劃新功能或新時代、或不確定某個做法是否符合專案方向時，先讀這份。動 data/ 底下的史實資料則另外讀 history-data。
---

# 專案交接手冊

> 讀完這份你應該知道：這是什麼、哪些事**已經決定不要再改**、程式怎麼組成、怎麼驗證與部署、還有什麼沒做。
> 史實資料的格式與整理規範在 `.claude/skills/history-data/SKILL.md`，兩份互補。
> **要開新朝代的資料，直接看 §10 開新朝代 SOP。**

## 1. 專案是什麼

- **給國小學童（7–12 歲）看的互動歷史地圖**。背景是中國地圖，勢力版圖隨時間軸自動播放變化，戰役有行軍路線動畫。
- 靈感來源：抖音／YouTube 的「地圖推演 三國鼎立全過程」類影片。
- **入口**：世界地圖 → 地區年代線 → 朝代時間軸（見 §2）。
- **目前範圍**：中國年代線上「夏」「商」「西周」「春秋」「戰國」「秦」「西漢」「東漢」「西晉」「東晉」「南北朝」「隋」可進入（原「春秋戰國」一格於 2026-12-02 拆成兩格）。
  - 夏 `xia`、商 `shang`（2026-12-02 使用者決定的「上古時代」呈現）：`mode: archaeology`，地圖畫考古文化光暈（`cultures.yaml`）與遺址（地點 `kind: site`），時間軸等比例、只顯示約略西元年；事件與勢力都標證據（`evidence`：傳說／史書記載／當時的文字／考古發現）。夏不畫版圖（底圖用 `xiashang`）。商用西周的 `xizhou` 格子，從盤庚遷殷（`territory_from: "-1299-01"`）起畫推估的淡版圖，**勢力只在有證據時才出現**（甲骨文方國依最早出現時期加入，位置無共識者不給格子），其他一律「不清楚」（`owner: null`），終點逐格接西周起點。
  - 「四階段漸進」：夏與商前期只有光暈 → 商後期淡版圖浮現 → 西周前期（`approx_until` 以前）淡版圖、柔化邊界 → 共和以後清楚版圖。西周起點沒有證據的格子為「不清楚」，共和元年起依十二諸侯年表呈現春秋初年各國。
  - 西周 `xi-zhou`（單元集 `xizhou`，127 個城邑格，全部手定座標）：約前 1046 年（武王克商）至前 770 年 1 月，接春秋起點；共和元年（前 841）以前設 `approx_until`，畫面只顯示約略西元年，事件日期都加 `~`。
  - 春秋 `chunqiu`（單元集 `chunqiu`，148 個城邑格）：前 770 年（平王東遷）至前 403 年 1 月；主紀年用周王，魯公紀年並立。
  - 戰國 `zhanguo`（單元集 `zhanguo`，124 個城邑格）：前 403 年 1 月（三家分晉）至前 247 年 5 月（秦王政即位），接秦起點；周亡後主紀年改秦王（十月歲首）。春秋、戰國的單元集**全部手定座標、不用 CHGIS**（CHGIS 在前 221 年以前幾乎沒有資料），`-points.yaml` 只放 `points: {}`。
  - 秦 `qin`（單元集 `qin`，譚其驤圖集秦郡 48 郡＋內史）：前 247 年 5 月（秦王政即位）至前 206 年 2 月（項羽分封），接西漢起點；統一前郡格由六國持有；十月歲首。
  - 西漢 `xi-han`（單元集 `xihan2`）：前 206 年 2 月（劉邦受封漢王）至 25 年 6 月（劉秀即位），含楚漢相爭、新朝、更始；太初以前十月歲首（年號表 `yearStartMonth: 10`）。
  - 東漢 `dong-han`（單元集 `han140`）：25 年 6 月（光武帝即位）至 280 年 3 月（孫皓投降）。資料分兩段：`han-early`（25–189，光武中興到靈帝去世）與 `han-end`（189 年 8 月董卓進京起），由組合時間軸 `dong-han` 接成一條。連續時間軸留到四月月初，讓最終版圖變更播完。
  - 西晉 `xi-jin`（單元集 `jin281`，《晉書·地理志》太康二年 170 郡國）：280 年 4 月（平吳後）至 317 年 3 月（司馬睿稱晉王），接東漢終點；265–280 留在東漢時間軸。東晉從 317-03 接上，沿用 `cn.jin`。
  - 東晉 `dong-jin`（單元集 `dongjin382`，譚其驤圖集第四冊太元七年斷面，195 郡）：317 年 3 月（司馬睿稱晉王）至 420 年 6 月（劉裕稱帝），含十六國；終點的劉宋 `cn.liu-yu-song` 留給南北朝接續。
  - 南北朝 `nanbeichao`（單元集 `nanbei497`，譚其驤圖集齊魏斷面 220 郡）：420 年 6 月（劉裕稱帝）至 581 年 2 月（楊堅建隋）；年代線的南北朝改為 420–581，隋滅陳（589）放在隋。
  - 隋 `sui`（單元集 `sui609`，《隋書·地理志》大業五年 190 郡）：581 年 2 月至 618 年 5 月（李淵稱帝），終點的群雄與唐 `cn.tang` 留給唐接續。南北朝、隋共用北周 `cn.bei-zhou`、隋 `cn.sui`、陳 `cn.chen-south`、後梁 `cn.hou-liang`、突厥 `cn.tujue`、吐谷渾 `cn.tuyuhun`、交州 `cn.ly-bi` 等 ID 與顏色。
  - 唐 `tang`（單元集 `tang741`，譚其驤圖集開元二十九年斷面，320 州府＋34 邊疆格）：618 年 5 月（李淵稱帝）至 907 年 4 月（朱溫篡唐）。河朔三鎮（魏博 `cn.weibo`、成德 `cn.chengde`、盧龍 `cn.lulong`）763 年起各自成勢力，其他藩鎮只寫事件；武周沿用 `cn.tang`，以 `identities` 顯示「周」。武周、肅宗以十一月為歲首的年號用 `yearStartMonth: 11`。終點的梁 `cn.zhu-wen`（不是隋代西梁 `cn.hou-liang`）、晉 `cn.li-keyong`、吳 `cn.yang-xingmi`、蜀 `cn.wang-jian`、吳越 `cn.qian-liu` 等割據勢力留給五代十國接續。
  - 五代十國 `wudai-shiguo`（單元集 `wudai943`，譚其驤圖集後晉天福八年斷面，349 格）：907 年 4 月（朱溫篡唐）至 960 年 1 月（陳橋兵變）。沿用唐終點的割據 ID（梁 `cn.zhu-wen`、晉→後唐 `cn.li-keyong`、吳 `cn.yang-xingmi` 等以 `identities` 改國號）；後晉 `cn.hou-jin-wudai`、後漢 `cn.hou-han-wudai`、後周 `cn.hou-zhou`、遼 `cn.liao`（國號契丹／遼以 `identities` 交替）。
  - 北宋 `bei-song`（單元集 `beisong1111`，譚其驤圖集政和元年斷面，398 格）：960 年 1 月至 1127 年 5 月（宋高宗即位）。宋 `cn.song` 北宋、南宋共用；西夏是定難軍 `cn.dingnan` 於 1038 年改名；金 `cn.jurchen-jin`（`cn.jin` 是兩晉）。
  - 南宋 `nan-song`（單元集 `nansong1208`，譚其驤圖集嘉定元年／金泰和八年斷面，372 格）：1127 年 5 月至 1279 年 2 月（崖山海戰）。蒙古 `cn.mongol` 1271-11 以 `identities` 改名大元，終點全境歸元。1127 年五月朔河北、河東 22 州仍屬宋，之後陸續陷金（2026-12-02 接縫整合逐州判定）。
- **長期目標**：全中國、全朝代（遠古～民國初年），再擴展到歐洲、北美洲。資料格式從一開始就為此設計，但**功能只做眼前需要的**。
- 線上網址：https://smilejos.github.io/ThreeKingdomHistory/
- Repo：https://github.com/smilejos/ThreeKingdomHistory （公開）
- 使用者以繁體中文溝通；回覆、介面文字、資料一律繁體中文。

## 2. 已確定的決策（不要推翻，除非使用者主動提出）

| 主題 | 決定 | 原因 |
|---|---|---|
| 受眾與畫風 | 歷史戰略地圖風（2026-11 由兒童繪本風改版，使用者覺得原本太可愛）：真實地形（古紙高度色＋地形陰影）、深色海、黑漆金邊面板、宋體／楷體、方形牙旗；參考光榮三國志的「感覺」，不使用其任何素材 | 國小學童到高年級都能接受；字級與易讀性不可縮減 |
| 內容原則 | 好看、好懂、正確；用動畫呈現歷史事件 | 使用者要求 |
| 版圖單位 | **郡**（東漢《續漢書·郡國志》105 郡國，單元集 `han140`），不細分到縣 | 編輯成本與可讀性平衡 |
| 爭奪中的郡 | 雙色斜紋＋雙方小旗＋晃動的交叉劍（「對峙」） | 使用者指定，不細分郡 |
| 版圖儲存 | **Event sourcing**：起點歸屬＋「某月某郡改歸誰」，任一時刻重播得出；**絕不存每年的版圖多邊形** | 可動畫、好修改、可擴展 |
| 分層 | 史實層（地點、勢力、事件、版圖、路線）與演出層（播放節奏、鏡頭）分開 | 同一份資料可換呈現方式 |
| **不要章節** | 已移除章節橫幅、時間軸章節條、標題章節名、`chapters` 資料欄位 | 每個朝代都要編章節太麻煩 |
| **不要開場介紹** | 進入朝代即是地圖，按時間軸 ▶ 開始 | 使用者要求 |
| **入口三層**（2026-12-01） | 世界地圖（中國、台灣、歐洲、北美洲四個入口＋古代文明分布）→ 地區年代線（縱軸、朝代格子大小相近、左右交錯）→ 朝代時間軸 | 使用者規劃；目前只做中國 |
| 年代線命名 | 用常見朝代名稱概稱，並立政權寫在 note（三國含在東漢、金在南宋）；25–280 整段掛在「東漢」（組合時間軸 `dong-han`） | 使用者指定 |
| 未完成的朝代／地區 | 照樣列出，灰色加「製作中」，不能點 | 使用者指定，讓孩子看到完整的歷史長度 |
| **分段時間軸**（2026-12-01） | 橫軸以目前時間前後 10 年為主要區塊（每年等寬、佔 72%），其餘年份壓縮在兩側（每 10 年一格），隨時間平滑移動；空檔自動快轉 | 使用者設計；長時間軸（東漢 255 年）也看得清楚 |
| **呈現顆粒度**（2026-12-01） | 資料照樣全部收集（importance 1／2／3），每個時間軸用 `meta.detail` 決定顯示到哪一級；版圖變化不受影響 | 三國可以很細，其他朝代可只看大事 |
| **地點何時登場**（2026-12-01） | 古戰場、要塞、人物故鄉從第一次被事件或勢力據點引用時才畫；都城在第一次當據點前畫成一般城池（`MapView` 的 `placeKindAt`）；時間軸兩側壓縮區的事件點太近時只留較重要的一個，避免點錯 | 時間軸往前延伸到 25 年後，東漢初年就看到官渡、赤壁、許都 |
| **地圖事件標記** | 只有 `battle`/`siege` 顯示交叉劍圖示；其他事件不在地圖上放標記（只出事件卡）；不要用「戰／政／逝／繼」等文字 | 使用者要求，避免雜訊 |
| 呈現原則 | **畫面應由史實資料自動產生**，不要新增需要每個朝代手寫的敘事內容 | 規模化到全朝代 |
| 平台 | 桌機優先；部署 GitHub Pages（Cloudflare Pages 也可） | 使用者指定 |
| 資料協作 | Claude 寫初稿，其他 Agent 依 `history-data` SKILL 補充、覆核 | 使用者規劃 |
| **一個朝代一套單元集**（2026-12-01） | 郡界（單元集）與地形範圍、投影都跟著朝代走：每個朝代有自己的單元集（東漢＝`han140`，西晉、唐…各自新建），時代資料夾在 `meta.unit_set` 指定用哪一套；**不跨朝代共用、也不拿別代的單元集修修補補** | 避免混亂；各代行政區差異大 |

**新增任何「需要人為每代編寫」的功能前，先問使用者。**

## 3. 架構

```
data/                 史實資料（YAML）→ 規範見 history-data SKILL
  places/cn.yaml        地點（跨時代共用）
  geo/                  一個朝代一套單元集，檔名都以單元集開頭：<單元集>-units.yaml（郡國單元＋map: 地圖設定）、
                        -points(-manual).yaml（縣治座標）、-decor.yaml（插畫裝飾：山、民族、海、河名）
  eras/han-end/         一個時代一個資料夾：meta、polities、territory、events/、tracks
  eras/<組合>/meta.yaml  組合時間軸：`parts: [分段, …]` 依序接成一條（見 history-data §8）
  world/                世界地圖：地區入口 regions、古代文明 civilizations
  timelines/cn.yaml     地區年代線（朝代清單，`era:` 連到可播放的時間軸）
src/
  data/schema.ts        zod schema + 編譯後型別 CompiledData + toT() 日期轉換
  lib/state.ts          時刻 t 的世界狀態：ownershipAt、focusEvent、pace（播放節奏）、eventWindow
  lib/time.ts           年號顯示（建安五年十月）、西元顯示
  map/MapView.tsx       SVG 地圖本體：投影、郡著色、勢力邊界、旗幟、對峙、地點、路線、戰役標記、鏡頭跟隨
  map/Defs.tsx          SVG 濾鏡（墨線抖動、古紙紋）、圖樣（海紋、斜紋）、所有圖示 symbol
  theme.ts              地圖配色 M 與 themeColor()：勢力顏色載入時統一壓暗（資料不改）；面板色在 styles.css :root
  map/route.ts          路線平滑（Catmull-Rom）與「畫到第 p 比例」
  ui/Timeline.tsx       時間軸：年號、播放鍵、速度、事件點、拖曳
  ui/timeScale.ts       分段時間軸的比例尺與刻度（主要區塊 10 年、兩側壓縮）
  ui/EventCard.tsx      事件卡：兒童說明＋「給大人看的補充」
  ui/Legend.tsx         勢力一覽（hover 會高亮）
  App.tsx               hash 路由：#/ 世界地圖、#/cn 年代線、#/cn/dong-han 朝代時間軸
  lib/route.ts          useRoute（hash 路由）、href、useDocTitle
  pages/WorldPage.tsx   世界地圖（Natural Earth 投影、古文明、地區入口牌）
  pages/RegionPage.tsx  地區年代線（縱軸）
  pages/EraPage.tsx     朝代時間軸：載入資料（再依 meta.unitSet 載入該單元集的郡界、底圖、地形）、播放迴圈、返回鈕
tools/
  build-data.ts         驗證＋編譯 data/eras/* → public/data/<era>.json
  unit-sets.ts          單元集共用：列出所有單元集、讀取並驗證 map: 設定、解析命令列指定的單元集
  build-geo.ts          每套單元集：縣治座標 → Voronoi → 依郡合併 → 裁切陸地 → <單元集>.json、<單元集>-base.json（TopoJSON）
  resolve_points.py     開發用：從本機 CHGIS 查縣治座標 → data/geo/<單元集>-points.yaml
  build-world.ts        Natural Earth 50m 陸地＋古文明河流 → public/data/geo/world.json（npm run world）
  build-relief.ts       每套單元集：ETOPO 高度 → 投影後的地形圖 <單元集>-relief-{land,sea,shade}.jpg＋<單元集>-relief.json
  fetch-raw.sh          下載 Natural Earth、CHGIS、ETOPO 2022 到 raw/（不進版控）
public/data/geo/      郡界與底圖幾何（**進版控**，因為重建需要 raw/）
public/data/*.json    編譯後史實資料（**不進版控**，建置時產生）
```

**技術選型**：Vite 5 + React 18 + TypeScript；d3-geo（投影 `geoConicEqualArea`，parallels 25/45、中心經度 112）、d3-zoom、topojson-client；純 SVG 繪製（郡只有百餘個，SVG 效能足夠，也最容易做插畫風）。不用 MapLibre。

**時間模型**：t = 年×12 + (月−1)，可帶小數。月份是史書農曆月，不換算西曆。版圖變更到該月的最後 1/4 才變色（`CHANGE_LAG`），讓路線動畫先跑。

**播放節奏**（`lib/state.ts` 的 `pace`）：重大事件（importance 1）開始與結局的那個月放慢到 0.12 倍、一般事件 0.35 倍；`BASE_RATE` 每秒 1 個月。事件卡還在時用正常速度；其餘空檔依離下一個事件（提前 6 個月減速）或版圖變更（提前 1.5 個月）多遠快轉，最快 `FAST_MAX` 每秒 12 個月。只計 `meta.detail` 以內的事件。

**分段時間軸**（`ui/timeScale.ts`）：以目前時間為中心取 10 年（`FOCUS_MONTHS`）為主要區塊、佔寬度 72%（`FOCUS_SHARE`），兩側依剩餘年數比例分配；時間軸總長不到 20 年就不分段。拖曳時比例尺凍結，跳轉時中心在 0.4 秒內平滑移動（每幀重算，主要區塊始終等寬）。兩側只畫 importance 1–2 的小點。鏡頭跟隨只對 importance 1 事件，使用者手動拖地圖就自動關閉跟隨。

**繪製分兩層**：郡、河流、邊界在縮放座標內（會跟著放大）；圖示、旗幟、文字在螢幕座標（大小固定），並有碰撞避讓（`layout`）。

## 4. 開發流程

```bash
npm install
npm run dev          # http://localhost:5173
npm run check        # 只驗證史實資料（改資料後必跑）
npx tsc -b           # 型別檢查（改程式後必跑）
npm run build        # 驗證 + 編譯資料 + 打包 dist/
bash tools/fetch-raw.sh && npm run geo     # 只有改了 data/geo/ 才需要；npm run geo -- han140 只做一套
bash tools/fetch-raw.sh && npm run relief  # 只有改了地形配色、map: 的範圍或投影才需要；同樣可指定單元集
bash tools/fetch-raw.sh && npm run world   # 只有改了世界地圖底圖（陸地簡化程度、河流）才需要
```

- **改完一定在瀏覽器實際看**。可用 chrome-devtools MCP 開頁面截圖；跳到某個時間點最簡單的方法是點時間軸上的事件點（`.tl-bar [title]` 的 title 是事件標題）；橫軸是分段比例尺，clientX 不能再用 (t−start)/(end−start) 線性換算。
- 驗證工具會抓：引用不存在、勢力滅亡仍佔郡、郡缺起點歸屬、**相鄰勢力顏色太接近**、重大事件無出處、兒童說明過長。警告要逐條處理或說明。
- Python 工具一律 `python3 -I` 執行。

## 5. 部署

- 推到 `main` → `.github/workflows/deploy.yml` 自動建置部署 GitHub Pages（Source 已設為 GitHub Actions）。
- 建置包含資料驗證，資料錯誤會讓部署失敗，這是刻意的。
- `vite.config.ts` 用 `base: './'`，所以子路徑（/ThreeKingdomHistory/）與 Cloudflare Pages 都能用。
- 推送用 SSH（`git@github.com:smilejos/ThreeKingdomHistory.git`）。本機 `gh` 未登入；查 Actions 狀態可用公開 API（`curl https://api.github.com/repos/smilejos/ThreeKingdomHistory/actions/runs`）。
- commit／push 前先徵得使用者同意（除非使用者已明確要求部署）。

## 6. 授權（重要）

- 底圖 Natural Earth：公有領域。
- 地形 ETOPO 2022（NOAA NCEI）：公有領域。
- **CHGIS V6**：Dataverse 頁面標 CC0，但檔案 README 寫「僅限非商業學術使用、不得再散布」。保守以 README 為準：
  - `raw/` 不進版控。
  - 東漢採用 CHGIS 資料的檔案是 `data/geo/han140-points.yaml` 與由它算出的 `public/data/geo/han140.json`（也經 GitHub Pages 對外提供）。2026-12-01 已移除原樣照抄 CHGIS 今地描述的 `loc` 欄位（`resolve_points.py` 也不再寫入），並刪掉本機沒用到的 CHGIS 州府圖層。`han140-points-manual.yaml`（自行推定）和原有共用地點是獨立定位。
  - 使用者於 2026-12-01 決定西漢單元集 `xihan2` 也用本機 CHGIS 產生座標。授權問題仍未解決，repo 中採用 CHGIS 資料的檔案多了 `data/geo/xihan2-points.yaml`、`public/data/geo/xihan2.json`。
  - 使用者於 2026-12-02 決定秦 `qin`、西晉 `jin281` 也用本機 CHGIS，再多 `data/geo/qin-points.yaml`、`data/geo/jin281-points.yaml` 與 `public/data/geo/qin.json`、`public/data/geo/jin281.json`。
  - 使用者於 2026-12-02 決定東晉 `dongjin382` 也用本機 CHGIS，再多 `data/geo/dongjin382-points.yaml`、`public/data/geo/dongjin382.json`。
  - 使用者於 2026-12-02 決定南北朝 `nanbei497`、隋 `sui609` 也用本機 CHGIS，再多兩組 `-points.yaml` 與 `public/data/geo/*.json`。西周 `xizhou` 全部手定，不用 CHGIS。
  - **repo 目前公開，此事尚未解決**：建議使用者向 CHGIS 申請授權；若不同意或無回音，改用其他來源（史書地理志注／地名辭典的今地 → GeoNames、Wikidata 等開放座標）重建這 614 點，重跑 `npm run geo` 即可讓郡界脫離 CHGIS。git 歷史仍保有舊版，若被要求完全移除需改寫歷史。處理前不要再擴大使用 CHGIS 資料（見 §10.1 B）。
- 字型：Noto Serif TC（標題）、LXGW WenKai TC 霞鶩文楷（內文），皆 OFL，經 Google Fonts 載入。

## 7. 已知問題

- 中原事件密集時（如 194 年兗州），旗幟、標記仍會擁擠。
- 郡界是演算法近似（Voronoi），不是考證界線；個別屬縣座標錯誤會讓郡形狀怪異（修法見 history-data §9）。
- 所有史實資料為初稿（`status: draft`），尚未覆核；`conf: low` 座標需優先查證。
- 河流用現代河道（Natural Earth），東漢黃河下游與今大致相近，但淮河、海岸線有差異。
- 地形圖每像素約 2.5 km（han140），放大 4 倍以上會變柔；單元集的 `map:` 投影或範圍若改，必須重跑 `npm run geo` 與 `npm run relief`。
- ETOPO 只下載經度 66–156、緯度 −4–60；單元集的 `relief_bbox` 超出時 `npm run relief` 會報錯，要先擴充 `tools/fetch-raw.sh` 與 `build-relief.ts` 的格網常數（例如唐、元的西域）。
- 未做手機版排版。
- 世界地圖的古文明標籤在地中海一帶較擠（古羅馬、古希臘、兩河流域），用 `side` 調整。

## 8. 未來方向（使用者提過，尚未決定做法）

1. 依 history-data SKILL 派 Agent 覆核 189–208 資料。
2. 覆核三國新增資料與推估日期，並評估有需要細畫的郡界。
3. 覆核東漢前段 `han-early`（25–189，codex 子代理初稿，尚未審核，含不少 `~` 推估日期）。
3. 覆核西漢 `xi-han`（codex 子代理初稿＋地點覆核，2026-12-01 上線；33 個 `~` 推估日期、11 個仍無定論的 `conf: low` 地點、楚漢分封起點版圖）。
3. 覆核秦 `qin`（codex 子代理初稿，2026-12-02 上線；34 個 `~` 推估日期、6 個 `conf: low` 地點、統一前六國郡格的分配、秦郡屬縣選樣）。
3. 覆核西晉 `xi-jin`（codex 子代理初稿，2026-12-02 上線；14 個 `~` 推估日期、74 筆 `~` 郡格變更、八王與十六國初期的版圖推估、6 個 `conf: low` 地點）。
3. 覆核春秋 `chunqiu`、戰國 `zhanguo`（codex 子代理初稿＋接縫整合，2026-12-02 上線；多數事件只有紀年年、月份為推估 `~`（春秋 41 筆、戰國 82 筆）；手定座標 `conf: low` 春秋 26、戰國 8；戰國終點與秦起點仍有 10 格不同，理由見當時報告）。
3. 覆核夏 `xia`、商 `shang`（codex 子代理初稿＋Claude 程式，2026-12-02 上線；考古文化年代與範圍、甲骨文方國的首見時期與位置、商後期只有商／周／孤竹著色是否過少；共和元年 78 格同時著色是權宜做法）。
3. 覆核西周 `xi-zhou`（codex 子代理初稿，2026-12-02 上線；共和以前的年代都是推估；和春秋接縫在薊、漢中保留差異；127 格手定座標）。
3. 覆核南北朝 `nanbeichao`、隋 `sui`（codex 子代理初稿，2026-12-02 上線；581 年接縫中河套北部（南北朝畫北周、隋畫突厥）待查；隋末群雄 618 年五月的版圖為推估）。
3. 覆核唐 `tang`（codex 子代理初稿，2026-12-02 上線；741 年州府 320 格，比史載 328 少 8 格；18 筆 `~` 事件日期、557 筆 `~` 版圖變更；唐末各州實控、河西與西域分期、安東與渤海地望為推估；年號「總章」起月待核（初稿 668-02，疑為三月））。
3. 覆核五代十國 `wudai-shiguo`、北宋 `bei-song`、南宋 `nan-song`（codex 子代理初稿＋接縫整合，2026-12-02 上線；960、1127 接縫剩下的差異都是格子切法或格外；北宋 23 筆、南宋與五代若干 `~` 推估日期；邊疆格（河湟、西域、西南溪峒、東北）的歸屬較粗略；1127 年後河北諸州陷金月份多為推估）。
3. 覆核東晉 `dong-jin`（codex 子代理初稿，2026-12-02 上線；428 筆 `~` 郡格變更、十六國更迭的郡級版圖推估、新增地點中的 `conf: low`）。
4. 全朝代、全中國 → 每代一個單元集與資料夾；地點檔共用。做法見 §10。
5. 歐洲、北美洲 → 座標、ID 命名空間（`eu.`、`na.`）、多語名稱已預留概念，尚未實作。
6. 可能的改進：正式插畫圖示取代簡易 SVG、旗幟避讓更聰明、古河道與古海岸線。
6. **並排年代線（使用者 2026-12-01 認可，等有第二個地區時做）**：中國、台灣、歐洲、北美洲的年代線用**同一個年份刻度並排**，讓孩子看到「漢朝時，歐洲是羅馬帝國」。完全由 `data/timelines/*.yaml` 產生，不需手寫內容。做法要點：各地區年代線目前是「每格大小相近」，並排時要改成依年份比例（或分段比例尺），並處理史前／遠古的超長時期。可從世界地圖頁或各地區年代線頁進入。

做大方向的新功能前，先跟使用者討論再動工（使用者偏好先深度討論）。

## 9. 和使用者合作的習慣

- 使用者會用截圖指出「這個不需要」；照做並同步更新規範與資料 schema，不要只藏起 UI。
- 偏好精簡畫面，資訊靠地圖本身與事件卡傳達。
- 回報要具體：改了什麼、怎麼驗證的、還有什麼風險。

## 10. 開新朝代 SOP

新 session 會自動讀 `CLAUDE.md` → 本檔與 history-data，所以格式規範不必重講；本節講**順序、分工與卡點**。

### 10.1 前置工作

| | 工作 | 狀態 |
|---|---|---|
| A | **程式支援多套單元集**：郡界、底圖、地形圖、投影、預設視野、插畫裝飾都依 `meta.unit_set` 決定（設定在 `<單元集>-units.yaml` 的 `map:`，見 10.2）。han140 重新產生的檔案與改前逐位元組相同，畫面一致；已用假單元集驗證可切換。 | ✅ 2026-12-01 完成 |
| B | **新單元集的縣治座標來源**：使用者於 2026-12-01 決定西漢單元集 `xihan2` 也用本機 CHGIS 產生座標。授權問題仍未解決，repo 新增採用 CHGIS 資料的 `data/geo/xihan2-points.yaml`、`public/data/geo/xihan2.json`（§6）。2026-12-02 秦 `qin`、西晉 `jin281`、東晉 `dongjin382`、南北朝 `nanbei497`、隋 `sui609`、唐 `tang741` 同樣使用（唐在沙州以西 CHGIS 沒有資料，西域座標手定）（`tools/resolve_points.py` 的 `TARGETS` 記各單元集的目標年代）。西周 `xizhou`、春秋 `chunqiu`、戰國 `zhanguo` 不用 CHGIS，全部手定（考古遺址、史書地望）。其他新單元集的座標來源仍須先由使用者決定。 | 東漢、西漢、秦、西晉、東晉、南北朝、隋、唐已有決定；五代 `wudai943`、北宋 `beisong1111`、南宋 `nansong1208` 也已決定用 CHGIS（北緯 40.4° 以北、東經 96° 以西手定） |

### 10.2 單元集規則

- **一個朝代一套**，以該朝一部地理志的某個斷代為準，命名 `<朝代拼音><年份>`：`han140`（《續漢書·郡國志》永和五年）、之後如 `jin280`（《晉書·地理志》太康初）、`tang741`（譚其驤圖集開元二十九年，對照新／舊《唐書·地理志》）。實際用哪部志、哪一年，開工時跟使用者確認並寫進單元集檔頭註解。
- 單位層級原則上用「郡」或同級（州郡縣制的郡、唐的州）；層級不同時先跟使用者討論。
- 一個時代資料夾只用一套單元集（`meta.unit_set`）；同一朝代的多個時代資料夾共用同一套。同一朝代分段製作時，用組合時間軸（`parts`）接成一條，年代線掛組合時間軸。年代線上掛在某朝代的時間軸，就用那個朝代的單元集（`han-end` 189–280 掛在東漢 → `han140`）。
- 地形範圍、投影跟著單元集：只涵蓋該朝疆域加適當邊界，不要每代都畫全亞洲。
- 一套單元集的檔案（全部以單元集名稱開頭）：
  | 檔案 | 內容 |
  |---|---|
  | `data/geo/<單元集>-units.yaml` | 郡國單元＋`map:` 地圖設定（照抄 `han140-units.yaml` 的 `map:` 再改） |
  | `data/geo/<單元集>-points.yaml`、`-points-manual.yaml`（選填） | 縣治座標 |
  | `data/geo/<單元集>-decor.yaml` | 插畫裝飾：該朝的山、周邊民族、海、河名 |
  | `public/data/geo/<單元集>.json`、`-base.json`、`-relief*.{jpg,json}` | `npm run geo -- <單元集>`、`npm run relief -- <單元集>` 產生，進版控（每套約 2 MB） |
- `map:` 欄位：`projection`（`parallels` 兩條標準緯線、`center` 中央經線，取疆域中央）、`units_bbox`（郡界計算範圍）、`units_lat`（約疆域中心緯度）、`base_bbox`（陸地輪廓範圍，比疆域大一圈）、`relief_bbox`（地形圖範圍，須在 ETOPO 下載範圍內）、`view`（進入時的預設視野）。格式錯誤 `npm run check` 會報錯。
- `map:` 選填 `label_groups`（大區名稱 → 該大區包含的 `zhou` 清單）：只影響地圖上的大區標籤（滑鼠提示仍顯示原 `zhou`），用在路、府名太密的單元集（北宋、南宋起）。大區名稱用孩子看得懂的地理名稱，全圖約 12–20 個；列了不存在的 `zhou` 或重複列入，`npm run check` 會報錯。
- 已建立的單元集不要為了別的朝代改動；朝代內長期分治的切分見 history-data §9。

### 10.3 每個朝代的步驟

0. **開自己的分支／worktree**（例如 `claude --worktree`）。推到 `main` 會直接部署，不要多個 session 同時在 `main` 上改。
1. **先討論、再動手**（使用者偏好先深度討論），跟使用者確認：
   - 起訖年月、年代線掛在哪一格（`data/timelines/cn.yaml`）、進入時從哪個月開始（`from`）。
   - 單元集：用哪部地理志、哪一年（東漢以外要先決定 10.1 B）。
   - 勢力清單與顏色、importance 1 事件候選（約 15–25 個）。
2. **建單元集**（新朝代才需要）：`<單元集>-units.yaml`（含 `map:`）＋座標檔＋`-decor.yaml` → `npm run geo -- <單元集>`、`npm run relief -- <單元集>`，逐條看「屬縣距治所過遠」警告，在瀏覽器確認郡的形狀、預設視野與地形範圍。
3. **建時代資料夾** `data/eras/<代號>/`：meta（含年號表）、polities、territory、events/、tracks。
4. **先寫起點版圖**（每個單元一筆）→ `npm run check` 通過。
5. **按年份往後補**版圖變更與事件，每段做完就 `npm run check`。
6. **接上年代線**：在 `data/timelines/cn.yaml` 對應朝代加 `era: <代號>`。
7. **交付**：`npm run check`、`npx tsc -b`（有改程式時）、瀏覽器實際看過幾個關鍵時間點；照 history-data §12 回報。commit／合併回 `main` 前先問使用者。

### 10.4 多個 session 平行時

- 一個 session 負責一個朝代；要改程式的 session 單獨做，先合併，資料 session 再從新的 `main` 開分支。
- 共用檔案**只新增、不改別人的**：`data/places/cn.yaml`（ID 不改名；新增前 grep 是否重複）、`data/timelines/cn.yaml`（只改自己那一格）。單元集與裝飾檔各朝代各自一份，不會互相衝突。合併衝突時通常兩邊都保留。
- 勢力 ID 跨朝代共用命名空間 `cn.`，新勢力先 grep 其他時代有沒有同 ID。

### 10.5 開場提示範本

把 `<…>` 換掉後貼給新 session：

- **其他朝代**
  > 讀 project-guide §10 和 history-data。開新朝代「<西晉 265–316>」，這個朝代要有自己的單元集。先確認 10.1 A、B 是否完成；再跟我討論用哪部地理志與斷代年份、勢力清單、importance 1 事件候選，確認後再動手。
