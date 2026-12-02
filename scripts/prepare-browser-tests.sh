#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cli=(node --preserve-symlinks --preserve-symlinks-main node_modules/@playwright/test/cli.js)
if ! node --preserve-symlinks --input-type=module -e 'import {chromium} from "playwright"; const b=await chromium.launch(); await b.close();' 2>/dev/null; then
  "${cli[@]}" install --with-deps chromium
fi
node --preserve-symlinks --input-type=module -e 'import {chromium} from "playwright"; const b=await chromium.launch(); await b.close(); console.log("Chromium launch verified");'
