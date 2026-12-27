#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! "$1" =~ ^https?:// ]]; then
  echo "Usage: bash scripts/deployment-smoke-check.sh https://site.example" >&2
  exit 2
fi

base_url="${1%/}"

fetch() {
  curl \
    --fail \
    --silent \
    --show-error \
    --location \
    --connect-timeout 5 \
    --max-time 20 \
    --retry 3 \
    --retry-delay 2 \
    "$base_url$1"
}

health="$(fetch /api/v1/health/ready)"
python3 -c '
import json
import sys

payload = json.load(sys.stdin)
assert payload.get("status") == "ok"
assert payload.get("database") == "connected"
' <<<"$health"
echo "OK API readiness"

posts="$(fetch /api/v1/posts?limit=1)"
python3 -c '
import json
import sys

assert isinstance(json.load(sys.stdin), list)
' <<<"$posts"
echo "OK public API"

sitemap="$(fetch /sitemap.xml)"
python3 -c '
import sys
from xml.etree import ElementTree

root = ElementTree.parse(sys.stdin).getroot()
assert root.tag.rsplit("}", 1)[-1] in {"urlset", "sitemapindex"}
' <<<"$sitemap"
echo "OK sitemap"

manifest="$(fetch /manifest.webmanifest)"
python3 -c '
import json
import sys

payload = json.load(sys.stdin)
assert payload.get("name")
assert payload.get("display") == "standalone"
' <<<"$manifest"
echo "OK PWA manifest"
