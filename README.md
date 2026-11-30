# 三國歷史地圖

給國小學童的互動歷史地圖（189–280）。沿時間軸自動播放，從東漢末年一路看到三國鼎立和西晉統一。郡界沿用東漢單元，分治或後來分出的郡以事件卡補充。

## 開發

```bash
npm install
npm run dev        # 開發伺服器
npm run check      # 只驗證史實資料
npm run build      # 驗證 + 編譯資料 + 打包到 dist/
```

重建郡界幾何（只有改了 `data/geo/` 才需要；每個朝代一套單元集，可用 `npm run geo -- han140` 只做一套）：

```bash
bash tools/fetch-raw.sh   # 下載 Natural Earth、CHGIS 到 raw/（不進版控）
npm run geo
```

## 架構

- **資料**在 `data/`（YAML），規範見 [`.claude/skills/history-data/SKILL.md`](.claude/skills/history-data/SKILL.md)。
- **版圖是 event sourcing**：每個郡在時代起點有一個歸屬，之後只記錄「某月某郡改歸誰」，任一時間的版圖都是重播出來的。
- **史實層與演出層分開**：事件、版圖、路線是史實；播放節奏（重大事件自動放慢）與鏡頭跟隨是演出。
- 前端：Vite + React + d3-geo，SVG 繪製。地圖幾何在 `public/data/geo/`，史實資料編譯到 `public/data/<era>.json`。

## 部署

- **GitHub Pages**：推到 `main`，`.github/workflows/deploy.yml` 會自動建置部署（Settings → Pages → Source 選 GitHub Actions）。
- **Cloudflare Pages**：Build command `npm run build`，Output directory `dist`，環境變數 `NODE_VERSION=22`。

## 資料來源與授權

- 底圖：[Natural Earth](https://www.naturalearthdata.com/)（公有領域）
- 縣治座標參考：CHGIS V6（Harvard Fairbank Center / 復旦大學歷史地理研究中心）。**CHGIS 授權限非商業學術使用，公開部署前請先取得同意或以其他來源覆核座標。**
- 史料：《三國志》、《後漢書》、《資治通鑑》等，逐筆標於資料中。
- 字型：jf open 粉圓（Huninn）、芫荽（Iansui），經 Google Fonts 載入。

目前所有史實資料皆為**初稿**（`status: draft`），待覆核。
