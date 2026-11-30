# 群雄割據：互動歷史地圖

給國小學童的東漢末年（189–208）互動歷史地圖。自動播放時間軸，看勢力版圖如何隨著戰役變化。

## 開發

```bash
npm install
npm run dev        # 開發伺服器
npm run check      # 只驗證史實資料
npm run build      # 驗證 + 編譯資料 + 打包到 dist/
```

重建郡界幾何（只有改了 `data/geo/` 才需要）：

```bash
bash tools/fetch-raw.sh   # 下載 Natural Earth、CHGIS 到 raw/（不進版控）
npm run geo
```

## 架構

- **資料**在 `data/`（YAML），規範見 [`.claude/skills/history-data/SKILL.md`](.claude/skills/history-data/SKILL.md)。
- **版圖是 event sourcing**：每個郡在時代起點有一個歸屬，之後只記錄「某月某郡改歸誰」，任一時間的版圖都是重播出來的。
- **史實層與演出層分開**：事件、版圖、路線是史實；章節、播放節奏（重大事件自動放慢）、鏡頭跟隨是演出。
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
