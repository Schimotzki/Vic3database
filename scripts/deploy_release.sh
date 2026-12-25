#!/bin/sh
# 按 docs/RELEASING.md 的"只传明确清单"做法发布。需要用户明确授权后才可运行 switch。
#
# 用法（在仓库根目录运行）：
#   scripts/deploy_release.sh prepare <版本，如 1.6.003> <清单文件>
#   scripts/deploy_release.sh switch  <版本，如 1.6.003> <清单文件>
#   scripts/deploy_release.sh sync-server
#
# 清单文件：每行一个相对 site/ 的路径（如 app/boards.js、vc/index.html）。
# prepare：备份线上原件 -> cp -al 暂存目录 -> rsync 干跑 -> 正式传输（无 --delete / --inplace）
#          -> 核对暂存目录与线上"只有清单文件不同"。不影响线上。
# switch ：再核对一次线上与 prepare 时的基线一致 -> 原子切换 -> 核对回退目录与线上"只有清单文件不同"。
#
# 环境变量（优先从本地忽略文件 .env.deploy.local 读取，也可由外部环境变量覆盖）：
#   MSYS_BIN  MSYS2 的 usr/bin（必须用它自带的 ssh.exe 配 rsync.exe）
#   SSH_KEY / SSH_KNOWN_HOSTS / REMOTE / REMOTE_USER
set -eu

MODE=${1:?用法：deploy_release.sh prepare|switch <版本> <清单文件> | sync-server}

if [ -f .env.deploy.local ]; then
  # shellcheck disable=SC1091
  . ./.env.deploy.local
fi

: "${MSYS_BIN:?缺少 MSYS_BIN，请在 .env.deploy.local 或环境变量中配置（参考 .env.deploy.example）}"
: "${SSH_KEY:?缺少 SSH_KEY，请在 .env.deploy.local 或环境变量中配置（参考 .env.deploy.example）}"
: "${SSH_KNOWN_HOSTS:?缺少 SSH_KNOWN_HOSTS，请在 .env.deploy.local 或环境变量中配置（参考 .env.deploy.example）}"
: "${REMOTE:?缺少 REMOTE（形如 user@host），请在 .env.deploy.local 或环境变量中配置（参考 .env.deploy.example）}"
REMOTE_USER=${REMOTE_USER:-${REMOTE%@*}}

LIVE_ROOT=/var/www/vicdata
LIVE=$LIVE_ROOT/site
SSH_OPTS="-i $SSH_KEY -o IdentitiesOnly=yes -o UserKnownHostsFile=$SSH_KNOWN_HOSTS"
# -n：不读标准输入。否则在 while read 循环里 ssh 会吞掉循环的输入，只处理第一行。
rssh() { "$MSYS_BIN/ssh.exe" -n $SSH_OPTS "$REMOTE" "$@"; }

[ -d site ] || { echo "请在仓库根目录运行" >&2; exit 1; }

if [ "$MODE" = "sync-server" ]; then
  [ -f server/meta-server.mjs ] || { echo "本机缺少 server/meta-server.mjs" >&2; exit 1; }
  LOCAL_SHA=$(sha256sum server/meta-server.mjs | awk '{print $1}')
  rssh "mkdir -p $LIVE_ROOT/server && if [ -f $LIVE_ROOT/server/meta-server.mjs ]; then cp $LIVE_ROOT/server/meta-server.mjs $LIVE_ROOT/server/meta-server.mjs.bak-\$(date +%Y%m%d-%H%M%S); fi"
  "$MSYS_BIN/rsync.exe" -a --rsh="$MSYS_BIN/ssh.exe $SSH_OPTS" server/meta-server.mjs "$REMOTE:$LIVE_ROOT/server/meta-server.mjs"
  REMOTE_SHA=$(rssh "sha256sum $LIVE_ROOT/server/meta-server.mjs | awk '{print \$1}'")
  [ "$LOCAL_SHA" = "$REMOTE_SHA" ] || { echo "远端 meta-server.mjs 哈希不匹配：$LOCAL_SHA != $REMOTE_SHA" >&2; exit 1; }
  echo "OK：已同步 server/meta-server.mjs ($REMOTE_SHA)"
  exit 0
fi

VERSION=${2:?缺少版本号，例如 1.6.003}
LIST=${3:?缺少清单文件}
STAGE=/home/$REMOTE_USER/vicdata-stage-$(date +%Y%m%d)-$VERSION
WORK=../deploy-work/$VERSION

[ -f "$LIST" ] || { echo "清单文件不存在：$LIST" >&2; exit 1; }

# 校验被 gitignore 的关键运行时产物在本机完整存在，缺失时直接阻断部署
for runtime_file in \
  site/assets/gallery/gallery-manifest.json \
  site/assets/dlc/v3.webp \
  site/assets/dlc/dlc003.webp \
  site/assets/dlc/dlc004.webp \
  site/assets/dlc/dlc007.webp \
  site/assets/dlc/dlc008.webp \
  site/assets/dlc/dlc010.webp \
  site/assets/dlc/dlc011.webp \
  site/assets/dlc/dlc013.webp \
  site/assets/dlc/dlc014.webp \
  site/assets/dlc/dlc015.webp \
  site/assets/dlc/dlc016.webp \
  site/assets/dlc/dlc018.webp \
  site/assets/dlc/dlc019.webp \
  site/app/loc-lookup/loc-lookup.meta.json \
  site/app/loc-lookup/loc-lookup.zh-Hans.json \
  site/app/loc-lookup/loc-lookup.en.json \
  site/vc/data-index.js \
  site/ra/data-index.js \
  site/explorable-real-world-resources/data-index.js \
  site/tr-rr-compat/data-index.js; do
  [ -f "$runtime_file" ] || { echo "部署前校验失败：本机缺少运行时产物 $runtime_file" >&2; exit 1; }
done
for gallery_dir in thumb full poster video; do
  [ -d "site/assets/gallery/$gallery_dir" ] || { echo "部署前校验失败：本机缺少画廊资产目录 site/assets/gallery/$gallery_dir" >&2; exit 1; }
  [ -n "$(ls -A "site/assets/gallery/$gallery_dir" 2>/dev/null)" ] || { echo "部署前校验失败：画廊资产目录为空 site/assets/gallery/$gallery_dir" >&2; exit 1; }
done

# 清单里的文件必须都在本机，且被 git 版本标签对应的提交覆盖（site/vc 是被忽略的构建产物，例外）
while read -r f; do
  [ -z "$f" ] && continue
  [ -f "site/$f" ] || { echo "本机缺少 site/$f" >&2; exit 1; }
done < "$LIST"

mkdir -p "$WORK"
cp "$LIST" "$WORK/files.txt"
FILES=$(tr '\n' ' ' < "$LIST")

# 比较两个远端目录，只输出内容不同或单边存在的相对路径
remote_diff() {
  rssh "LC_ALL=C diff <(cd $1 && find . -type f -exec sha256sum {} + | LC_ALL=C sort -k2) <(cd $2 && find . -type f -exec sha256sum {} + | LC_ALL=C sort -k2) | grep '^[<>]' | awk '{print \$3}' | LC_ALL=C sort -u"
}
expected_list() { sed 's#^#./#' "$LIST" | LC_ALL=C sort -u; }

case "$MODE" in
  prepare)
    echo "== 线上基线哈希（清单文件）"
    # 清单里的新文件在线上还不存在：sha256sum 只列出已存在的，缺席的不报错（缺席本身也是基线的一部分）。
    rssh "cd $LIVE && { sha256sum $FILES 2>/dev/null; true; }" | tee "$WORK/live-baseline.txt"
    echo "== 备份线上原件 -> $WORK/live-originals"
    while read -r f; do
      [ -z "$f" ] && continue
      mkdir -p "$WORK/live-originals/$(dirname "$f")"
      # 只备份线上已存在的文件（新增文件没有原件）。
      if rssh "test -f $LIVE/$f"; then rssh "cat $LIVE/$f" > "$WORK/live-originals/$f"; fi
    done < "$LIST"
    echo "== 暂存目录 $STAGE"
    rssh "test ! -e $STAGE && cp -al $LIVE $STAGE"
    echo "== rsync 干跑"
    (cd site && "$MSYS_BIN/rsync.exe" -a --dry-run --itemize-changes --files-from="../$LIST" \
      --rsh="$MSYS_BIN/ssh.exe $SSH_OPTS" ./ "$REMOTE:$STAGE/")
    echo "== 正式传输"
    (cd site && "$MSYS_BIN/rsync.exe" -a --files-from="../$LIST" \
      --rsh="$MSYS_BIN/ssh.exe $SSH_OPTS" ./ "$REMOTE:$STAGE/")
    echo "== 核对：暂存目录与线上只有清单文件不同"
    remote_diff "$STAGE" "$LIVE" > "$WORK/stage-vs-live.txt"
    expected_list > "$WORK/expected.txt"
    if diff "$WORK/expected.txt" "$WORK/stage-vs-live.txt"; then
      echo "OK：差异恰为清单（$(wc -l < "$WORK/expected.txt") 个）。下一步：switch"
    else
      echo "不一致！暂存目录保留在 $STAGE，请排查后再继续" >&2
      exit 1
    fi
    ;;
  switch)
    rssh "cd $LIVE && { sha256sum $FILES 2>/dev/null; true; }" > "$WORK/live-now.txt"
    diff "$WORK/live-baseline.txt" "$WORK/live-now.txt" \
      || { echo "线上清单文件在 prepare 之后变了，停止" >&2; exit 1; }
    echo "== 原子切换"
    rssh "sh /home/$REMOTE_USER/deploy-vicdata.sh $STAGE" | tee "$WORK/switch.txt"
    PREVIOUS=$(sed -n 's#^previous=##p' "$WORK/switch.txt")
    [ -n "$PREVIOUS" ] || { echo "没读到回退目录" >&2; exit 1; }
    echo "== 核对：回退目录与线上只有清单文件不同"
    remote_diff "$PREVIOUS" "$LIVE" > "$WORK/previous-vs-live.txt"
    if diff "$WORK/expected.txt" "$WORK/previous-vs-live.txt"; then
      echo "OK：回退目录 $PREVIOUS"
      echo "== 探测并热重载 meta-server"
      rssh "if curl -fsS http://127.0.0.1:4180/healthz >/dev/null 2>&1; then pkill -HUP -f 'server/meta-server.mjs' || true; sleep 1; curl -fsS http://127.0.0.1:4180/healthz; echo ''; else echo '提示：远端 127.0.0.1:4180/healthz 暂不可达（如尚未接入 meta-server 可忽略）'; fi"
    else
      echo "回退目录与线上的差异不等于清单，请排查" >&2
      exit 1
    fi
    ;;
  *)
    echo "未知模式：$MODE" >&2
    exit 1
    ;;
esac
