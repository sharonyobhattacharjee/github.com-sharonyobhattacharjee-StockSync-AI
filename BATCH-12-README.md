# StockSync AI — Batch 12: Inventory Intelligence, Alerts, Reports and Final QA

## Included

- Explainable inventory intelligence using existing product, sales, movement, location-balance and discrepancy records.
- Replenishment estimates based on completed sales over the previous 30 days, a 14-day target coverage window, and the configured safety-stock quantity.
- Unusual movement signals when a product's latest movement is at least 10 units and at least three times its recent median movement size (with at least three baseline movements).
- Repeated active discrepancy patterns (two or more open, investigating or submitted cases for a product in the previous 90 days).
- Batch expiry-risk detection when shop expiry tracking is enabled, using the configured expiry alert window.
- Inventory Intelligence report page at `/reports/intelligence` and read-only API at `/api/reports/intelligence`.
- Recent inventory movement history and location/stock-condition snapshots.
- Worker-generated SYSTEM notifications for unusual movements and repeated discrepancy patterns.
- Manual worker job queuing now uses the shared duplicate-aware queue helper.
- Standalone worker now uses the same shared claim/recovery/processing implementation as the cron endpoint.
- Unit tests for anomaly and replenishment calculations.

## Database safety

This batch does not modify `prisma/schema.prisma` and does not add a database migration. It reads existing records and creates notifications/activity records using existing tables. It does not alter stock, create purchase orders, approve discrepancies, or post ledger adjustments.

## Operational notes

- Intelligence signals are review prompts, not proof of theft, fraud or loss.
- Replenishment is an estimate, not an automatic purchase order.
- Movement anomaly detection requires at least four recorded movements per product in the 30-day window.
- The report shows at most 100 recent movement rows and 100 location/product balance rows; the underlying data is not truncated or changed.
- Expiry-risk alerts use existing ProductBatch lot/expiry records and are only active when the shop's expiry-tracking setting is enabled. They do not automatically dispose of or adjust stock.

## Validation commands

```bash
npm test
npm run typecheck
npm run build
```

No Prisma migration is required. `npx prisma validate` and `npx prisma generate` can still be run as schema/client checks, but this batch does not change the schema.
