#!/bin/sh
set -eu

DEPLOY_STAGE_PARENT=${DEPLOY_STAGE_PARENT:-/home/vicdata}
STAGE=${1:?用法：deploy-vicdata.sh /home/<deploy_user>/vicdata-stage-YYYYMMDD-description [需校验的相对文件...]}
shift
STAGE=${STAGE%/}
STAGE_PARENT=${STAGE%/*}
STAGE_NAME=${STAGE##*/}

if [ "$STAGE_PARENT" != "$DEPLOY_STAGE_PARENT" ]; then
  echo "暂存目录必须位于 $DEPLOY_STAGE_PARENT" >&2
  exit 1
fi

case "$STAGE_NAME" in
  vicdata-stage-*) ;;
  *)
    echo "暂存目录名称必须以 vicdata-stage- 开头" >&2
    exit 1
    ;;
esac

ROOT=/var/www/vicdata
TARGET="$ROOT/site"
STAMP=$(date +%Y%m%d-%H%M%S)
PREVIOUS="$ROOT/site.previous-$STAMP"

test -d "$STAGE"
test -f "$STAGE/index.html"
test -f "$STAGE/assets/about/developer.jpg"
test -f "$STAGE/assets/fonts/inter-700-num.woff2"
test -f "$STAGE/app/i18n.js"
test -f "$STAGE/locales/ui.en.js"
test -f "$STAGE/versions/1.15.3/data-technologies.js"
test -f "$STAGE/versions/1.15.3/locale-regions.en.js"
if grep -Fq 'id="root"' "$STAGE/index.html"; then
  test -d "$STAGE/map-vector"
  grep -Eq '/assets/index-[^"]+\.js' "$STAGE/index.html"
else
  grep -Fq 'data-locale="en"' "$STAGE/index.html"
  grep -Fq 'stateTraitFilters' "$STAGE/index.html"
fi
grep -Fq '"terrainRuns":' "$STAGE/versions/1.15.3/map-data.js"
test -f "$STAGE/vc/index.html"
test -f "$STAGE/vc/app/i18n.js"
test -f "$STAGE/vc/locales/ui.en.js"
test -f "$STAGE/vc/data-index.js"
test -f "$STAGE/vc/map-data.js"
test -f "$STAGE/vc/victorian-century-config.js"
test -f "$STAGE/vc/assets/map/provinces.png"
test -f "$STAGE/vc/assets/fonts/inter-700-num.woff2"
if grep -Fq 'id="root"' "$STAGE/vc/index.html"; then
  grep -Eq '/assets/index-[^"]+\.js' "$STAGE/vc/index.html"
else
  grep -Fq 'data-locale="en"' "$STAGE/vc/index.html"
  grep -Fq 'stateTraitFilters' "$STAGE/vc/index.html"
fi
grep -Fq '"terrainRuns":' "$STAGE/vc/map-data.js"
test -f "$STAGE/site-manifest.js"
test -f "$STAGE/app/site-manifest.js"
test -f "$STAGE/app/router.js"
test -f "$STAGE/seo-meta/meta-vic3.json"
test -f "$STAGE/robots.txt"
test -f "$STAGE/sitemap.xml"
test -f "$STAGE/assets/gallery/gallery-manifest.json"
for gallery_dir in thumb full poster video; do
  test -d "$STAGE/assets/gallery/$gallery_dir"
  test -n "$(ls -A "$STAGE/assets/gallery/$gallery_dir" 2>/dev/null)"
done
for dlc_icon in v3.webp dlc003.webp dlc004.webp dlc007.webp dlc008.webp dlc010.webp dlc011.webp dlc013.webp dlc014.webp dlc015.webp dlc016.webp dlc018.webp dlc019.webp; do
  test -f "$STAGE/assets/dlc/$dlc_icon"
done
test -f "$STAGE/app/loc-lookup/loc-lookup.meta.json"
test -f "$STAGE/app/loc-lookup/loc-lookup.zh-Hans.json"
test -f "$STAGE/app/loc-lookup/loc-lookup.en.json"
test -f "$STAGE/ra/data-index.js"
test -f "$STAGE/explorable-real-world-resources/data-index.js"
test -f "$STAGE/tr-rr-compat/data-index.js"

for expected_file in "$@"; do
  case "$expected_file" in
    ""|/*|../*|*/../*)
      echo "校验文件必须是站点内的相对路径：$expected_file" >&2
      exit 1
      ;;
  esac
  test -f "$STAGE/$expected_file"
done

if [ -e "$PREVIOUS" ]; then
  echo "回退目录已存在：$PREVIOUS" >&2
  exit 1
fi

if [ -d "$TARGET" ]; then
  mv "$TARGET" "$PREVIOUS"
fi
mv "$STAGE" "$TARGET"

printf 'vicdata deploy complete\nactive=%s\nprevious=%s\n' "$TARGET" "$PREVIOUS"
