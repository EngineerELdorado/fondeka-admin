# Restricted partner reporting

Use this to give a partner, such as REGIDESO, read-only access to its bill-product transactions and sales summaries. A restricted admin sees dedicated report pages. Their profile cannot open the normal admin screens, general transaction API, provider timelines, receipts, exports, customer profiles, private actuator endpoints, or configuration/payment actions.

## Configure from the dashboard

Sign in as a **SUPER_ADMIN**, then open **Admins → Add admin** or **Admins → Edit**.

1. Choose **Assistant** or **Admin**. The report restriction makes either role read-only. Super Admin and Staff cannot use a restricted report profile.
2. Under **Report access**, enable **Limit this admin to selected reports and bill products**.
3. Select **Transactions**, **Sales summaries**, or both.
4. Select **REGIDESO** from **Allowed bill products**, then save. Several products can be assigned to one admin when appropriate.

For a new admin, the access profile is supplied in the same creation request. The backend validates it before creating Cognito credentials and saves it before queuing the invitation email. The database operation commits the admin and its scope together. An incomplete failed creation does not authorize an identity without an admin record.

To change an existing admin's scope, edit that admin and save the complete selection. To restore the role's usual access, clear the limitation and save. This requires a super admin. Existing admins without a report-access profile retain their normal role permissions; the migration changes no existing grants.

Restricted admins land on their first allowed report after signing in. The sidebar contains only their allowed reports. A direct link to another dashboard page redirects before that page's component is rendered. The backend separately rejects its API calls. Changing filters, adding query parameters, using stale Cognito groups, or guessing a transaction ID does not expand the product scope.

## What partners see

**Transactions** provides creation/update times, transaction reference, bill product, bill account number, invoice number, status, refund flag, principal amount/currency and provider reference. It supports date range, reporting timezone, product, status, exact transaction/account/invoice reference, and pagination.

**Sales summaries** shows transaction counts, successful sales, pending/failed/canceled/refunded counts, and successful sales amounts for each product and currency. Principal amounts exclude transaction fees. A successful sale is a `COMPLETED` bill payment without a recorded refund. Currency amounts remain separate and retain decimal precision; no live FX conversion is applied.

The reports currently cover `BILL_PAYMENTS` transactions with water, electricity, TV, internet and business-API bill-purchase actions. Funding/refund transactions linked to a bill product are excluded. They use transaction principal amounts and currencies, rather than provider settlement amounts. Internal Fondeka fee/cost/revenue columns, customer email/phone, credentials and raw receipt/provider payloads are absent from the response models and query projections.

Start and end dates are inclusive calendar dates in the selected timezone; the backend converts them to UTC with an exclusive start of the following day. Defaults are the last 30 days and UTC. Explicit ranges can span up to 10 years, starting in 2000 or later and ending today or earlier. Each response reads a consistent database view; later refreshes reflect transaction updates. Reports and access metadata are returned with `Cache-Control: no-store`.

## API contract

`GET /admin-api/admins/me` and admin-list entries include:

```json
{
  "reportAccess": {
    "restricted": true,
    "billProductIds": [42],
    "permissions": ["TRANSACTIONS", "SALES_SUMMARY"],
    "version": 0
  }
}
```

Here `42` is an example: choose the actual REGIDESO product ID from the catalogue. When `restricted` is false, the normal admin role applies; empty permission/product arrays in that case do not represent a restriction. The frontend fails closed if access metadata is missing or invalid, so deploy the backend first.

An existing admin's profile can be replaced directly using:

```http
PUT /admin-api/admins/123/report-access
Content-Type: application/json
```

```json
{
  "restricted": true,
  "billProductIds": [42],
  "permissions": ["TRANSACTIONS", "SALES_SUMMARY"],
  "version": null
}
```

Use `version: null` only when no profile exists yet. Subsequent writes must send the returned version. A stale write returns HTTP 409, preserving the newer grants. Permission changes are audited with the actor, target and before/after profile. They take effect on subsequent API requests without a JWT refresh. The dashboard refreshes its profile on focus and during normal session refresh.

For creation, pass this same object as `reportAccess` on the existing `POST /admin-api/admins` payload. On the existing update endpoint it is optional: omission preserves the scope. A restricted admin cannot be promoted to an unsupported role while retaining the restriction; remove it explicitly first or provide the intended access change together.

Read endpoints:

| Endpoint | Required grant |
| --- | --- |
| `GET /admin-api/partner-reports/products` | An assigned report profile; returns assigned products only |
| `GET /admin-api/partner-reports/transactions` | `TRANSACTIONS` |
| `GET /admin-api/partner-reports/transactions/{id}` | `TRANSACTIONS`; an out-of-scope ID returns the same 404 as a missing ID |
| `GET /admin-api/partner-reports/sales-summary` | `SALES_SUMMARY` |

Collection/report parameters are `startDate`, `endDate` (`YYYY-MM-DD`), `timezone` (IANA name), optional `billProductId`, and optional transaction `status`. Transaction lists also accept `reference`, zero-based `page`, and `size` (1–100). The allowed product IDs always come from the authenticated admin's database profile and are applied before row selection, pagination, counts and aggregation. A client-supplied product filter outside the scope returns HTTP 403.

## Deployment

Apply migration `20270174_admin_scoped_report_access.sql` through the usual backend release process, deploy the backend, then deploy the dashboard. No Cognito group, environment variable or existing-admin grant needs to change. Provision a separate admin identity for each partner user and configure the intended profile before distributing access. This feature does not create a REGIDESO user or enable any restriction in production automatically.
