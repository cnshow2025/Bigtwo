#!/bin/sh
# 把 public/ 上線到 GitHub Pages（gh-pages 分支）
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo '還有沒 commit 的修改，請先 commit'; exit 1; }
V=$(git rev-parse --short HEAD)
URL=$(git remote get-url origin)
D=$(mktemp -d)
cp -R public/. "$D"
sed -i "s/__VERSION__/$V/" "$D/sw.js" "$D/config.js"
touch "$D/.nojekyll"
NAME=$(git config user.name); MAIL=$(git config user.email)
cd "$D"
git init -q -b gh-pages
git add -A
git -c user.name="$NAME" -c user.email="$MAIL" commit -qm "上線版本 $V"
git push -f "$URL" gh-pages
rm -rf "$D"
