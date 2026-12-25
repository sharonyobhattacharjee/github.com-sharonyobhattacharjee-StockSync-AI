#!/bin/bash

# StockSync AI — Comprehensive Final Audit
# Read-only with respect to PostgreSQL data.
# Does not run migrations, seeds, resets or database writes.

set -u

REPORT="StockSync-Final-Audit-$(date +%Y%m%d-%H%M%S).txt"
PASS=0
FAIL=0
WARN=0

exec > >(tee "$REPORT") 2>&1

echo "======================================================"
echo "          STOCKSYNC AI — FINAL PROJECT AUDIT"
echo "======================================================"
echo "Date: $(date)"
echo "Directory: $(pwd)"
echo

check() {
  NAME="$1"
  shift

  echo
  echo "------------------------------------------------------"
  echo "CHECK: $NAME"
  echo "------------------------------------------------------"

  if "$@"; then
    echo "RESULT: PASS"
    PASS=$((PASS + 1))
  else
    echo "RESULT: FAIL"
    FAIL=$((FAIL + 1))
  fi
}

warn_check() {
  NAME="$1"
  shift

  echo
  echo "------------------------------------------------------"
  echo "CHECK: $NAME"
  echo "------------------------------------------------------"

  if "$@"; then
    echo "RESULT: PASS"
    PASS=$((PASS + 1))
  else
    echo "RESULT: WARNING — requires manual attention"
    WARN=$((WARN + 1))
  fi
}

echo "1. BASIC ENVIRONMENT"
echo "Node: $(node --version 2>&1)"
echo "NPM: $(npm --version 2>&1)"
echo "Operating system: $(uname -a)"
echo

check "Project package.json exists" test -f package.json
check "Prisma schema exists" test -f prisma/schema.prisma
check "Prisma migrations directory exists" test -d prisma/migrations
check "Next.js app directory exists" test -d app
check "Source library exists" test -d lib
check "Components directory exists" test -d components
check "Tests directory exists" test -d tests
check "Environment example exists" test -f .env.example

warn_check "Local .env file exists" test -f .env
warn_check "node_modules exists" test -d node_modules

echo
echo "2. PROJECT CONFIGURATION"

check "Package scripts can be read" node -e '
const p=require("./package.json");
for (const s of ["test","typecheck","lint","build"]) {
 if (!p.scripts || !p.scripts[s]) {
   console.error("Missing script:",s);
   process.exitCode=1;
 }
}
'

check "Batch 12 intelligence module exists" test -f lib/inventory-intelligence.ts
check "Batch 12 notifications module exists" test -f lib/notifications.ts
check "Batch 12 worker module exists" test -f lib/worker.ts
check "Batch 12 intelligence API exists" test -f app/api/reports/intelligence/route.ts
check "Batch 12 intelligence page exists" test -f 'app/(app)/reports/intelligence/page.tsx'
check "Batch 12 intelligence tests exist" test -f tests/lib/inventory-intelligence.test.ts

echo
echo "3. DEPENDENCY INTEGRITY"

check "NPM dependency tree" npm ls --depth=0

echo
echo "4. PRISMA VALIDATION"

check "Prisma schema validation" npx prisma validate
check "Prisma client generation" npx prisma generate

echo
echo "5. DATABASE MIGRATION STATUS"
echo "This checks migration status only. It does not deploy migrations."

warn_check "Prisma migration status" npx prisma migrate status

echo
echo "6. AUTOMATED TESTS"

check "Complete automated test suite" npm test

echo
echo "7. TYPESCRIPT"

check "TypeScript typecheck" npm run typecheck

echo
echo "8. CODE QUALITY"

check "ESLint" npm run lint

echo
echo "9. PRODUCTION BUILD"

check "Next.js production build" npm run build

echo
echo "10. SECURITY AND CONFIGURATION REVIEW"

echo "Checking for accidentally tracked environment files..."
if git ls-files 2>/dev/null | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then
  echo "RESULT: WARNING — tracked environment file detected"
  WARN=$((WARN + 1))
else
  echo "RESULT: PASS — no tracked environment files detected"
  PASS=$((PASS + 1))
fi

echo
echo "Checking for obvious placeholder markers in application source..."
if grep -RInE 'TODO|FIXME|IMPLEMENT[[:space:]_-]*ME' app lib components prisma worker \
  --exclude-dir=node_modules --exclude='*.map' 2>/dev/null; then
  echo "RESULT: WARNING — review the markers above; not all are defects"
  WARN=$((WARN + 1))
else
  echo "RESULT: PASS — no obvious placeholder markers found"
  PASS=$((PASS + 1))
fi

echo
echo "======================================================"
echo "               FINAL AUDIT VERDICT"
echo "======================================================"
echo "Passed checks:   $PASS"
echo "Failed checks:   $FAIL"
echo "Warnings:        $WARN"
echo

if [ "$FAIL" -eq 0 ] && [ "$WARN" -eq 0 ]; then
  echo "VERDICT: AUTOMATED CHECKS PASSED"
  echo "No failures or warnings were reported."
elif [ "$FAIL" -eq 0 ]; then
  echo "VERDICT: CONDITIONAL PASS"
  echo "No failed checks, but warnings require review."
else
  echo "VERDICT: NOT READY"
  echo "One or more checks failed. Resolve them before sign-off."
fi

echo
echo "Full report saved to:"
echo "$(pwd)/$REPORT"
echo
echo "IMPORTANT:"
echo "Passing this audit does not prove every user workflow works."
echo "Manual end-to-end, permissions, concurrency and UI testing"
echo "are still required before declaring the product complete."
echo "======================================================"

