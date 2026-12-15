# API Specification (v1)

Base URL: /api/v1

## 1. Public (Client) Endpoints

### GET /availability

Query params:

- expertiseId (required)
- startDate (required, YYYY-MM-DD)
- endDate (required, YYYY-MM-DD)

Response 200:

- expertiseId
- days: [
  - date
  - status (AVAILABLE | LIMITED | FULL)
  - freeCapacity
  - totalCapacity
]

Notes:

- Must not include worker names or IDs

### POST /requests

Body:

- clientId
- expertiseId
- startDate
- endDate
- description
- estimatedWorkerCount

Response 201:

- requestId
- status (PENDING)

Validation:

- endDate >= startDate
- estimatedWorkerCount >= 1

## 2. Admin Endpoints

### GET /admin/requests?status=PENDING

Response 200:

- requests: [
  - id
  - client
  - expertise
  - startDate
  - endDate
  - estimatedWorkerCount
  - status
]

### GET /admin/requests/:id/available-workers

Response 200:

- requestId
- workers: [
  - workerId
  - name
  - expertiseId
  - fullyAvailable (boolean)
  - conflictingDates (array YYYY-MM-DD)
]

### POST /admin/requests/:id/assignments

Body:

- workerIds: number[]

Response 200:

- requestId
- status (ASSIGNED)
- assignedWorkerCount
- assignedDatesCount

Error 409:

- code: ASSIGNMENT_CONFLICT
- message
- details: conflicting worker/date pairs

### PUT /admin/requests/:id/worker-rates

Sets the daily payment and material budget per assigned worker. Each task's estimatedCost becomes dailyRate × number of assigned days for that worker. The task's budgetTotal is estimatedCost + materialBudget.

Body:

- rates: array of { workerId: number, dailyRate: number >= 0, materialBudget?: number >= 0 (optional; kept unchanged when omitted) }

Response 200:

- requestId
- saved (number of rates saved)

Error 400 (VALIDATION_ERROR): a workerId has no active assignment on this request.
Error 404: request not found.

## 3. Optional Admin Maintenance

### PATCH /admin/requests/:id/status

Body:

- status (COMPLETED | CANCELED)

### PATCH /admin/workers/:id/daily-status

Body:

- dailyStatus (ACTIVE | INACTIVE)

### DELETE /admin/requests/:id

- 204 when the request has no finance records or tasks (hard delete)
- 200 `{ outcome: "ARCHIVED" }` when finance records or tasks exist. The request is marked CANCELED and archived instead of deleted.

## 3.1 Finance (Maliyet & Finans)

Finance routes are mounted at `/api/v1/admin/finance` and accept an admin token or an accountant token. Accountant accounts are created by an admin via POST `/api/v1/admin/manage/accountants` (body `email`, `password`, `displayName?`, `hasAdminAccess?`) and log in through `/api/v1/auth/login` with role `accountant`. Accountants have full access to finance routes and GET-only access to `/api/v1/admin/manage/*` and `/api/v1/admin/requests/*` by default. Admin can grant admin access to an accountant, which also allows writes there. No accountant gets access to other admin routes. Amounts are in TL. Archived records are never deleted; they are hidden unless `includeArchived=true`.

Account management:
- GET `/api/v1/admin/manage/accountants` lists accountants (`id`, `email`, `displayName`, `isActive`, `hasAdminAccess`, `createdAt`). Admin only.
- PATCH `/api/v1/admin/manage/accountants/:id` with `{ isActive?, hasAdminAccess? }` (at least one field) activates or deactivates an accountant, or grants or revokes admin access (admin only). Deactivated accounts cannot log in, and their existing tokens are rejected immediately. A revoked `hasAdminAccess` takes effect on the next request.
- GET `/api/v1/auth/session` (Bearer) returns `{ role, adminAccess }`. For an accountant, the database is re-checked: stale or inactive tokens get 401. The web app uses it to show or hide admin-only buttons. Accountant login responses include `adminAccess`.
- POST `/api/v1/admin/manage/accountants` accepts an optional `hasAdminAccess` (default `false`). Admin only.
- Access levels: finance routes allow admin and any active accountant. Write routes under `/api/v1/admin/manage/*` and `/api/v1/admin/requests/*` allow admin and accountants with `hasAdminAccess=true`; other accountants get 403 `FORBIDDEN`. Accountant account routes are admin only, even for accountants with admin access.
- POST `/api/v1/admin/manage/accountants/:id/reset-password` with `{ password }` (min 8) sets a new password (admin only). This is the forgotten-password flow. The admin sets a new password and passes it on. The old token is revoked.
- POST `/api/v1/auth/change-password` with `{ currentPassword, newPassword }` and a Bearer token. Available to accountant, worker, and customer accounts. The current password is verified. The response returns a new `{ token, role }`, and the old accountant token is revoked. The `.env` admin account cannot use it.
- Known gap: worker and customer tokens remain valid until they expire after a password change. Only accountant tokens are checked against the database on each request.
- GET `/summary?month=YYYY-MM`: cash and bank balances, worker debt, monthly VAT (`collectedVat`, `paidVat`, `netVatPayable`, `carryForwardVat`) and monthly income, expense and net. Income, expense and net are KDV hariç (net amounts).
- GET `/transactions`: list transactions with VAT split (`grossAmount`, `vatAmount`, `netAmount`) and `reimbursementMethod` (CASH | BANK_TRANSFER | null).
- POST `/transactions`: body `direction` (INCOME | EXPENSE), `requestId`, `taskId?`, `workerId?`, `paidBy` (COMPANY | WORKER, default COMPANY), `paymentMethod` (CASH | BANK_TRANSFER | CARD), `vatRate` (0 | 1 | 10 | 20), `amount`, `amountIncludesVat` (default false), `description?`, `transactionDate`. Optional file `receipt` (JPEG, PNG or WebP, max 8 MB) turns the body into multipart form data; numeric and boolean fields may then be sent as strings. Returns 201.
- PATCH `/transactions/:id`: any of the POST fields plus `needsReview` and `archived`. `amount` is required when changing VAT fields. Archived transactions are excluded from balances, monthly VAT and summary, project profitability, task spent, and customer paid totals.
- POST `/transactions/:id/reimburse`: body `method` (CASH | BANK_TRANSFER, required). Marks a worker expense as paid from the chosen account: cash reduces the cash balance, bank transfer reduces the bank balance. Clears the worker debt. Returns 400 while `needsReview` is true, and returns 400 for CASH when the cash balance would drop below zero; clear the flag with PATCH `needsReview: false` first.
- POST `/transactions/:id/unreimburse`: reverts a reimbursement (returns 400 if not reimbursed). Restores the balance of the account used and the worker debt.
- Archive and restore: PATCH `archived: true` / `archived: false` on transactions and projects.
- GET `/projects?includeArchived=`: projects with tasks, `profitability` (`revenue`, `expenses`, `profit`; all KDV hariç) and per-task `spent` (KDV dahil) and `budgetStatus` (WITHIN_BUDGET | OVER_BUDGET).

- GET `/projects/:requestId`, PATCH `/projects/:requestId` (`estimatedCost`, `contractTotal`, `archived`).
- PATCH `/tasks/:taskId`: `title`, `estimatedCost`, `contractAmount`, `completed`, `archived`. Tasks are created automatically when workers are assigned to a request (one per worker); they are not created manually. Completing all active tasks sets the request to COMPLETED. Reopening a task moves it back to ASSIGNED. A task with a daily rate above 0 has its estimatedCost recalculated on each assignment change.
- Task budget fields (read-only, returned on projects and tasks): `materialBudget`, `budgetTotal` (= estimatedCost + materialBudget), `wagePaid` (sum of EXPENSE rows flagged `isWage`), `wageRemaining` (= max(0, estimatedCost − wagePaid)), `spent` (all task EXPENSE gross, KDV dahil), `budgetStatus` (OVER_BUDGET when spent > budgetTotal).
- POST `/tasks/:taskId/wage-payments`: records a company-paid wage payment as an EXPENSE (vatRate 0, `isWage: true`, description "Usta ücreti"). Body: `method` (CASH | BANK_TRANSFER), optional `amount` (defaults to wageRemaining), optional `transactionDate`. Requires an assigned worker with dailyRate > 0. Returns 201 `{ transaction, project }`.
- GET `/reports/monthly?month=`: JSON. `/reports/monthly.pdf?month=` and `/reports/monthly.xlsx?month=` return downloadable files.

## 3.2 Worker Expenses

Mounted at `/api/v1/worker`, worker token required.

- GET `/expense-projects`: assigned projects with only the worker's own task (budget and spent). Contract amounts are not included.
- GET `/expenses`: the worker's own expenses and reimbursement status.
- POST `/expenses`: multipart form. Fields `requestId`, `amount`, `paymentMethod` (CASH | CARD), `description?`, and file `receipt` (optional, JPEG, PNG or WebP, max 8 MB). The expense is linked automatically to the worker's own task for the request. Creates a worker-paid expense pending admin review. Without a photo, `receiptUrl` is null and the admin sees a "Fiş yok" badge.

## 3.3 Customer Finance Totals

GET `/api/v1/customer/requests` items include `finance: { contractTotal, paidTotal }` and `payments` (the customer's own payment notices with `confirmed`). Cost fields are never returned to customers.
- POST `/api/v1/customer/requests/:requestId/payments`: multipart form. Fields `amount`, `paymentMethod` (CASH | BANK_TRANSFER | CARD, default BANK_TRANSFER), `description?`, and file `receipt` (optional, JPEG, PNG or WebP, max 8 MB). Creates an INCOME record with source `CUSTOMER` that stays `needsReview` until an admin confirms it with PATCH `needsReview: false`. Unconfirmed notices are excluded from balances, reports, and `paidTotal`. Returns 201, or 404 for requests that do not belong to the customer.

## 4. Error Contract

All non-2xx responses:

- code
- message
- details (optional)
- correlationId
