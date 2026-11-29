#!/usr/bin/env bash
set -euo pipefail

# Read PostToolUse JSON payload from stdin
payload="$(cat)"

# Extract file path from toolCall.args.Path (used by write_file and edit_file)
file_path="$(python3 -c '
import json, sys
try:
    data = json.loads(sys.argv[1])
    args = data.get("toolCall", {}).get("args", {})
    print(args.get("Path", ""))
except Exception:
    pass
' "$payload")"

if [[ -z "$file_path" || ! -f "$file_path" ]]; then
  echo "{}"
  exit 0
fi

ext="${file_path##*.}"
base="$(basename "$file_path")"

run_if_exists() {
  local cmd="$1"
  shift
  if command -v "$cmd" >/dev/null 2>&1; then
    "$cmd" "$@" >/dev/null 2>&1 || true
  fi
}

case "$base" in
  Dockerfile|Dockerfile.*)
    run_if_exists hadolint "$file_path"
    echo "{}"
    exit 0
    ;;
esac

case "$ext" in
  py)
    run_if_exists ruff check --fix "$file_path"
    run_if_exists ruff format "$file_path"
    ;;
  js|jsx|ts|tsx)
    run_if_exists biome check --write "$file_path"
    ;;
  lua)
    run_if_exists stylua "$file_path"
    ;;
  rs)
    run_if_exists rustfmt "$file_path"
    ;;
  toml)
    run_if_exists taplo fmt "$file_path"
    ;;
  md|html|scss|css)
    run_if_exists prettier --write "$file_path"
    ;;
  sh)
    run_if_exists shfmt -i 2 -w "$file_path"
    ;;
  glsl|vert|frag)
    run_if_exists clang-format -i "$file_path"
    ;;
esac

echo "{}"
