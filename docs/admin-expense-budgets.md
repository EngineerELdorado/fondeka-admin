# Company expenses

Both **ADMIN** and **SUPER_ADMIN** manage expenses at `/dashboard/expenses`. There is one expense view and one table. An expense is an expense, whether it has a category or not.

## Add, edit and delete

1. Click **Add expense / Ajouter une dépense**.
2. Enter a label and the amount spent. The date defaults to today; change it if necessary.
3. Choose a category if useful, or leave **Uncategorized / Sans catégorie** selected.
4. Save.

Payee, reference and notes are optional, under **More details / Plus de détails**. Adding an expense does not require creating a monthly budget or category. Currency comes from the selected view and defaults to USD.

Use **Edit / Modifier** or **Delete / Supprimer** on the row. Delete asks for confirmation, then removes the expense from the table and subsequent reports. The backend retains audit evidence. Admins do not need a separate voiding workflow or a reason form.

**Manage categories / Gérer les catégories** opens optional category management. It is not a second expense register.

## One table and one total

Choose the month and currency. All its expenses appear together, with their label, optional category, date, planned amount, actual spent and difference. The summary combines them once, across every page of the table.

New payment expenses have **planned = 0** and **actual = amount spent**. Categorizing a payment does not add a second expense or automatically post its amount into another row. Existing monthly planned/actual records remain visible in the same table and can be edited there.

| Expense | Category | Planned | Actual spent | Difference |
| --- | --- | ---: | ---: | ---: |
| Office rent | Office | 40.00 | 20.00 | 20.00 |
| Printer ink | — | 0.00 | 10.00 | -10.00 |
| Anchor funding | — | 0.00 | 5.00 | -5.00 |
| **Total USD** | | **40.00** | **35.00** | **5.00** |

`difference = planned - actual`. Existing blank amounts remain unknown; they are not silently changed to zero. A partial-data qualification appears once when necessary. New expenses with planned zero and known actuals are complete, even if the month has no separate budget record. Different currencies are never summed.

Search filters the visible rows; the monthly summary remains the full month's total. Dates are accounting calendar dates (`YYYY-MM-DD`), without UTC conversion. Moving an expense's date moves it to the appropriate month. Updating the amount changes future report calculations without changing already captured report snapshots.

## Unified read API

```http
GET /admin-api/expenses/monthly?month=2026-12&currency=USD
```

This returns a consistent database snapshot with `month`, `currency`, `rows`, `totals` and nullable `budget` metadata. It returns an empty row list for an empty month; no budget is required.

Each row has an opaque `id`, `month`, `label`, optional `labelFr`, optional category labels/ID, `planned`, `actual`, `variance`, `spentOn`, payee, reference, note and version. Amounts are decimal strings or null. A payment expense also has `expenseId`; its planned amount is always a precision-correct zero, such as `0.00` for USD. `budget` contains existing monthly records solely to support their existing versioned writes; it is not another table or total for the user.

The response is bounded to 10,000 rows and loads no provider data. Read it once per month/currency change or successful save. Category options load when a form needs them and do not delay the expense table. Ignore or cancel obsolete reads when the selected month or signed-in admin changes.

## CRUD API

All routes use admin bearer authentication and `Cache-Control: no-store`. Writes require `Idempotency-Key`. The client creates and persists this automatically; the admin only clicks Save or Delete.

```http
POST /admin-api/expenses
Idempotency-Key: <unique saved intent>
Content-Type: application/json

{
  "label": "Printer ink",
  "amount": "10.00",
  "currency": "USD",
  "spentOn": "2026-12-04",
  "expenseItemId": null,
  "payee": null,
  "reference": null,
  "note": null
}
```

`POST` returns HTTP 201 and the saved expense. `GET /admin-api/expenses/{id}` reads it. To edit, use `PUT /admin-api/expenses/{id}` with the same fields plus the current `expectedVersion`. The edit is a full replacement, so send the chosen date and optional fields explicitly. Currency and date edits are supported. Label and positive actual amount are required; currency precision is validated without rounding.

```http
DELETE /admin-api/expenses/{id}?expectedVersion=1
Idempotency-Key: <unique saved delete intent>
```

Delete returns HTTP 200 and the deleted record (`status: VOIDED` internally). Replaying the same accepted edit/delete returns its original result. A conflicting version fails with 409; reload before making another deliberate change. An edit cannot revive a deleted expense. Before/after edit details and deletions are audited with the acting admin.

If a response is lost, retry the same body and key. Never generate another create intent for an uncertain save. The dashboard also preserves any previously interrupted monthly-budget operation and lets the admin confirm it with its original request/key before new changes.

## Reports

The expense PDF contains **one Expenses / Dépenses table**. Categorized and uncategorized expenses each appear once with their own label. There is no separate “individual expenses” table, monthly-only subtotal, or appendix that requires the admin to combine figures.

- **Actual expenses / Dépenses réalisées** shows amounts spent.
- **Budget versus actual / Budget et dépenses réalisées** shows planned, actual and their difference. An unplanned payment has zero planned and its actual spending.
- Optional details add date, payee, reference and notes to the same expense rows.
- English and French use the same rows and calculations.

Exports retain their existing asynchronous processing, immutable snapshots, reporting timezone, complete-month date boundaries, currency precision, private downloads and audit controls. Select one month or up to 24 complete months. Missing months and genuinely blank existing amounts remain qualified. Report snapshots already captured remain frozen; generate a new report to capture changed expenses. New expense snapshots use calculation basis `COMPANY_EXPENSES_V3`.

Profitability reports include the same actual spending exactly once. Payment expenses contribute zero planned amount there too, including months containing only these expenses. Non-USD profitability expenses still use explicit captured monthly accounting FX rates. See [Company health reports](admin-company-profitability-reports.md).

## Compatibility and deployment

Existing category/monthly records and recorded payments are preserved. No production data rewrite, new schema migration or environment variable is needed. Deploy the backend before the admin dashboard because the new view uses `/expenses/monthly`, PUT and DELETE.

The existing category and monthly-budget APIs remain available for compatibility. The dashboard adapts existing monthly rows through their versioned budget PUT; payment rows use their own CRUD endpoints. It never writes the combined actual total back into a monthly row, which would double count spending. Older `/expenses` list/totals and POST `/expenses/{id}/void` endpoints remain compatible but are not separate dashboard views.

Export routes remain `/admin-api/expense-reports/exports` and `/admin-api/expense-reports/exports/{jobId}`. Storage uses the existing private `ADMIN_EXPORTS_S3_BUCKET`. Both web and worker roles are required as before.

## Individual expense entries and liquidity

This heading preserves older documentation links. Expense management is the single CRUD flow described above. For liquidity, see [the admin liquidity guide](admin-liquidity.md); updating a liquidity balance does not itself record an expense.
