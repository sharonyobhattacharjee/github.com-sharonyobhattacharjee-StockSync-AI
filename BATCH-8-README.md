# StockSync AI — Batch 8: Location-Based Inventory

## Database changes
- Adds `InventoryLocation` for shop storage areas.
- Adds `InventoryBalance` with sellable, reserved, damaged, quarantined, returned-awaiting-inspection, and in-transit quantities per product/location.
- Adds `StockConditionMovement` as an idempotent audit record for condition changes.
- Adds `InventoryMovement.locationId`.
- Creates a `Main Store` default location for every existing shop and copies each existing `Product.stockQty` into that location's `sellableQty`. Existing product quantities and historical movement snapshots are not rewritten.

## New API routes
- `GET/POST /api/inventory/locations` — list and create storage locations.
- `GET /api/inventory/balances?locationId=...` — view location balances (omit locationId for all locations).
- `POST /api/inventory/conditions` — move quantity between stock conditions at one location. `fromCondition` and `toCondition` values: `SELLABLE`, `RESERVED`, `DAMAGED`, `QUARANTINED`, `RETURNED_AWAITING_INSPECTION`, `IN_TRANSIT`.
- `POST /api/inventory/relocate` — move sellable quantity between two locations within the same shop.

## Compatibility
- `Product.stockQty` remains the shop-wide sellable total for compatibility with existing checkout, product, and reporting code.
- The central inventory ledger now updates both `Product.stockQty` and the relevant location's sellable balance in the same transaction.
- Existing product creation initializes a location balance and opening-stock ledger movement.
- Existing inventory movement calls default to the shop's Main Store location.

## Apply safely
1. Back up the PostgreSQL database.
2. Overlay the ZIP files into the existing project, preserving paths.
3. Run `npx prisma validate`.
4. Run `npx prisma generate`.
5. Run `npx prisma migrate deploy`.
6. Run `npm run typecheck`, `npm test`, and `npm run build`.

Do not run `prisma migrate reset`, `prisma db push`, or seed commands. The migration is additive and preserves existing records.

## Current scope note
- This batch provides location setup, location balance visibility, sellable-stock relocation, and stock-condition transition APIs.
- Existing sales/purchase/transfer workflows still default to Main Store unless their caller explicitly supplies a location. A later workflow/UI pass should expose location selection in receiving, checkout, stock counts, and branch-transfer screens before treating those workflows as location-selectable end to end.
