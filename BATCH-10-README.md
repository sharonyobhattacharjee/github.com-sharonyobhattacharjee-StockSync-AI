# StockSync AI — Batch 10: Physical Stock Audits and Discrepancy Detection

## Included
- Location-specific stock count creation and location-level sellable stock snapshots.
- Existing blind-count, submit, approve, post and cancel workflow preserved.
- Shortage / excess / matched discrepancy classification in serialized count lines.
- Movement-aware variance calculation scoped to the audited location for new location-specific counts.
- Location shown in stock count list and detail UI.
- Additive Prisma migration; historical stock counts remain location-less rather than being incorrectly assigned to a location.

## Important behavior
- Detecting a discrepancy does not change inventory.
- Inventory is adjusted only when an authorised manager/admin posts an approved count.
- Existing historical stock counts with `locationId = NULL` retain the legacy shop-wide movement reconciliation behavior.
- New counts use the selected active location, defaulting to the shop's active default location.

## Apply
Overlay the ZIP into the project root, run `npx prisma validate`, `npx prisma generate`, `npx prisma migrate deploy`, `npm test`, `npm run typecheck`, and `npm run build`.
Do not run `prisma migrate reset`, `prisma db push`, or seed commands.
