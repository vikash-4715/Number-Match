#!/bin/sh
# Builds dist/tenhive-playgama/ and its zip from the shared game files plus this folder.
set -e
cd "$(dirname "$0")/.."
OUT=dist/tenhive-playgama
rm -rf "$OUT" "$OUT.zip"
mkdir -p "$OUT/css" "$OUT/js"
cp favicon.svg playgama/playgama-bridge-config.json "$OUT/"
cp -R fonts "$OUT/fonts"
[ -d playgama/audio ] && cp -R playgama/audio "$OUT/audio"
cat css/style.css playgama/playgama.css > "$OUT/css/style.css"
cp js/logic.js js/board.js js/main.js playgama/playgama.js playgama/audio.js "$OUT/js/"
sed -e 's#https://sdk.crazygames.com/crazygames-sdk-v3.js#https://bridge.playgama.com/v2/stable/playgama-bridge.js#' \
    -e '/js\/config.js/d' -e '/js\/ads.js/d' -e 's#js/crazygames.js#js/playgama.js#' index.html |
  awk '/playgama-bridge.js/{next} {print} /<head>/{print "  <script src=\"https://bridge.playgama.com/v2/stable/playgama-bridge.js\"></script>"}' > "$OUT/index.html"
find "$OUT" -name .DS_Store -delete
(cd "$OUT" && zip -qrX "../tenhive-playgama.zip" .)
