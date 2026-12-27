#!/bin/bash
# 在 Oracle 实例 word-guard-web 上以 root 执行一次，升级 /usr/local/bin/update-word-guard.sh
# 使其支持先原子拉取 dist/assets/*（按 assets-manifest.json），再替换 index.html。
# 升级完成后，在 .github/workflows/deploy.yml 的 build 步骤添加 env: SPLIT_BUILD: "1" 即可一键开启 5 KB 首屏拆包。
set -euo pipefail

TARGET="/usr/local/bin/update-word-guard.sh"
cp -f "$TARGET" "${TARGET}.bak"

python3 - <<'PY'
p = "/usr/local/bin/update-word-guard.sh"
s = open(p, "r", encoding="utf-8").read()
marker = "# 2a. Sync code-split dist/assets/*"
if marker not in s:
    old = 'if curl -fsSL --max-time 30 "$PAGES_BASE/index.html" -o "$WEB_ROOT/index.html.new" && grep -q "单词守卫" "$WEB_ROOT/index.html.new"; then\n  mv -f "$WEB_ROOT/index.html.new" "$WEB_ROOT/index.html"'
    new = '''# 2a. Sync code-split dist/assets/* listed in assets-manifest.json BEFORE swapping index.html
ASSETS_OK=1
if curl -fsSL --max-time 20 "$PAGES_BASE/assets-manifest.json" -o /tmp/wg-assets-manifest.json 2>/dev/null; then
  mkdir -p "$WEB_ROOT/assets"
  for f in $(python3 -c 'import json; d=json.load(open("/tmp/wg-assets-manifest.json")); print("\\n".join(d.get("files",[])))' 2>/dev/null || true); do
    [ -z "$f" ] && continue
    if [ ! -f "$WEB_ROOT/assets/$f" ]; then
      if curl -fsSL --max-time 30 "$PAGES_BASE/assets/$f" -o "$WEB_ROOT/assets/$f.new"; then
        mv -f "$WEB_ROOT/assets/$f.new" "$WEB_ROOT/assets/$f"
      else
        rm -f "$WEB_ROOT/assets/$f.new"
        ASSETS_OK=0
        break
      fi
    fi
  done
  rm -f /tmp/wg-assets-manifest.json
  find "$WEB_ROOT/assets" -type f -mtime +14 -delete 2>/dev/null || true
fi

if [ "$ASSETS_OK" -eq 1 ] && curl -fsSL --max-time 30 "$PAGES_BASE/index.html" -o "$WEB_ROOT/index.html.new" && grep -q "单词守卫" "$WEB_ROOT/index.html.new"; then
  mv -f "$WEB_ROOT/index.html.new" "$WEB_ROOT/index.html"'''
    assert old in s, "Expected anchor not found in /usr/local/bin/update-word-guard.sh"
    s = s.replace(old, new, 1)
    open(p, "w", encoding="utf-8").write(s)
    print("PATCHED_OK")
else:
    print("ALREADY_PATCHED")
PY

bash -n "$TARGET"
echo "Oracle sync script upgraded successfully!"
