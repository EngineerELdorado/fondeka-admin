# Admin liquidity registry

Backend API and dashboard integration guide. Both ADMIN and SUPER_ADMIN can manage this register. For individual expense entries, see [the expense guide](admin-expense-budgets.md#record-a-day-to-day-expense).

## Opening balances

The owner confirmed that all figures in the supplied registry are USD equivalents, including sources named CDF. The authorized opening seed uses **21 October 2026**, the date shown in that file. It records 26 manual sources and keeps the three Avada settlement entries separate. Recovering loans are always calculated from each database's live archived-loan balances; the CSV's fixed 31,146 USD is not imported. The 13,770 USD customer-balance observation is retained as historical evidence. Current liabilities now use the dashboard customer-funds calculation instead of that opening amount. Consequently, totals can differ from the historical spreadsheet and between local and production databases.

The one-off runner is [SeedLiquidityRegistry.java](../scripts/SeedLiquidityRegistry.java). It uses the same validated template, source revisions and durable import receipt as the API, writes an admin audit event, and applies registered migrations `20270165` and `20270166` through Liquibase. It requires the standard `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD` environment variables, plus an existing ADMIN/SUPER_ADMIN actor ID. Credentials are never command-line arguments. Run it with the compiled application and Maven dependencies on the Java classpath, passing `1 2026-10-21 --apply-migration` for this opening seed. Repeating the same seed replays its receipt and preserves subsequent balance edits; a different date with its fixed seed key is rejected. Its printed totals describe recorded observations; use the API overview for automatic provider balances.

These are historical opening observations. Refresh changed balances through normal admin revisions rather than rerunning or overwriting the seed. Installing the schema and data does not deploy the backend API or dashboard UI.

## Current overview

**Customer funds:** the USD `liabilities` total equals the unfiltered dashboard's `customerLiabilities.totalOwedToCustomersWithAccruedSavingsInterest`. It includes real fiat wallet balances, USD-valued crypto and current savings liabilities with accrued personal-savings interest, under the dashboard's existing FX and demo-account policies. It does not fetch the full dashboard analytics or call a payment provider.

`customerFunds` exposes the read-only `CUSTOMER_FUNDS` basis, USD amount, native-currency breakdown and calculation time. Its balances are read inside the same repeatable-read snapshot as the manual register and archived loans; provider projection remains outside that transaction. Other registered currency rows use the matching native customer liability, never the consolidated USD figure relabeled as another currency. Native funds are displayed at the currency's minor-unit precision. Currencies are not summed together.

The **Customer Balances** starter source (`REGISTRY-V1-26`, kind `LIABILITY`) displays the same live customer-funds amount in the overview, source list and source details. It is read only, with `balanceMode:"CALCULATED"`, `balanceEditable:false` and `calculatedBalance:{key:"CUSTOMER_FUNDS",recordedAmount,calculatedAt}`. For USD, its `amount` equals the consolidated `customerFunds.amount`; another valuation currency uses the matching native liability. Projection happens before amount sorting and pagination. Each register load or refresh recalculates the balance; this does not add financial revisions or depend on a provider worker.

Its existing `effectiveDate`, `recordedAt`, recorder, note and revision identify the preserved historical observation. Show the live balance with `calculatedBalance.calculatedAt`, and label `calculatedBalance.recordedAmount` and the existing observation date as historical evidence in details. The history endpoint returns the original recorded amounts, including the 13,770 USD opening balance. Hide balance-edit and delete actions for this calculated source; the backend rejects both. No database migration or balance backfill is required.

Other manual LIABILITY observations remain visible and retain their history, but do not enter liabilities, source completeness or net position. The calculated customer source also remains excluded from the manual sums, so customer funds are deducted exactly once. An unavailable customer-funds calculation fails the read rather than substituting an old manual balance. No balances, transactions or opening observations are changed by this read. Deploy the backend and dashboard together for the live row and its evidence labels.

Use `GET /admin-api/liquidity` for one consistent current overview:

- `capturedAt`: snapshot time.
- `sources`: manual and automatic sources, including inactive ones, with current balance evidence.
- `recoveringLoans`: the live, read-only `ARCHIVED_LOANS` row. It sums positive `archived_pending_loans.remaining` values, in the archived-loan ledger's USD basis. Repayments update it automatically. Zero/negative remaining balances contribute nothing; null amounts are disclosed as missing. Never POST this row as a manual source.
- `totals`: one summary per currency. `available`, `inTransit`, `receivables`, `totalAssets`, `liabilities`, `netPosition`, counts and `complete`.

Use the following classifications:

| Kind | English | French | Treatment |
|---|---|---|---|
| AVAILABLE | Available balances | Soldes disponibles | Cash/bank/wallet/provider balances |
| IN_TRANSIT | Incoming settlements | Règlements à recevoir | Expected settlement, separate from available cash |
| RECEIVABLE | Receivables | Créances | Amounts owed, including the derived archived loans |
| LIABILITY | Liability records | Écritures de passif | Historical/manual reference only; not added to the calculated customer-funds total |

`totalAssets = available + inTransit + receivables`. `netPosition = totalAssets - liabilities`. Loans and pending settlements are not available spending money. Use **Net position / Position nette**, rather than implying this is an audited equity figure. Inactive sources are excluded from totals. A source amount of zero is known zero; a null source balance means unknown. Totals always sum the known amounts, excluding unavailable sources. An unavailable source does not hide balances from other sources, categories or currencies. The affected currency keeps `complete:false` and `unknownBalanceCount` so the dashboard can label its amounts **Partial total / Total partiel** and **Partial net position / Position nette partielle**. If every source in a category is unknown, its known subtotal is zero while the source amounts remain null and the totals remain incomplete; this does not assert that missing balances are zero. Missing archived-loan amounts are also excluded while known remaining loans continue to count. Missing liabilities can change the eventual net position, so incomplete values must stay labelled partial. Never sum different currencies. Crypto wallet values may be entered as confirmed USD valuations with the valuation basis in the note; the register does not invent FX prices.

For manual sources, show the observation's effective date, recording time and recorder. For automatic sources, show the provider observation time, native balance, currency, conversion basis and refresh status described below. Automatic balances are periodically refreshed observations. Updating a liquidity balance does not record an expense; funding a provider account and paying a company operating cost are different records.

## Automatic balances and manual overrides

`GET /admin-api/liquidity/providers` returns supported binding keys. A supported key means the backend implements the read protocol; a current observation still requires usable credentials and the correct provider wallet/currency. See the [provider inventory](liquidity-provider-balance-inventory.md) for what each key includes and what remains manual.

Every source now includes:

| Field | Dashboard behavior |
|---|---|
| `balanceMode` | `MANUAL`, `AUTO` or the read-only customer row's `CALCULATED`; show **Manual / Manuel**, **Automatic / Automatique** or **Calculated / Calculé** |
| `balanceProvider` | Optional provider binding, such as `OSMOSE_CD` or `BRIDGECARD` |
| `balanceEditable` | True for editable manual sources; false for the calculated customer row and AUTO sources. Offer **Enter manually / Saisir manuellement** before changing a provider amount |
| `automaticBalanceAllowed` | False for settlements, liabilities, receivables, non-USD sources and the registry's Trust Wallet entry |
| `amount` | Current USD value in AUTO mode, or the recorded manual amount in MANUAL mode; null means unavailable |
| `providerBalance` | Evidence/status for AUTO mode; absent for MANUAL mode |

Example automatic observation (illustrative values, not a balance guarantee):

```json
{
  "balanceMode": "AUTO",
  "balanceProvider": "OSMOSE_CD",
  "balanceEditable": false,
  "automaticBalanceAllowed": true,
  "amount": "671.61",
  "providerBalance": {
    "provider": "OSMOSE_CD",
    "market": "CD",
    "status": "CURRENT",
    "nativeAmount": "1578285",
    "nativeCurrency": "CDF",
    "usdAmount": "671.61",
    "localCurrencyPerUsd": "2350",
    "fxProfileKey": "CGA_CD",
    "fetchedAt": "2026-12-03T20:00:00Z",
    "attemptedAt": "2026-12-03T20:00:00Z",
    "nextRefreshAt": "2026-12-03T20:03:00Z",
    "errorCode": null,
    "simulated": false
  }
}
```

Show status once beside the amount:

| Status | Suggested labels | Treatment |
|---|---|---|
| `CURRENT` | Current / À jour | Use `amount` in the overview |
| `REFRESHING` | Refreshing / Actualisation en cours | No current USD amount yet; show last native observation separately if present |
| `STALE` | Out of date / À actualiser | Last native observation is evidence only; current USD amount is null |
| `UNAVAILABLE` | Unavailable / Indisponible | Missing configuration, credentials, FX, first observation or failed request |
| `INACTIVE` | Inactive / Inactif | Excluded from totals and polling |

An observation is current for at most ten minutes, and loses current status immediately after a failed refresh. A retry alone does not make the old result current again. A successful refresh still within its freshness window may remain `CURRENT` during its next routine refresh. Never display a null source balance as zero or substitute a CSV/manual balance silently. Other known balances continue to count toward the totals; mark the totals partial using `complete:false` and show how many amounts are unavailable using `unknownBalanceCount`. Keep the unavailable row and its status visible. Show safe `errorCode` details in an expandable diagnostic area and an explicit manual override action. `simulated:true` must be visible in QA.

### Change mode

Use the existing source PUT, idempotency key, current `expectedVersion`, full source fields and required revision `reason`:

- Override: send `balanceMode:"MANUAL"` and the manually reconciled `amount`. Keep `balanceProvider` omitted to retain the binding. The worker stops polling that source and cannot overwrite the manual revision, including when a request was already in flight.
- Resume: send `balanceMode:"AUTO"`, `amount:null`, and the retained provider binding (or omit it to preserve the existing one). The dashboard must reload the source after saving; the write response is the recorded revision, while GET projects the cached current balance. Saving does not wait for provider HTTP.
- Bind a new automatic source: set `kind:"AVAILABLE"`, `currency:"USD"`, `balanceMode:"AUTO"`, `balanceProvider` from the providers endpoint and `amount:null`.
- Detach: send `balanceMode:"MANUAL"`, `balanceProvider:"NONE"` and the reconciled manual amount. JSON null/omission preserves an existing binding, so `NONE` is the explicit detach action.
- Only one source can bind each provider key, including retained manual bindings. Detach the old source before rebinding elsewhere to prevent duplicate counting.

Incoming settlements are handled through email and **always remain MANUAL**. Record the expected amount and email reference/note; revise them after reconciliation. Trust Wallet's **Crypto Wallets** row also stays MANUAL. This integration never queries customer crypto wallets or treats Bitcart funds as the owner's Trust Wallet balance. Archived loan receivables remain their existing live derived total.

### Worker and conversion behavior

Dashboard HTTP requests read persisted observations only. They never call a provider, start a refresh or hold a database transaction while waiting for provider HTTP. A worker checks due bindings every 30 seconds; each successful observation becomes due after three minutes. Failures retry after 30 seconds, subject to existing provider throttles. Four requests can run concurrently per worker, with atomic database leases and lease-token fencing to prevent duplicate cross-instance refreshes and late writes. Requests use bounded deadlines and response sizes. Failed calls expose safe codes, not raw payloads or credentials.

Provider refreshes update a separate observation cache. They do not append financial revisions, update admin-entered amounts, record expenses or move money. Admin mode/binding changes remain audited revisions. Changed credentials, account/distributor or transport invalidate old observations. Development observations cannot be used as live production balances.

Osmose RW/CD uses each market's configured distributor and current JWT. For native RWF/CDF, USD = native balance divided by `local_currency_per_usd` from the active bill-product route's CEGAWEB profile. The route override wins over the provider default. Missing/wrong-market FX makes valuation unavailable. A balance already denominated in USD needs no conversion. Updating the profile's rate revalues the native observation on the next dashboard read; the response exposes that current basis. Other adapters currently require USD rather than inventing conversion rates for other currencies or stablecoins. Native precision is retained up to eight decimal places, with USD presentation rounded once to cents.

### Categories and sources

`GET /admin-api/liquidity/categories?page=0&size=50&includeArchived=true` returns editable categories. Defaults cover providers, banks, wallets, settlements, receivables and liabilities. Sources can also be left uncategorized. A category's name does not determine balance classification; the source's `kind` does.

Create with `POST /admin-api/liquidity/categories` and `{"nameEn":"Petty cash","nameFr":"Petite caisse","active":true,"displayOrder":70}`. Update with `PUT /admin-api/liquidity/categories/{id}` using the same fields plus the current `version`. Category names are unique after trimming and case normalization. Archived categories retain existing source evidence.

```http
POST /admin-api/liquidity/sources
Idempotency-Key: <unique intent key>
Content-Type: application/json

{
  "reference": "OFFICE-CASH-USD",
  "name": "Office cash",
  "currency": "USD",
  "categoryId": null,
  "kind": "AVAILABLE",
  "amount": 250.50,
  "effectiveDate": "2026-12-03",
  "active": true,
  "note": "Counted in the office"
}
```

The response includes `id`, head `version`, `revisionId`, `revisionVersion`, captured category labels, recorder/time and evidence date. Currency and reference are immutable; create a separate source for another currency. Reference may be omitted and will be generated. Omitted effective date defaults to today UTC. Unknown balances may be null. Only AVAILABLE balances may be negative; enter liabilities as positive amounts to deduct.

Update with `PUT /admin-api/liquidity/sources/{id}` using the complete source data, `expectedVersion` and a required `reason`. Every update appends a revision. `active:false` archives a source; it does not delete history. Backdated observations remain in history; the current balance is selected by latest effective date, then latest revision on that date. `version` always identifies the latest write and must be used for the next update, even when the displayed balance comes from an earlier-written observation.

- `GET /admin-api/liquidity/sources` supports `page`, `size`, `includeInactive`, `categoryId`, `currency` and `search` (source name/reference). Sources are ordered by current `amount` descending, with unavailable amounts last. The overview's `sources` uses the same ordering. Ties use source name and ID for stable pagination. Ordering uses exact decimals and current cached provider USD valuations, before pagination, rather than the old manual opening amounts. No live provider request is made. Sorting does not convert manual currencies; use the currency filter to compare like units. Recovering loans remain a separate read-only overview field, and balance history keeps its existing newest-recording-first order.
- `GET /admin-api/liquidity/sources/{id}` returns the current source.
- `GET /admin-api/liquidity/sources/{id}/history?page=0&size=20` returns its revisions, most recently recorded first. The overview's totals always cover the full register, not a page or search result.

### Remove a liquidity row

Both ADMIN and SUPER_ADMIN can click **Delete / Supprimer** on an active source and confirm. The dashboard reads its latest version first. The row leaves the default table and all current liquidity totals, and the dashboard refreshes both immediately. **Include inactive sources / Inclure les sources inactives** makes it available again for history or a deliberate reactivation.

For a settlement that has arrived in Equity: first record Equity's updated balance, then delete the incoming settlement row. For example, Equity 100 USD plus a received settlement of 50 USD becomes Equity 150 USD and no outstanding settlement. Deletion keeps the bank balance as entered; it does not credit the bank automatically or create a company expense.

```http
DELETE /admin-api/liquidity/sources/{id}?expectedVersion=3
Idempotency-Key: <unique saved delete intent>
```

The response is HTTP 200 with the source, `active:false` and an incremented version. The backend appends an inactive revision and a `LIQUIDITY_SOURCE_DELETED` audit event. It preserves the original balance, name, reference, category, provider binding and history. The inactive revision takes effect today in UTC, or at the existing effective date if later, so it overrides the current observation even if a more recently recorded update was backdated. Earlier observation dates remain unchanged in history. Automatic sources are no longer scheduled for provider refresh while inactive. Recovering loans remain calculated from archived loans and cannot be deleted through this source endpoint.

A stale version returns 409. Retry a lost response using the original version and key; an accepted replay returns the original deletion result without another revision. Deleting a source already inactive under another request requires a reload. No mandatory reason form, database migration or new environment variable is needed. Deploy the backend before enabling the dashboard action.

### Start from the provided registry

`GET /admin-api/liquidity/template` returns the reviewed starter rows, including separate references for the three Avada settlement entries. `referenceAmount` is a value from the supplied file, not a live balance. `currency` and `effectiveDate` are deliberately unset because the source file has no currency column and no unambiguous date applying to all rows. Review the balances before importing; labels containing CDF do not establish whether the recorded number was native CDF or a USD equivalent.

For a confirmed **single valuation currency**, submit `POST /admin-api/liquidity/imports`, with an idempotency key and:

```json
{
  "templateVersion": "LIQUIDITY_REGISTRY_V1",
  "currency": "USD",
  "effectiveDate": "2026-12-03",
  "confirmBalances": true
}
```

Choose the actual confirmed currency/date; the example is not an assumption about the file. If its rows use different native currencies, create/review sources individually instead of using this single-currency starter import. The import atomically records 26 opening observations, including customer balances. For USD imports, known Canal+ RW/CD, Umeme, Cards/Bridgecard, Sudo, Reloadly and Zendit references start in AUTO mode; the remaining rows start MANUAL. It excludes spreadsheet totals and the static recovering-loan amount. The read-only loan source replaces that amount. A repeat with the same key returns the original result. Another import key cannot duplicate existing starter references; update their existing records instead. Neither migration installs financial amounts automatically.

### Write recovery and rollout

All category, source (including deletion), import, expense and void writes require `Idempotency-Key`. Persist the exact request and key before sending, freeze that intent while its outcome is uncertain, and retry with the same body/key after reload, timeout or 5xx. Replays return the original result even after later edits. Changed data with the same key returns `409 IDEMPOTENCY_CONFLICT`; stale new versions return a 409 and require a reload. Reads and writes also validate a real ADMIN/SUPER_ADMIN account on the server. Responses are `Cache-Control: no-store`.

Deploy migrations `20270165_admin_finance_registers.sql` and `20270166_osmose_liquidity_balances.sql` with the backend before enabling the new controls. Migration 166 adds the observation cache and enables the seven known USD provider bindings only on untouched opening sources (`version=0`). It preserves already revised sources and recorded opening amounts. eSIM needs explicit provider selection; the generic Unipayment row needs confirmation that it represents USD funds only before selecting `UNIPAYMENT_USD`.

A running `worker` profile is required for refreshes; a web-only instance just serves cached data. Existing provider credentials/settings are reused; there are no new mandatory Heroku secrets. Optional settings: `APP_LIQUIDITY_PROVIDER_POLL_MS` (default 30000), `APP_LIQUIDITY_PROVIDER_INITIAL_DELAY_MS` (15000), `APP_LIQUIDITY_PROVIDER_STUBS_ENABLED` (true, but effective only in dev/slow and never with prod/production). Osmose and Umeme use their own existing stub switches. To see automatic balances locally, also run the worker role; QA stubs use the same parsers and cache path as live responses. Unconfigured/expired credentials show unavailable, so choose MANUAL for a reconciled fallback.

The dashboard UI wiring is a separate frontend change. Add the source mode/binding controls and evidence/status display from this guide. Expense and profitability calculations, snapshots and asynchronous export processing are unchanged by this liquidity feature.
