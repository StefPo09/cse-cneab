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

# The image optimizer must work on this host (`sharp`), and a proxy in front of
# it must pass the Accept header on.
image_type="$(curl --fail --silent --show-error --connect-timeout 5 --max-time 30 \
  --header 'Accept: image/avif,image/webp' --output /dev/null --write-out '%{content_type}' \
  "$base_url/_next/image?url=%2Fcse-cneab-logo.png&w=128&q=75")"
[[ "$image_type" == image/avif ]] || { echo "Image optimizer answered $image_type" >&2; exit 1; }
# An approved remote image: fails if the server cannot reach the school site.
fetch '/_next/image?url=https%3A%2F%2Fcneab.ro%2Fwp%2Fwp-content%2Fuploads%2F2023%2F09%2Fsediul-principal-1.jpeg&w=640&q=75' >/dev/null
rejected="$(curl --silent --connect-timeout 5 --max-time 20 --output /dev/null --write-out '%{http_code}' \
  "$base_url/_next/image?url=https%3A%2F%2Fexample.com%2Fa.png&w=640&q=75")"
[[ "$rejected" == 400 ]] || { echo "Unapproved image host answered $rejected" >&2; exit 1; }
echo "OK image optimizer"

manifest="$(fetch /manifest.webmanifest)"
python3 -c '
import json
import sys

payload = json.load(sys.stdin)
assert payload.get("name")
assert payload.get("display") == "standalone"
' <<<"$manifest"
echo "OK PWA manifest"
