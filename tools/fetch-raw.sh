#!/usr/bin/env bash
# 下載重建幾何所需的原始資料到 raw/（不進版控）。
#   Natural Earth：公有領域
#   CHGIS V6：僅供非商業學術使用、不得再散布（見 raw/chgis-cnty/README.txt），只作為座標參考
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
echo "raw data ready"
