# StockSync AI — Batch 11: Discrepancy Investigation and Reconciliation

## Included
- `InventoryDiscrepancy` and `InventoryDiscrepancyEvidence` Prisma models.
- Additive migration `20261225200000_inventory_discrepancy_investigations`.
- One investigation is created when a stock count is submitted for each non-zero movement-adjusted variance.
- Investigation findings, root cause, evidence descriptions, optional external evidence URLs, active shop-member assignment, submit, approve and reject workflow.
- Manager-only Discrepancies page and shop-scoped APIs.
- Stock-count posting requires an approved investigation for every non-zero movement-aware adjustment, and the approved proposal must still equal the final adjustment.
- Approved corrections continue through the existing `applyInventoryMovement` ledger path. The investigation is marked POSTED in the same transaction.

## Notes
- Evidence is stored as a description plus optional reference URL/filename. Binary file uploads are not included.
- Stock-count approval remains a separate required approval. Discrepancy approval does not itself change stock.
- Historical stock-count records are not rewritten. If a count was already approved before this batch, its discrepancy cases are created safely on the first POST attempt; that attempt then stops so the cases can be investigated and approved.
- Apply with `npx prisma migrate deploy`; do not run reset, `db push`, or seed.
