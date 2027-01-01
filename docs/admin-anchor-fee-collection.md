# Anchor fee collection

Open **Cards & Products → Card Providers → Anchor fee collection**, or `/dashboard/cards/anchor-fees`. Full ADMIN and SUPER_ADMIN profiles can use this page. Restricted partner profiles retain their report-only access.

For enrolled-product decline fees, debts, freeze evidence and USD-wallet repayment, use [Card fee protection](admin-anchor-card-risk.md). Its product policies are separate from the automatic fee-rule editor.

The page separates **Monthly fees**, **Charge one card**, **Card payments**, **Charge history** and **Setup**. Monthly fees opens by default. Card and batch deep links select their corresponding task. `#card-payments` opens payment monitoring. The saved collection state, monthly mode, purchase fee timing and receiving-account configuration stay visible above the tabs. Unavailable settings have their own status. Tabs retain drafts and recovery state. Monthly polling pauses while its tab is hidden.

**Card payments** separates payment activity from **Recover missed fees**.
The latter previews and explicitly approves a past purchase-fee plan, with
separate access/destination evidence, new/existing obligations, funds estimates
and live collection/accounting progress. See the [purchase recovery guide](admin-anchor-purchase-fee-recovery.md).

**Setup** contains the receiving account, monthly collection mode, overall switch and fee types. The fee list uses readable names first, with codes as secondary details. Custom-rule creation, immutable identity fields, provider-contract settings and inactive price formulas are kept out of the main workflow. Anchor and BridgeCard-compatible USD product mappings are both included. Existing hash links continue to open the corresponding task.

The page uses `/admin-api/anchor/charges`. The overall switch is an explicit edit. Entering an account or saving a rule does not activate collection, and an entered account is not presented as provider-verified.

Settings saves use the returned version. A conflict reloads the current settings for review. Lost settings/rule save responses trigger a configuration read before another write; unsuccessful recovery blocks the unresolved form. Rule code, trigger and product scope are immutable. Amounts and percentage conversions use exact decimal strings; a displayed 1% is sent as `0.01000000`. Product-specific rules replace same-code global rules, including disabled exclusions.

Rules offer **Rule formula** (`RULE`), **Card product purchase pricing** (`CARD_PRODUCT_ONLINE`, purchase trigger only) or **Card product monthly pricing** (`CARD_PRODUCT_MONTHLY`, monthly trigger only). The internal purchase trigger remains `PAYMENT_SETTLED` for compatibility and is labelled **Card purchase**; the saved timing determines when it is assessed. Legacy responses without a selector retain RULE behavior. Product pricing disables the rule amount inputs; their saved values are retained, and no server-owned `providerPrice` snapshot is sent. The table identifies the selected source instead of presenting dormant zero amounts as a free tariff.

**Manage card product prices** opens `/dashboard/cards/product-providers`. Its **Anchor purchase fee components** section exposes separate Fondeka interchange and provider transaction percentages, minimums and caps. Percentages use ordinary admin values (1 means 1%); amounts and request values retain decimal precision. A purchase preview clamps and rounds each component independently before adding them. For two components of 1% with USD 1 minimum each, a USD 50 purchase previews USD 2 total, USD 1 cost and USD 1 revenue. The backend determines the actual fee. Keep the existing online display-price fields consistent. Saving a product or choosing a source does not activate collection or a rule.

Global product-backed rules require choosing a product for the example; that selection does not change the rule's scope. Each card uses its own product's tariff. Previews never submit fees and do not claim to resolve prior provider collections or reconciliation holds.

## Monthly fees

The product-provider editor separates **Monthly provider cost** (`monthlyMaintenanceCost`) from **Fondeka monthly fee** (`monthlyMaintenanceFeeAmount`). Both are nonnegative USD decimal values with at most two decimals. An unconfigured value is distinct from an explicit zero. The customer-total preview adds the two amounts, for example USD 1 cost plus USD 1 Fondeka fee equals USD 2. Monthly product rules cannot be enabled through the editor until the applicable products have both amounts configured; same-code product overrides retain their separate scope.

These forms read the admin product-provider endpoint, where maintenance cost is provider-only. Customer product responses use the legacy `monthlyMaintenanceCost` property for the combined customer price; that customer response must not populate an admin edit form. Existing product fields are preserved on save.

In **Setup**, check the saved monthly maintenance mode. New installations default to **Manual**. **Automatic** assesses eligible cards on the last UTC calendar day. Both modes require a matching issuer cost, verified issue date and live card checks. By default only active cards that have reached their first monthly anniversary qualify. Use a manual batch for late evidence. Switching to Manual holds unsubmitted automatic monthly fees. Submitted charges keep reconciling. Purchase and one-off fees are unaffected.

Maintenance is one full fee per card/code/month with no proration or automatic past-month catch-up. Monthly charges have their own activity and accounting entry, with the billing period in `originReference`. Provider expense and customer collection status remain separate.

## Reconcile a monthly statement

Deploy the backend with `20270226_anchor_maintenance_coverage.sql` before using this workflow. The migration invalidates existing previews. Keep collection off while preparing the initial configuration.

1. Select the UTC billing month in **Monthly fees**. **Monthly reconciliation** reads `GET /admin-api/anchor/maintenance-coverage?month=YYYY-MM`. Compare the issuer debit, assessed fees, outstanding balance and confirmed collections for the entire month. Realized revenue excludes recovered issuer costs.
2. Open **Record an Anchor statement**. Verify the actual maintenance debit to Fondeka and check that Anchor has not already charged the customer. Enter the unique issuer reference and total in **USD cents**. A consolidated statement may remain unallocated until the issuer supplies a full breakdown.
3. Paste up to 10,000 rows with the exact header `nativeCardId,cardId,costMinor,originalIssueAt,absorbed`. Use UTC timestamps ending in `Z`. Leave an unknown local ID or issue date blank for investigation. Set `absorbed` to `true` only for costs Fondeka will cover. Exclude card numbers, security codes, names and contact details.
4. Choose **Review statement**. Check the month, total, row count, missing evidence and absorbed cost before confirming. Recording sends the statement to `POST /admin-api/anchor/maintenance-coverage/statements?month=YYYY-MM`. To correct an unassessed debit, select its saved reference and replace the full allocation. An assessed statement is locked.
5. Compare **Current cards and missing evidence** with **Statements and card costs**. The inventory uses current restrictions even for past months. Filter by reference or outcome to investigate discrepancies. Only matched, verified costs can proceed.
6. In **Product rules for all months**, check both prices and the waiting period. The choices are one calendar month, a number of days, skipping the issue month or no minimum age. Age uses the earlier of now and month-end. Eligible customer freezes, unpaid fees and overdue loan restrictions require separate repayment. The card stays blocked. Saving sends the current policy version to `PUT /admin-api/anchor/maintenance-coverage/products/{id}`.

Statement and policy changes invalidate earlier previews. The dashboard reloads settings and monthly evidence after a write. If the result is uncertain, check those records before trying again. Saving evidence never directly submits a debit. When automatic collection is enabled, the worker can assess verified costs at month-end.

## Maintenance batches

In **Monthly fees**, choose the current or a past UTC month. The fee code defaults to `MONTHLY_MAINTENANCE` and remains editable under Advanced options, with existing monthly rule codes offered as suggestions. Save the review-and-approve monthly mode in Setup before creating a preview. Collection may remain off while preparing it; final settings should be saved before the preview intended for submission. Saved plans use readable month names, with technical identifiers and timestamps available under Batch details.

**Preview monthly fees** sends POST `/admin-api/anchor/maintenance-batches` with a stable request UUID, month and code. That intent is saved in actor-scoped browser session storage before sending. A lost response freezes the inputs and offers recovery with the same body and UUID, including after reload. Opening the page never creates or approves a batch. Preparing a preview creates no fee assessments, fee transactions or provider charges.

The saved batch and its cards are read using GET `/{id}` and GET `/{id}/cards?limit=50&offset=0`. BUILDING progress shows actual evaluated/inventory counts, an activity indicator, elapsed time and the next check. Automatic GET checks run every five seconds during evaluation/queuing and every ten seconds while collections are pending, stopping after 12 checks or on errors. Checks pause in background tabs. **Check progress** refreshes and resumes the bounded checks. No browser timer submits fees.

The page shows the server's full-plan eligible count, planned customer fees, planned provider recovery and planned Fondeka fee. The plan includes any separate repayments. A preview reserves no funds and recognizes no revenue. A paginated per-card table shows states, exclusions, source identity, frozen amounts and charge references. Exclusion counts come from the full summary. Open a row for the collection method and saved price. Previously queued automatic fees retain their saved reference and price and can be adopted by approval without another assessment.

All server blocking reasons are displayed, including unavailable collection, missing destination, changed settings, non-manual mode, incomplete or expired previews and no eligible cards. READY previews expire after 30 minutes. **Review batch** is available only for a valid current plan with readable rows, unchanged saved settings and `canSubmit: true`. A final review shows month, destination, eligible count, totals and expiry and requires explicit confirmation. POST `/{id}/submit` sends only the reviewed `batch.version`. HTTP 202 approves the plan; it does not confirm payment.

An uncertain submission retains the exact batch and version. Reload reads its saved state first. **Retry saved submission** reuses that version; no amounts, card IDs or new authorisation intent are substituted. A stale/rejected submission reloads the batch for review. Preparing another preview is blocked while approval remains uncertain.

SUBMITTED means the worker is handling approved rows. QUEUED means that pass finished, including possible review holds. Outcome cards separately show queued, pending, review, completed and failed counts, plus confirmed collection, provider recovery and realised Fondeka revenue. A queued fee is never labelled paid. Row charge links use the existing protected charge detail and GET-only reconciliation. Charge details link back to `maintenanceBatchId`. **Open another saved batch** accepts its UUID; the latest locator survives reload without storing card/financial rows in the browser.

Charges use a plain-array offset list with no inferred global totals. Their saved description and revenue destination are preserved in details. Purchase/decline fees link to their originating transaction; monthly and standalone manual fees link to their accounting entry. Card service fee entries display the total gross fee rather than their zero principal or Fondeka's revenue component. Existing card detail permissions still apply to card links. Charge details and timelines show provider cost separately from Fondeka revenue. A missing historical split is unavailable, rather than assumed zero.

## Purchase and fee transaction reporting

See [Anchor payment completion and receipt reporting](admin-anchor-settlement-review.md) for authorization-based completion and settlement metadata.

Admin transaction lists and card activities retain standalone `CARD_SERVICE_FEE` rows, including attached fees, with the backend's pagination and counts. Each row keeps its own reference, accounting transaction ID, amount and collection status. The displayed fee amount uses the full card debit, not the zero accounting principal. Card activities show the returned action, status, amount, note and separate links to the fee and its original transaction.

Purchases show the server's `cardFeeSummary`: collected fees, recovered provider cost, collected Fondeka revenue, pending fees and fees requiring review. These are USD major units, preserved as decimal strings. The related-fees table shows each saved allocation and recognized revenue, with links to that fee's own details and timeline. Missing money values remain unavailable. The dashboard never adds related rows to the summary: they describe the same accounting entries.

Completed fees with `recoveryTransactionId` are labeled **Paid through recovery**
and link to the collecting payment. Their recognized revenue stays the supplied
zero because collection is accounted for on that payment. The fee receipt and
`CARD_FEE_COMPLETED_BY_RECOVERY` timeline expose the recovery evidence. A pending
or later failed native attempt does not downgrade the paid fee. A later extra
provider collection opens a separate excess-review notice and reimbursement
queue link. See [completed recovery-paid fees](admin-card-fee-recovery.md#completed-fees-paid-through-recovery)
and its `20270206` backend rollout requirement.

For standalone card-fee/recovery income, transaction details use
`recognizedCardFeeRevenueUsd`, with nullable persisted recognition amount/revenue
shown separately. Internal fee/commission quotes remain audit fields. Processing
fees and FX retain their independent accounting. Missing recognition never falls
back to those quotes. Portfolio totals and generated reports use backend results;
purchase fee rollups are not added a second time. Saved reports are unchanged
by recognition backfill; generate a new report to include repaired figures.

A verified Anchor authorization completes the merchant purchase, independently of whether a separate fee is collected. Review, pending, failed and canceled fees are not presented as collected revenue. A standalone fee's detail panel shows its own accounting status and provider/Fondeka allocation, plus explicit links to the original purchase when `originTransactionId` is supplied.

Transaction links use `transactionId` with an explicit `view=details` or `view=timeline`. The page loads that exact resource and rejects a different returned ID; it does not redirect an attached fee to its parent. Plain transaction-ID filters retain their list behavior. Stale detail, receipt and timeline responses cannot replace a different selected transaction.

`CARD_FEE_LINKED` identifies a linked accounting entry without claiming collection. `CARD_FEE_STATUS` shows the supplied charge status, error and cent-based allocation. `RELATED_CARD_TRANSACTION` explicitly links to the original timeline where the provider exchanges are recorded; existing events on the fee remain visible. Provider request/response evidence and reconstructed-capture labels stay in the normal investigation timeline. Opening these links performs reads only and never retries a provider charge.

`scripts/card-fee-reporting.test.cjs` checks exact money, server-owned rollups, independent purchase/fee statuses, fee/original navigation, stale responses, pagination, English/French labels and timeline amounts using synthetic data. Deploy the backend reporting contract before relying on its new fields; this dashboard change does not perform the production recoveries described in the backend guide.

## One-off fees

Use **Charge one card** on the Anchor page, or **One-off card fee** in card details to prefill the internal card ID. Both ADMIN and SUPER_ADMIN full profiles can prepare a fee on the Anchor page. Existing card-detail access rules still apply. Enter the total card debit, an explicit provider cost (including 0.00 when appropriate) and a customer-visible reason. An optional original purchase transaction ID is available under its own disclosure. Review the existing fees and allocation, then explicitly queue the request. New requests require collection to be enabled with a revenue account; automatic rules may remain off.

The form saves its exact card, request UUID and payload in actor-scoped browser session storage before POST `/admin-api/cards/{cardId}/charges`. An uncertain response freezes the form. **Retry saved request** reuses that same UUID and body, including after reload or a collection pause. Storage failure prevents submission. Validation rejections may be edited; conflicts remain saved for investigation. No retry creates a replacement UUID automatically.

HTTP 202 is acceptance into the queue, not proof of collection. The result shows its status and split; **Refresh** uses GET `/admin-api/anchor/charges/{reference}`. The normal charge table also monitors manual fees and exposes existing-charge reconciliation. The browser does not call Anchor directly or add a Fondeka wallet debit.

For SUBMITTING, PENDING and REVIEW_REQUIRED, **Check existing charge** asks for the existing Anchor charge ID. HTTP 202 queues a GET-only inquiry and refreshes the list. The browser never creates a provider charge, retries an uncertain submission or drives the worker with repeated reconciliation requests. Original transaction statuses and financial totals are unchanged. Supplied fee timeline links, capture-source labels and webhook IDs are displayed without joining another transaction's timeline.

Deploy the backend and migrations `20270177_anchor_fee_charges.sql`, `20270178_anchor_charge_origins.sql`, `20270188_anchor_fee_product_pricing.sql`, `20270189_admin_card_charges.sql`, `20270190_monthly_maintenance_pricing.sql` and `20270191_maintenance_batches.sql` before using the corresponding controls. Keep the existing worker profile and `ANCHOR_CARD_RECONCILIATION` cron enabled. A backend without that support shows an unavailable or recovery state. Provider charge acceptance and sandbox settlement still require separate validation before production activation.

Verification uses `scripts/anchor-fee-collection.test.cjs` and `scripts/anchor-maintenance.test.cjs` for exact component pricing, unconfigured monthly prices, role/scope guards, optimistic settings, preview/approval recovery, bounded polling, full-plan pagination, expiry, planned/realised amounts, links, fee timeline evidence and GET-only reconciliation. Tests use synthetic data; no Anchor charge or live setting is changed.


## Purchase fee timing and zero-amount activity

The Anchor fee Setup page offers `purchaseFeeTiming`: `AUTHORIZATION` or
`SETTLEMENT`, supplied by backend migration 20270196. Authorization is the default.
The selector is available only when the server reports its saved value; older
servers show an unavailable hint. Saves retain the current settings version and
the existing conflict/lost-response recovery. The server must echo the chosen
timing before the dashboard reports success.

Timing changes apply to new purchases using provider creation time. Existing
payments retain their chosen timing and price snapshot. Verified authorizations
complete the purchase, and zero-amount operations appear in card activities; a zero-amount purchase
does not attract a minimum purchase fee. The backend reconciliation worker
imports missing purchase events by GET and uses the same accounting fences.

An authorization fee is collected once per purchase. Settlement adds information to the same completed purchase and never creates another authorization fee, including when its amount is larger. The fee is marked completed only after Anchor confirms its collection.

## Payment monitoring and missing-event recovery

**Card payments** reads `/admin-api/anchor/payments?limit=50&offset=0` and
`/admin-api/anchor/payments/sync` when its tab becomes visible or the admin
refreshes. It does not poll in the background or run a recovery mutation on
opening. Plain-array pages use bounded offset pagination (25–200 rows) without
inventing a total count or a financial total from one page.

The snake_case observation fields remain distinct: provider payment state,
merchant settlement posting, the payment's saved purchase-fee timing, and any
fee-assessment marker. A null marker does not mean collected. Zero-value rows
remain visible. All four provider money fields are exact integer USD cents;
native identifiers and local links preserve their serialized values. Details
show authorized/settled/refunded/reversed amounts, provider times, native card
identity, original activity link and the fee-check reason. **View fee charges**
opens the separate fee history.

The scan summary uses `last_run_at`, `next_page`, `last_error`, `lease_until`
and the server's bounded recent-failure list. The next provider page is
zero-based. No active scan, clean recovery or completed fee is inferred from
an absent error. The automatic recovery cutoff is 18 December 2026 UTC;
known earlier payments are refreshed on their original activity, while unseen purchases before the cutoff remain excluded to avoid duplicate legacy imports.

**Find a missing payment** accepts the native `payment_id`, not a local card,
transaction reference or webhook ID. A row's **Details** uses its exact saved
native ID. After an explicit review of the recovery effect,
POST `/admin-api/anchor/payments/{paymentId}/reconcile` expects HTTP 200 with
an empty body. **Recovery scan** explicitly POSTs `/sync` and displays
`acquired`, `scanned`, `refreshed`, `failed` and `nextPage`. A refused lease
is shown as another scan already running; its zero counts are not presented as
this request's results. Scanned includes skipped/unchanged rows. Whole-scan
errors remain visible even if the individual failure count is zero.

Recovery performs provider GETs and can queue eligible fees under saved settings;
it never resubmits merchant payments. Requests are locked against duplicate
clicks and are never automatically repeated. Completion, conflict and uncertain
responses trigger fresh observation/status reads and refresh fee history.
Failed reads keep recovery disabled until refreshed. Original-transaction
links open the existing detail/activity screen with its normal fresh reads.
ADMIN/SUPER_ADMIN and report-scope guards remain in force. English and French
copy cover all states. Deploy migration `20270196_anchor_payment_visibility.sql`
and the matching backend first. Tests in `scripts/anchor-payments.test.cjs` use
synthetic evidence; no provider charge or production recovery is performed.
