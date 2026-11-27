#!/usr/bin/env bash
set -euo pipefail

if [ ! -d dist ]; then
  echo "dist/ not found. Run npm run build first."
  exit 1
fi

patterns=(
  'sb_secret_[A-Za-z0-9_-]{20,}'
  're_[A-Za-z0-9]{20,}'
  'GEMINI_API_KEY'
  'GROQ_API_KEY'
  'SUPABASE_SECRET_KEY'
  'VAPID_PRIVATE_KEY'
  'RESEND_API_KEY'
)

failed=0
for pattern in "${patterns[@]}"; do
  if grep -RInE --binary-files=without-match "$pattern" dist >/tmp/tracker-secret-scan.txt 2>/dev/null; then
    echo "Potential secret found: $pattern"
    cat /tmp/tracker-secret-scan.txt
    failed=1
  fi
done

if [ "$failed" -eq 1 ]; then
  echo "Refusing to deploy: a server secret appears in the client bundle."
  exit 1
fi

echo "Secret scan passed: dist/ contains no known server secret patterns."
