# StockSync AI
live- https://stocksync-p4ovyh02e-sharonyobhattacharjees-projects.vercel.app/login

**Inventory-aware point of sale and retail operations platform**

StockSync AI is a full-stack retail operations application built with
Next.js, TypeScript, Prisma and PostgreSQL. It brings checkout, sales,
purchasing, inventory control, stock audits, discrepancy investigation,
staff access, reporting and operational intelligence into one
application.

The system is designed around traceable business operations: inventory
changes are recorded as movements, sensitive actions are
permission-checked, and physical stock differences can be investigated
before reconciliation.

> **Project status:** The repository has passed its reported automated
> validation run: 77 tests across 18 test files, TypeScript
> type-checking, Prisma validation, migration-status check and a Next.js
> production build. Manual end-to-end testing and deployment-specific
> security checks are still required before describing any deployment as
> production-ready.

------------------------------------------------------------------------

## Contents

-   [Highlights](#highlights)
-   [Application modules](#application-modules)
-   [Inventory integrity and
    reconciliation](#inventory-integrity-and-reconciliation)
-   [Inventory intelligence](#inventory-intelligence)
-   [Roles and access control](#roles-and-access-control)
-   [Application routes](#application-routes)
-   [Technology stack](#technology-stack)
-   [Architecture overview](#architecture-overview)
-   [Getting started](#getting-started)
-   [Environment configuration](#environment-configuration)
-   [Database and migrations](#database-and-migrations)
-   [Background worker](#background-worker)
-   [Testing and quality checks](#testing-and-quality-checks)
-   [Project structure](#project-structure)
-   [Operational and security notes](#operational-and-security-notes)
-   [Known scope and limitations](#known-scope-and-limitations)
-   [Contributing](#contributing)

------------------------------------------------------------------------

## Highlights

-   POS checkout with product search, barcode input, split payments and
    printable receipts.
-   Parked sales and resumable checkout workflows.
-   Offline checkout drafts and queued sale replay with request
    idempotency.
-   Product catalogue, categories, variants, images, barcodes, batches
    and expiry information.
-   Inventory balances by shop and storage location, with
    stock-condition tracking.
-   Inventory movement ledger and reason-coded stock operations.
-   Physical stock counts, discrepancy detection, investigation and
    controlled reconciliation.
-   Purchase orders, receiving, supplier invoices, supplier payments and
    supplier returns.
-   Customer records, loyalty ledger, credit sales and receivable
    payments.
-   Register opening, cash movements, closing reconciliation and shift
    review.
-   GST-aware sales and purchase records, GST reporting and invoice tax
    breakdowns.
-   Role-based staff access, account controls and activity/audit
    visibility.
-   Sales, inventory, profit, cashier and inventory-intelligence
    reports.
-   Background jobs and notifications for supported operational alerts.

## Application modules

### 1. Point of sale and checkout

-   Scanner-first checkout with lookup by product name, SKU or barcode.
-   Add products to a cart and update quantities.
-   Multiple payment lines and payment-method breakdowns.
-   Customer attachment and customer credit sale support.
-   Manual and loyalty discounts where permitted.
-   Park, resume and manage saved checkout carts.
-   Offline checkout draft persistence and queued-sale replay.
-   Idempotent replay using a client request identifier to reduce
    duplicate sales during reconnect.
-   Printable receipts, receipt reprints and refund/adjustment receipts.
-   Sale refund, exchange/adjustment and void workflows subject to
    permissions and business rules.

**Offline scope:** Offline functionality is focused on checkout drafts
and queued sale replay. It is not a claim that the entire application is
a full offline-first PWA. Offline replay can require cashier review if
stock, price or product state has changed since the sale was queued.

### 2. Products and catalogue

-   Product and category management.
-   Product SKU and barcode information.
-   Product variants with variant-level SKU/barcode support.
-   Product images and printable barcode labels.
-   Product pricing and cost history.
-   Units of measure and pack-to-base conversions.
-   Product batch and expiry records.
-   Product-level HSN/SAC and GST configuration.
-   Archive-oriented handling for products with historical transactions.

### 3. Inventory management

-   Shop-wise and storage-location-wise inventory visibility.
-   Default and additional inventory locations.
-   Available, reserved, damaged, quarantined, in-transit and
    returned-awaiting-inspection stock classifications, as represented
    by the application's inventory model and workflows.
-   Inventory movement history with reason-coded changes.
-   Controlled inventory adjustments.
-   Stock relocation between locations.
-   Low-stock visibility and inventory exports.
-   Product batch and expiry information where configured.

Inventory is intended to be changed through business operations and
ledger-backed movements rather than silent edits to a displayed
quantity.

### 4. Physical stock audits and discrepancies

-   Create and manage physical stock counts.
-   Record counted quantities and compare them with system quantities.
-   Blind-count support where configured.
-   Submit and approve stock counts through the workflow.
-   Identify stock variances.
-   Create and manage discrepancy cases.
-   Assign investigators and record findings.
-   Add evidence descriptions and reference URLs.
-   Submit findings for review.
-   Approve or reject investigations through authorised roles.
-   Reconcile approved discrepancies through inventory ledger
    operations.

Evidence references are metadata; the discrepancy workflow should not be
interpreted as a general-purpose binary file-evidence storage service.

### 5. Purchasing and suppliers

-   Supplier directory and supplier details.
-   Purchase order creation and lifecycle tracking.
-   Full and partial purchase receiving.
-   Purchase invoice details and purchase GST snapshots.
-   Supplier payment and accounts-payable records.
-   Supplier returns, return items and credit-memo tracking.
-   Stock receiving integrated with inventory operations.

### 6. Sales, returns and customers

-   Sales history and sale details.
-   Customer directory and customer information.
-   Customer association with sales.
-   Customer purchase history and spend summaries.
-   Customer returns, refunds and sale adjustments.
-   Customer credit sales, due dates and outstanding balances.
-   Receivable payments and customer credit ledger.
-   Loyalty points ledger and supported earn/redeem flows.

### 7. Register and cash operations

-   Open a register session with an opening float.
-   Record supported cash movements such as payouts, cash drops and
    petty cash.
-   Track cash sales and refunds associated with the session.
-   Close a register with denomination counting.
-   Compare expected and actual cash and record over/short variance.
-   Manager review and approval of closeout.
-   Controlled session reopen with audit notes where permitted.
-   Register history and printable Z-read/end-of-shift summaries.

A register session is required for cash payments where the application
enforces that rule. Non-cash payment methods can follow their own
checkout validation.

### 8. GST and India localisation

-   Indian rupee display and formatting.
-   India-oriented date and time presentation.
-   Shop and customer state information for place-of-supply handling.
-   Product-level HSN/SAC and GST rates.
-   Intra-state CGST/SGST and inter-state IGST calculations.
-   Tax-inclusive and tax-exclusive product pricing support.
-   Sale tax snapshots and GST invoice breakdowns.
-   Purchase GST details and operational input-tax reporting.

**Tax responsibility:** Reports and calculations are operational
application features. They do not independently determine legal
input-tax-credit eligibility, replace professional tax review, or submit
statutory returns. Businesses must validate their product
classifications, GST rates, place-of-supply configuration and invoices
with qualified guidance.

### 9. Reports and analytics

-   Sales summaries and sales trends.
-   Sales totals by time period, item, category and payment method where
    available.
-   Inventory summaries, stock valuation and movement information.
-   Low-stock and slow-moving inventory views.
-   Profit and margin reporting based on the application's available
    cost basis.
-   Cashier and register-session reporting.
-   GST reporting.
-   Inventory intelligence report with stock signals, recent movements,
    location balances and replenishment estimates.

Reported profit is an estimate based on the cost information available
to the application. It should not be treated as audited accounting
profit.

### 10. Notifications and background work

-   Notification centre with read/unread state.
-   Low-stock and supported operational notifications.
-   Worker jobs for supported recurring or queued tasks.
-   Worker processing shared between the standalone worker and cron
    endpoint.
-   Duplicate-aware job queueing and stale-running-job recovery.

The worker must be run or scheduled in the deployment environment for
background tasks that depend on it.

------------------------------------------------------------------------

## Inventory integrity and reconciliation

StockSync AI uses inventory movement and balance models to support
traceable stock operations.

The domain includes:

-   Inventory locations and inventory balances.
-   Inventory movements and movement reasons.
-   Stock-condition movements.
-   Stock counts and stock-count items.
-   Inventory discrepancy cases and evidence metadata.
-   Product batches and expiry information.
-   Stock transfers and transfer items.

Important safeguards implemented across the inventory workflows include
movement records, balance snapshots where available, duplicate-operation
protection and controlled reconciliation.

Historical balance snapshots cannot be reconstructed when the original
transaction did not record enough information. Such historical gaps
should not be filled with invented values.

A discrepancy is not automatically proof of theft, fraud or employee
misconduct. It is a signal requiring investigation and authorised
review.

## Inventory intelligence

The intelligence module is explainable and uses existing application
records. It does not require an external generative-AI service.

Current signals include:

-   **Replenishment estimates:** use completed sales from the preceding
    30 days, a 14-day target coverage window and configured safety
    stock.
-   **Unusual movement signals:** flag a latest movement of at least 10
    units and at least three times the recent median movement size,
    subject to the baseline movement requirement.
-   **Repeated discrepancy patterns:** identify products with at least
    two active discrepancy cases in the preceding 90 days.
-   **Expiry-risk signals:** use existing product batch/expiry records
    when expiry tracking is enabled and the shop's configured alert
    window applies.
-   **Location and movement context:** provide recent movement and
    location/stock-condition snapshots for review.

These are review prompts, not definitive findings. Replenishment
suggestions are estimates and do not automatically create or submit
purchase orders. The intelligence report limits the number of recent
movement and location/product rows displayed for performance; it does
not delete or truncate underlying records.

Route: `/reports/intelligence`

Read-only report API: `/api/reports/intelligence`

------------------------------------------------------------------------

## Roles and access control

The application includes these primary shop roles:

  -----------------------------------------------------------------------
  Role                                Typical responsibility
  ----------------------------------- -----------------------------------
  `ADMIN`                             Business administration, staff
                                      management, sensitive settings and
                                      broad reporting access.

  `MANAGER`                           Day-to-day store operations,
                                      inventory, purchasing, supplier and
                                      authorised approval workflows.

  `CASHIER`                           Checkout, sales and permitted
                                      register operations.
  -----------------------------------------------------------------------

Permissions are also checked for sensitive actions such as refunds,
voids, product editing, inventory adjustments, reports, purchase-cost
visibility and staff management. The server-side permission checks are
authoritative; hiding a button in the interface is not sufficient access
control.

### Initial administrator

The first user who completes the application's initial shop onboarding
is assigned the `ADMIN` shop role by the onboarding flow. The role
belongs to the user's shop membership; it is not a universal default
login.

There is no safe universal administrator email/password. Do not publish
credentials from a local seed or development database. For an existing
installation, verify the active `ADMIN` membership in the database or
use the application's authorised staff-management workflow.

------------------------------------------------------------------------

## Application routes

The following are the principal user-facing routes present in the
application.

  Route                           Purpose
  ------------------------------- ------------------------------------------
  `/login`                        Sign in
  `/signup`                       Account registration
  `/forgot-password`              Request password reset
  `/reset-password`               Reset password
  `/verify-email`                 Email verification
  `/onboard`                      Initial shop setup
  `/dashboard`                    Store dashboard and operational overview
  `/checkout`                     POS checkout
  `/sales`                        Sales history
  `/sales/[id]`                   Sale details
  `/sales/[id]/receipt`           Sale receipt
  `/sales/[id]/refund`            Refund workflow
  `/sales/[id]/void`              Void workflow
  `/returns`                      Return history and operations
  `/parked-sales`                 Saved/parked checkouts
  `/products`                     Product catalogue
  `/categories`                   Product categories
  `/scanner`                      Barcode scanning workflow
  `/inventory`                    Inventory and stock operations
  `/locations`                    Inventory locations
  `/stock-counts`                 Physical stock counts
  `/stock-counts/[id]`            Stock-count details
  `/discrepancies`                Discrepancy investigation
  `/purchases`                    Purchase orders and receiving
  `/suppliers`                    Supplier management
  `/transfers`                    Stock transfers
  `/customers`                    Customer records
  `/register/open`                Open register
  `/register/close`               Close register
  `/register/history`             Register history
  `/reports`                      Reports overview
  `/reports/sales`                Sales reporting
  `/reports/inventory`            Inventory reporting
  `/reports/profit`               Profit reporting
  `/reports/cashier`              Cashier reporting
  `/reports/gst`                  GST reporting
  `/reports/intelligence`         Inventory intelligence
  `/staff`                        Staff management
  `/activity`                     Operational activity
  `/settings`                     Shop settings
  `/print/barcode-labels`         Barcode label printing
  `/print/receipt/test`           Receipt/thermal print test
  `/print/register-z-read/[id]`   Register closeout summary

The application also exposes API route handlers under `/api`, including
authentication, products, sales, purchases, inventory, stock counts,
discrepancies, notifications, reports, transfers, staff, register
sessions and worker operations.

------------------------------------------------------------------------

## Technology stack

  Layer                          Technology
  ------------------------------ -----------------------------------------
  Web framework                  Next.js 16.1.1 App Router
  UI                             React 19
  Language                       TypeScript 5
  Database                       PostgreSQL
  ORM                            Prisma 6
  Authentication                 Auth.js / NextAuth credentials provider
  Validation                     Zod
  Styling                        Tailwind CSS 4
  Motion                         Framer Motion
  Unit/integration test runner   Vitest
  Background worker              TypeScript worker using `ts-node`

------------------------------------------------------------------------

## Architecture overview

-   **App Router (`app/`)** contains user-facing pages, layouts and API
    route handlers.
-   **Components (`components/`)** contain reusable UI and domain
    workflow components.
-   **Business logic (`lib/`)** contains inventory, sales, purchases,
    permissions, reporting, GST, notifications, worker and other domain
    operations.
-   **Prisma (`prisma/`)** contains the database schema, migration
    history and optional development seed script.
-   **Worker (`worker/`)** contains the standalone background worker
    entry point.
-   **Auth configuration (`auth.ts`)** configures authentication and
    session behaviour.
-   **Proxy (`proxy.ts`)** contains the application proxy/route
    protection entry point.

The database schema models users, shops and memberships; products and
variants; customers; sales and payments; register sessions and cash
movements; purchases and suppliers; inventory locations, balances and
movements; stock counts and discrepancies; transfers; loyalty and credit
ledgers; notifications; activity and authentication audit logs; tokens;
settings; and worker jobs.

------------------------------------------------------------------------

## Getting started

### Prerequisites

Install:

-   Node.js compatible with the project's Next.js version (the reported
    development environment used Node.js 24).
-   npm.
-   PostgreSQL.
-   Git, if cloning the repository.

### 1. Install dependencies

``` bash
npm install
```

### 2. Configure environment variables

Create a local environment file:

``` bash
cp .env.example .env
```

On Windows PowerShell:

``` powershell
Copy-Item .env.example .env
```

Edit `.env` and set a valid PostgreSQL connection string and a strong,
unique authentication secret. Do not reuse the example development
secret in a deployed environment.

### 3. Create the PostgreSQL database

Create a database for the application, then set `DATABASE_URL` to point
to it.

Example local URL:

``` env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/stocksync_ai?schema=public"
```

Replace the username, password, host, port and database name with your
actual local configuration.

### 4. Generate the Prisma client

``` bash
npx prisma generate
```

### 5. Apply migrations

For a new database or an environment where the committed migrations
should be applied:

``` bash
npx prisma migrate deploy
```

For an existing StockSync database, first take a verified backup and
inspect migration status:

``` bash
npx prisma migrate status
```

Then apply only the pending committed migrations when appropriate:

``` bash
npx prisma migrate deploy
```

**Never use `prisma migrate reset` on a database containing data you
need.** Do not use `prisma db push` as a substitute for the project's
migration history.

### 6. Start the application

``` bash
npm run dev
```

Open:

``` text
http://localhost:3000
```

### 7. Complete initial shop onboarding

Register an account and complete the initial shop setup. The onboarding
flow assigns the first shop membership the `ADMIN` role. Keep the
administrator credentials secure.

### 8. Optional development seed

The repository includes a seed script:

``` bash
npm run seed
```

Use it only against a disposable, fresh development database after
reviewing `prisma/seed.ts`. It creates sample business and operational
records. Do not run it against an existing database merely to obtain an
administrator account.

------------------------------------------------------------------------

## Environment configuration

The repository's `.env.example` documents these variables:

  -----------------------------------------------------------------------
  Variable                            Purpose
  ----------------------------------- -----------------------------------
  `DATABASE_URL`                      PostgreSQL connection string used
                                      by Prisma

  `AUTH_SECRET`                       Secret used by Auth.js for
                                      authentication/session security

  `AUTH_TRUST_HOST`                   Auth.js trusted-host configuration

  `APP_URL`                           Application base URL used by
                                      application flows that need an
                                      absolute URL

  `SMTP_HOST`                         SMTP server hostname

  `SMTP_PORT`                         SMTP server port

  `SMTP_SECURE`                       Whether SMTP uses a secure
                                      connection

  `SMTP_USER`                         SMTP username

  `SMTP_PASS`                         SMTP password

  `MAIL_FROM_ADDRESS`                 Sender email address

  `MAIL_FROM_NAME`                    Sender display name

  `MAIL_REPLY_TO`                     Reply-to email address

  `MAIL_BRAND_NAME`                   Brand name used in email content

  `MAX_PRODUCT_IMAGE_UPLOAD_MB`       Product image upload size limit
  -----------------------------------------------------------------------

Example structure (replace every placeholder with your own values):

``` env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/stocksync_ai?schema=public"
AUTH_SECRET="REPLACE_WITH_A_LONG_RANDOM_SECRET"
AUTH_TRUST_HOST="true"
APP_URL="http://localhost:3000"

SMTP_HOST="smtp.example.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="your-smtp-user"
SMTP_PASS="your-smtp-password"
MAIL_FROM_ADDRESS="no-reply@example.com"
MAIL_FROM_NAME="StockSync AI"
MAIL_REPLY_TO="support@example.com"
MAIL_BRAND_NAME="StockSync AI"

MAX_PRODUCT_IMAGE_UPLOAD_MB="5"
```

Do not commit `.env`, `.env.local`, SMTP credentials, database passwords
or production secrets. Configure production values in the hosting
provider's secret/environment-variable settings.

------------------------------------------------------------------------

## Database and migrations

Prisma schema: `prisma/schema.prisma`

Migration directory: `prisma/migrations/`

Useful commands:

``` bash
# Validate schema
npx prisma validate

# Generate Prisma Client
npx prisma generate

# Check migration status
npx prisma migrate status

# Apply committed migrations
npx prisma migrate deploy

# Open Prisma Studio for database inspection
npx prisma studio
```

Prisma Studio is useful for inspecting records, but avoid editing
production records directly unless the change is an approved and
understood administrative operation.

Back up the PostgreSQL database before applying migrations or performing
maintenance. Verify that backups can actually be restored.

------------------------------------------------------------------------

## Background worker

The project includes a standalone worker entry point at
`worker/index.ts`.

Start the worker in a separate terminal:

``` bash
npm run worker
```

Run one processing cycle:

``` bash
npm run worker:once
```

The worker processes supported queued jobs and recovers stale running
jobs. In production, run it as a managed background process or schedule
the supported cron endpoint securely. Do not expose worker-trigger
endpoints publicly without the intended authentication/secret
protection.

------------------------------------------------------------------------

## Testing and quality checks

Available project scripts include:

``` bash
npm test
npm run test:watch
npm run test:coverage
npm run typecheck
npm run lint
npm run build
```

Prisma checks:

``` bash
npx prisma validate
npx prisma generate
npx prisma migrate status
```

### Reported validation snapshot

In the reported local audit, the project completed:

-   18 test files passed.
-   77 automated tests passed.
-   TypeScript type-check passed.
-   Prisma schema validation passed.
-   Prisma Client generation passed.
-   Database migration status reported up to date, with 32 migrations
    found.
-   Next.js production build passed and generated 79 pages.
-   ESLint completed with five warnings and zero errors.

The ESLint warnings were reported in `CheckoutClient.tsx`,
`DiscrepancyManager.tsx` and `ProductManager.tsx`. A successful lint
command with warnings is not the same as a warning-free lint result.

These results describe that audit run; they are not a guarantee that a
later code or environment change will produce identical results.

Automated tests do not replace manual end-to-end testing of checkout,
GST invoices, refunds, transfers, physical audits, reconciliation, role
permissions, concurrency and deployment configuration.

------------------------------------------------------------------------

## Project structure

``` text
.
├── app/
│   ├── (app)/              # Authenticated application pages
│   ├── (auth)/             # Login, signup and account recovery pages
│   ├── api/                # Next.js API route handlers
│   ├── onboard/            # Initial shop onboarding
│   └── print/              # Receipts, labels and register print views
├── components/             # UI and workflow components
├── lib/                    # Domain logic and shared services
├── prisma/
│   ├── migrations/         # Versioned database migrations
│   ├── schema.prisma       # Prisma data model
│   └── seed.ts             # Optional development seed
├── tests/                  # Vitest tests
├── types/                  # Shared TypeScript type declarations
├── worker/
│   └── index.ts            # Background worker entry point
├── auth.ts                 # Auth.js configuration
├── proxy.ts                # Application proxy / protection entry
├── next.config.ts
├── package.json
└── README.md
```

------------------------------------------------------------------------

## Operational and security notes

1.  **Protect administrator access.** Use a unique administrator email
    and strong password. Do not publish local seed credentials.
2.  **Use HTTPS in production.** Configure secure cookies and
    trusted-host settings for the actual deployment.
3.  **Protect secrets.** Keep database, authentication and SMTP secrets
    outside source control.
4.  **Restrict database access.** Use a dedicated database role with
    only the permissions required by the application.
5.  **Back up before migrations.** Maintain and test a database recovery
    procedure.
6.  **Run the worker deliberately.** Configure monitoring, restart
    behaviour and access protection for background processing.
7.  **Enforce permissions server-side.** Do not rely solely on hidden
    navigation links or disabled buttons.
8.  **Test shop isolation.** Confirm that users cannot read or change
    data belonging to shops they are not authorised to access.
9.  **Review tax configuration.** Confirm GSTIN, state code, HSN/SAC,
    product tax rate and place-of-supply details before issuing business
    invoices.
10. **Reconcile financial and stock records.** Verify ledger movements,
    payment records, register closeouts and reports during acceptance
    testing.

------------------------------------------------------------------------

## Known scope and limitations

-   Offline support is checkout-focused; the application is not
    documented as a complete offline PWA.
-   Inventory intelligence uses explainable rules and historical
    application data. It is not a general-purpose AI assistant and does
    not prove fraud or theft.
-   Replenishment recommendations are estimates and do not automatically
    place supplier orders.
-   Expiry alerts depend on product batch/expiry data and shop
    configuration.
-   Discrepancy evidence supports descriptions and reference URLs; it is
    not a general binary evidence upload system.
-   Thermal printing and cash-drawer integration depend on browser,
    printer and any required hardware bridge. The browser-side drawer
    event is not proof of universal hardware compatibility.
-   GST reports are operational reporting aids, not statutory filing or
    legal tax advice.
-   A passing automated audit does not certify production security,
    performance under load, backup recovery or every real-world
    workflow.

------------------------------------------------------------------------

## Contributing

When changing the application:

1.  Preserve existing database records and migration history.
2.  Make schema changes through additive, reviewed Prisma migrations.
3.  Add or update tests for business rules and edge cases.
4.  Keep server-side permission checks in place.
5.  Run the test suite, type-check, lint and production build.
6.  Document any operational changes, environment variables or migration
    requirements.
7.  Never commit secrets, real customer data or production database
    exports.

------------------------------------------------------------------------

## License

No license is specified in this repository. Add an explicit license file
before distributing or accepting external contributions under
open-source terms.

------------------------------------------------------------------------

**StockSync AI --- one workspace for checkout, inventory integrity and
retail operations.**
