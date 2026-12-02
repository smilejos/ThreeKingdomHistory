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
# 臺灣海岸線：內政部「直轄市、縣市界線（TWD97 經緯度）」（政府資料開放授權條款第 1 版），
# 經 taiwan-atlas（MIT）轉成 TopoJSON；內政部下載站常逾時，所以從 npm 套件取用
mkdir -p raw/tw
[ -f raw/tw/nation-10t.json ] || curl -sfL -o raw/tw/nation-10t.json "https://cdn.jsdelivr.net/npm/taiwan-atlas@2021.9.20/nation-10t.json"
echo "raw data ready"
