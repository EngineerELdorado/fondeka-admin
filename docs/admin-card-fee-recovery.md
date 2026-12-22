# Recover approved unpaid card fees

Open **Cards → Anchor card fees → Recover unpaid fees**, or
`/dashboard/cards/fee-recoveries`. The fee-protection screen links to the same
page. A stored, unrestricted ADMIN/SUPER_ADMIN profile is required; review mode
does not mount this workspace. Deploy the matching backend and its
`20270203_admin_card_fee_recovery.sql` migration first. The worker uses
`CARD_RECOVERY`.

This is separate from missed-purchase assessment and maintenance approval.
Only existing approved obligations are recovered. Prices are their saved
assessment prices; unassessed historical declines and unrelated loan repayments
are not included. New previews default to **Charge the card, then ask the
customer** (`CHARGE_THEN_CUSTOMER_PAYMENT`), matching the backend default for an
omitted or null strategy. The dashboard sends the chosen strategy explicitly.
Choose **Ask the customer to pay** when native charge access is unavailable, or
**Charge the card only** to stop without freezing through this workflow.
Existing previews keep their saved strategy. Reading charges successfully does
not prove permission to debit cards or successful collection.

For confirmed provider-billed historical declines without an existing debt, use
[historical decline assessment](admin-anchor-fee-evidence.md) first. Its preview
and approval are separate from recovering these already approved obligations.
The preparation section links directly to **Provider fee evidence**. Tolerated
declines do not create debt from their status or a local attempt counter.

## Customer-message preview on fee transactions

Open a **Card service fee** transaction to see **Customer-payment preview**.
It shows the backend's `customerPaymentRecoveryPreview.feeItem.explanation`
and the fallback notification subject/message, with the original assessed
amount and the customer's language. Original purchases also show a separate,
expandable preview for each attached `cardFees[]` entry below the fee table.
The dashboard labels `INITIATED` fees as **Awaiting collection**.

Customer text is displayed exactly as returned, including merchant/date context
and reactivation instructions. Its language comes from the customer account,
independently of the dashboard language. Only the surrounding labels are
translated by the dashboard. No fallback text, merchant or date is invented.
A missing notification body is marked unavailable; a missing or unsupported
preview is omitted. This requires the matching backend that exposes
`customerPaymentRecoveryPreview` on fee details and attached fees.

The preview describes what the customer would see if customer payment were
requested now. It does not prove that the card was paused or the message was
delivered. It is also shown on completed fees as a hypothetical preview, without
changing their collection status or recognized revenue. Opening it makes no
charge, freeze, recovery or notification request. Existing regulator-mode
restrictions also hide these previews.

## Automatic customer-payment fallback

Deploy `20270205_automatic_card_fee_recovery.sql` with the updated web and
worker. With collection and `CARD_RECOVERY` enabled, the collector can route
existing approved queued fees to customer payment when verified available USD
card funds cannot cover them. It creates no additional assessment. The browser
does not start this fallback or ask the worker to freeze a card on page entry.

The **Repayment and card reactivation** disclosure explains that a historical
`CARD_DELETED_BY_PROVIDER` borrowing-risk marker alone does not require support
to recover another issued card blocked for `CARD_FEE_ARREARS`. The marker remains
for loan eligibility; no marker deletion or production cleanup is needed.
Blacklist entries, linked refund restrictions, explicit manual/security blocks
and unknown/specific provider restrictions still apply. The dashboard does not
reinterpret a held card as eligible from its marker or override server decisions.

Customers receive localized in-app payment instructions. Reactivation follows
confirmed obligations and the remaining account/card checks; a failed provider
unfreeze does not require another payment. A prior user freeze remains preserved.
Fee-protection guidance likewise distinguishes payment from verified reactivation
without implying every customer recovery requires a manual unblock.

Saved recoveries and details label `automatic: true` as **Automatic recovery**.
Null `created_by` and `submitted_by` remain system-origin evidence: no admin ID
is invented. The page shows the automatic collector and explains that admin
approval is not applicable. Automatic batches have `CUSTOMER_PAYMENT` strategy,
cannot force unknown outcomes or submit native charges, and have no preview
approval checkbox/button. Client validation rejects incompatible automatic
metadata. Older batches without the new flag keep their existing manual flow.
Human-created previews retain deliberate review and submission.

Collection is reserved before provider freezing. Existing fees cannot also be
submitted natively while customer recovery is pending. Local restriction,
pending/confirmed provider freeze, errors, remaining fees and confirmed outcomes
remain separate. `FINISHED` still means the worker pass ended, not that the
customer paid. Failed customer payments leave recovery outstanding; paying does
not bypass other fee/loan/account restrictions or erase a prior user freeze.

`CARD_BALANCE_UNVERIFIED` and `CUSTOMER_RECOVERY_REQUIRES_REVIEW` show localized
investigation guidance and the original diagnostic code. Neither is presented
as confirmed insufficient funds or successful collection. The audit timeline
labels `AUTOMATIC_CUSTOMER_RECOVERY_STARTED` and preserves its recorded details.

After confirmed customer payment, original native charges can be `CANCELED`
with `CUSTOMER_FEE_RECOVERY`. Charge history/details identify this as **Paid
through recovery**, rather than a waiver or unpaid cancellation, and offer no
native resubmission. Reserved but unpaid `CUSTOMER_PAYMENT_RECOVERY` rows remain
unpaid. Original statuses and saved amounts are preserved. Recovery payment IDs
are shown as opaque evidence only when returned; the current charge DTO may
omit them. The dashboard does not guess a transaction or batch link from such
an ID. Collection and revenue remain the server's confirmed recovery totals.

## Completed fees paid through recovery

Deploy `20270206_paid_card_fee_completion.sql` with the matching web/worker.
Confirmed `CARD_FEE_RECOVERY` payments complete the original fee transaction and
receipt, including fees previously in manual intervention or definitively
failed. Historical repair is idempotent and creates no further collection.
The original native charge's cancellation/status is a separate provider attempt;
it is never used by the dashboard to downgrade a completed fee transaction.

Purchase details label completed `cardFees` with a `recoveryTransactionId` as
**Paid through recovery**, linking to the transaction that collected them. The
fee's own details use receipt `collectionMethod: CUSTOMER_RECOVERY` and show the
recovery payment/reference, accounting transaction, provider outcome pending
state and latest supplied native attempt status. Separately fetched receipts
feed this view as well as embedded receipts. Missing or unsafe IDs never become
guessed links. The original amount and provider/Fondeka allocation remain intact.

The linked fee's supplied `recognizedRevenueAmount` remains zero: the recovery
payment already accounts for the collection. Parent summaries remain the server's
rollups; the browser adds no linked fee amounts or revenue to them. Fee detail
copy distinguishes saved allocations from recognized income. A completed fee
remains paid while an unknown native outcome is reconciled, or after a later
provider failure.

The `FONDEKA / CARD_FEE_COMPLETED_BY_RECOVERY` timeline entry links to the same
collecting payment and explains any pending provider verification. It is not
rendered as an Anchor HTTP exchange. A receipt with
`additionalProviderCollectionRequiresReview: true` shows a separate review notice
and opens the existing excess-collection queue directly. That queue still requires
an independently executed/verified refund before recording reimbursement; opening
the link makes GET requests only. No dashboard completion, debit or refund action
is added by this integration.

## Reviewed admin recovery

Choose an explicit card list, or explicitly select all unpaid cards (up to 1,000
per preview). Preparing a preview creates an audit but no charge or freeze.
HTTP 403 refusals without charge IDs require the separate reviewed-refusal
option. Unknown outcomes are held unless the advanced forced-recovery option is
selected. A forced preview shows the full eligible unknown amount and the
double-collection/reimbursement warning; its acknowledgement starts unchecked.

## Revenue across collection methods

The backend assigns one persisted revenue owner per assessed fee key, across
native charges/retries, customer recovery and legacy USD-wallet repayment. The
first verified collection owns its immutable amount/cost snapshot; later physical
collections are excess for reimbursement review, not additional fee income.

Transaction details use `recognizedCardFeeRevenueUsd` for the card-fee income
component. For `CARD_SERVICE_FEE`, it replaces the quoted internal-fee revenue;
for `CARD_FEE_RECOVERY`, it replaces the quoted commission revenue. Collection
processing fees, consolidated FX and other independent income stay separate.
Quoted internal fee/commission fields remain visible as quotes, and are not
silently changed or used as a fallback if recognized revenue is unavailable.
The card-fee breakdown sums decimal USD values exactly, preserving explicit zero.

The recognition panel shows the effective backend revenue plus nullable persisted
`cardFeeRecognizedAmountUsd` and `cardFeeRecognizedRevenueUsd`. Missing persisted
snapshots remain unavailable while bounded backend backfill proceeds; they are
not inferred from a price quote or another fee's fields. The browser does not
perform recognition, reassign an owner or start backfill.

A USD 6.69 collection with USD 3.65 provider recovery and USD 3.04 Fondeka fee
recognizes USD 3.04 once. Its completed original/duplicate representations can
show USD 0 recognized revenue even though their original quote remains USD 3.04.
`cardFees` and `cardFeeSummary` attribute that same collection to the purchase;
they are never added to standalone transaction income or portfolio totals.
Dashboard totals and report financial data remain backend-owned. Saved report
snapshots do not change; explicitly generate a new report after backfill to
include repaired recognition. No report is automatically replaced or regenerated.

Review the saved strategy, exact fee items, original card status and eligible
card/amount/cost/revenue plan. Submission sends only the saved preview hash and
deliberate risk acknowledgement. Review-only cards do not prevent approval of
eligible cards. Stale/expired previews require another explicit preview.

An approval is persisted per admin in browser session storage before POST.
After a lost response, refresh the same batch first, then explicitly retry the
same approval if it remains eligible. No timer submits or creates previews.
An uncertain preview creation requires inspection of saved recoveries before
another explicit preview. Storage failure disables approval. Actor/profile
changes unmount the workspace; 401/403 stops monitoring and clears displayed
financial data.

Cards, saved batches, events and reimbursements are paginated separately.
The summary covers the whole batch; a visible card page never supplies totals.
All minor-unit values are parsed and summed exactly as USD cents. Original
approved values, remaining obligations, confirmed collection, provider recovery,
realized revenue and excess remain separate. Only eligible cards are approved.
`FINISHED` means the provider work pass finished, not that every customer paid.
Customer payment and card reactivation remain subject to the backend's fee,
loan/account restrictions and preservation of user freezes.

Pending provider work is read about every ten seconds in a visible tab. Hidden
tabs pause, authorization errors stop, and finished/review/waiting-for-customer
states require a normal refresh. The reimbursement tab refreshes read-only every
30 seconds; later duplicate evidence can appear after a batch finishes. Original
fee references open the existing charge detail/GET-only reconciliation flow.
There is no reset-submission or replacement-fee action in this UI.

Reimbursement recording requires a verified refund reference and an explicit
confirmation that money was already returned using the existing refund process.
The dialog re-reads the queue and checks that the reviewed amount/evidence still
match before recording metadata. It calls no money-transfer endpoint. A lost
record response is not automatically repeated; refresh and inspect the queue.
New excess remains a reimbursement liability, never extra income.

Payment monitoring preserves zero-value DECLINED rows and displays
`decline_reason`. The current observations endpoint does not supply merchant
names; use its original transaction link for that detail. If `merchant_name` is
supplied by a later backend, payment details can display it. Import/sync does not
create a fee assessment by itself.

Validation uses synthetic API responses only. It runs no migrations, provider
charges/freezes, customer notifications, production refunds or deployments.

Approval controls now list their current locks beside the checkbox and final
button, with the read error in the same section. Expired, conflicted or empty
previews offer **Prepare a fresh preview** without creating it automatically.
An uncertain saved approval cannot be discarded through that action. Missing
fresh evidence offers a read-only refresh; review/risk confirmations are still
required and no client lock bypasses server validation.
