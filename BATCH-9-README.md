# StockSync AI — Batch 9: Barcode Operations

## Included
- Shop-scoped barcode/SKU lookup for products and variants.
- USB/Bluetooth keyboard-wedge scanner support (scanner sends code and Enter).
- Manual code entry fallback.
- Location-level stock visibility after a successful scan.
- Recent scan audit history and idempotent scan-event recording.
- Duplicate-match detection: ambiguous codes return HTTP 409.
- Existing barcode fields, uniqueness checks and label-preview functionality are retained.

## Important scope note
A scan is a lookup and audit event only. It does not silently change inventory. Purchase receiving, transfer dispatch/receipt and other stock-changing workflows remain governed by their existing audited operations and are not automatically posted by scanning in this batch. Camera scanning and barcode label-print route integration are not introduced here.

## Migration
`20261225200000_barcode_scan_workflows` adds the BarcodeScanEvent table and indexes. It does not alter or delete existing inventory data.
