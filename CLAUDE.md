# 互動歷史地圖

給國小學童的互動歷史地圖（目前：西周 約前1046–前771、春秋 前770–前403、戰國 前403–前247、秦 前247–前206、西漢 前206–25、東漢建立至西晉滅吳 25–280、西晉 280–317、東晉 317–420、南北朝 420–581、隋 581–618）。線上：https://smilejos.github.io/ThreeKingdomHistory/

- **新接手先讀 `.claude/skills/project-guide/SKILL.md`**：專案目標、已確定的決策（例如不要章節、地圖只標戰役）、架構、部署、已知問題。
- 動到 `data/` 底下任何資料前，先讀 `.claude/skills/history-data/SKILL.md`。
- **開新朝代**照 project-guide §10 SOP：一個朝代一套單元集（郡界＋地形範圍），每個朝代在自己的分支／worktree 做。
- 資料改完一定跑 `npm run check`；程式改完跑 `npx tsc -b`；改完在瀏覽器實際看過。
- 受眾是 7–12 歲孩子：介面文字口語、正向；演義情節不可當史實。
- 不要新增需要每個朝代手寫的敘事內容（章節、導讀等），先問使用者。
- 不要把 `raw/`（含 CHGIS 原始資料）加入版控；CHGIS 授權問題見 project-guide §6。
- 推到 `main` 會自動部署 GitHub Pages。
