#!/usr/bin/env bash
# 下載重建幾何所需的原始資料到 raw/（不進版控）。
#   Natural Earth：公有領域
#   CHGIS V6：僅供非商業學術使用、不得再散布（見 raw/chgis-cnty/README.txt），只作為座標參考
#   內政部縣市界：政府資料開放授權條款第 1 版（標註出處，見 data/world/sources.yaml）
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p raw/ne raw/chgis-cnty
NE=https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson
for f in ne_10m_land ne_10m_rivers_lake_centerlines ne_10m_lakes ne_50m_land; do
  [ -f raw/ne/$f.geojson ] || curl -sL -o raw/ne/$f.geojson "$NE/$f.geojson"
done
if [ ! -f raw/chgis-cnty/v6_time_cnty_pts_utf_wgs84.dbf ]; then
  curl -sL -o raw/chgis-cnty/cnty.zip "https://dataverse.harvard.edu/api/access/datafile/3048165"
  curl -sL -o raw/chgis-cnty/README.txt "https://dataverse.harvard.edu/api/access/datafile/3048161"
  (cd raw/chgis-cnty && unzip -o -q cnty.zip)
fi
# ETOPO 2022（NOAA NCEI，公有領域）1 弧分地形＋海底深度，只抓經度 66–156、緯度 -4–60（與底圖範圍相同）
# 經 OPeNDAP 分四段下載二進位（.dods），由 tools/build-relief.ts 解析
ETOPO=https://www.ngdc.noaa.gov/thredds/dodsC/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc.dods
mkdir -p raw/etopo
for k in 0 1 2 3; do
  i0=$((5160 + k * 960)); i1=$((i0 + 959))
  [ -f raw/etopo/z_$k.dods ] || curl -sfL --retry 5 --retry-delay 20 --retry-all-errors -o raw/etopo/z_$k.dods "$ETOPO?z.z%5B$i0:1:$i1%5D%5B14760:1:20159%5D"
done
# 同一份資料的西半塊：經度 -30–66、緯度 10–74（歐洲、地中海、西亞），與上面那塊在經度 66 相接
for k in 0 1 2 3; do
  i0=$((6000 + k * 960)); i1=$((i0 + 959))
  [ -f raw/etopo/w_$k.dods ] || curl -sfL --retry 5 --retry-delay 20 --retry-all-errors -o raw/etopo/w_$k.dods "$ETOPO?z.z%5B$i0:1:$i1%5D%5B9000:1:14759%5D"
done
# ETOPO 2022 15 弧秒（公有領域）：只給 map.relief_dem: 15s 的單元集（臺灣、希臘）用，15°×15° 圖塊、以左上角命名
ETOPO15=https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif
mkdir -p raw/etopo15
for t in N30E105 N30E120 N30W015 N30E000 N30E015 N30E030 N45W015 N45E000 N45E015 N45E030 N60W015 N60E000 N60E015 N60E030; do
  [ -f raw/etopo15/$t.tif ] || curl -sfL --retry 5 --retry-delay 20 -o raw/etopo15/$t.tif "$ETOPO15/ETOPO_2022_v1_15s_${t}_surface.tif"
done
# 歐洲的疆界對照與古地名（只在切格子、對照版圖時用，不進版控）
#   Cliopatria：CC BY 4.0；Pleiades：CC BY 3.0；Natural Earth 城市：公有領域
mkdir -p raw/europe/cliopatria raw/europe/pleiades
if [ ! -f raw/europe/cliopatria/cliopatria.geojson ]; then
  curl -sfL --retry 5 -o raw/europe/cliopatria/cliopatria.geojson.zip -H "Accept: application/vnd.github.raw" https://api.github.com/repos/Seshat-Global-History-Databank/cliopatria/contents/cliopatria.geojson.zip
  (cd raw/europe/cliopatria && unzip -oq cliopatria.geojson.zip)
fi
for f in places names; do
  [ -f raw/europe/pleiades/$f.csv.gz ] || curl -sfL --retry 5 -o raw/europe/pleiades/$f.csv.gz "https://atlantides.org/downloads/pleiades/dumps/pleiades-$f-latest.csv.gz"
done
[ -f raw/europe/populated_places.geojson ] || curl -sfL --retry 5 -o raw/europe/populated_places.geojson https://github.com/nvkelso/natural-earth-vector/raw/v5.1.2/geojson/ne_10m_populated_places_simple.geojson
# 臺灣海岸線：內政部「直轄市、縣市界線（TWD97 經緯度）」（政府資料開放授權條款第 1 版），
# 經 taiwan-atlas（MIT）轉成 TopoJSON；內政部下載站常逾時，所以從 npm 套件取用
mkdir -p raw/tw
[ -f raw/tw/nation-10t.json ] || curl -sfL -o raw/tw/nation-10t.json "https://cdn.jsdelivr.net/npm/taiwan-atlas@2021.9.20/nation-10t.json"
echo "raw data ready"
