# Confirmed provider fees and original withdrawal dispatch

Deploy backend migration `20270208_anchor_fee_evidence.sql` and the matching web
and worker release before using these controls. The dashboard uses the existing
admin session; unrestricted ADMIN and SUPER_ADMIN profiles can access them.
Provider credentials stay on the backend. Opening these screens sends no
assessment, charge, freeze, import, sync or withdrawal-resume request.

## Review confirmed decline billing

Open **Cards → Card fee protection → Provider fee evidence**, or
`/dashboard/cards/fee-protection#fee-evidence`. The evidence table is paginated;
its visible rows are not portfolio totals. Amounts are integer USD cents rendered
as dollars. Native Fee IDs and internal `wallet_` evidence IDs are labeled
separately. For wallet evidence, the copy action copies the actual provider
wallet transaction ID for Anchor inquiries. Assessment selection uses the
internal evidence ID.

An insufficient-funds decline alone creates no customer debt. Only confirmed,
identified provider billing can qualify, with the enrolled policy, exact cost,
card ownership and original failed activity verified by the backend. Tolerated
attempts, pending Fee resources and generic unallocated debits are not customer
debt. There is no local attempt counter or guessed fee/payment mapping. Native
and wallet evidence may confirm the same obligation; do not sum them as another
cost or revenue posting. Existing debt links remain the collection register.

The monitor reads `GET /anchor/card-risk/provider-fees` and its `/sync` status.
It shows each wallet's cursor, scan times, lease and errors, unallocated issue
counts/IDs and assessment errors. Activity older than five minutes is flagged;
an increase in unallocated issue counts is highlighted after refresh. A complete
scan does not mean every cost was attributed or recovered.

**Run bounded fee reconciliation** requires an explicit unchecked consent.
`POST /anchor/card-risk/provider-fees/sync` can queue prospective customer fee
assessment under enabled policies. It is not a read-only preview, although it
does not directly submit an Anchor Charge. Its scanned/recorded/review/assessment
counts are per-pass observations, including replays, rather than collected fees.

**Import saved fee notifications** accepts 1–50 distinct saved native webhook
IDs through `/anchor/card-risk/provider-fees/import`. Each selected result is
shown, including partial failures. Importing evidence does not reset outbox
status, submit arbitrary webhook JSON or approve historical assessment.

## Assess reviewed historical declines

Select up to 200 imported evidence IDs and choose **Review historical
assessment**, or open the **Historical decline assessment** tab. Enter an explicit
Fondeka fee in USD and an audit reason. The backend checks that price against the
selected cards' enrolled policies. The preview creates an audit only, with no
debt, charge, freeze or payment.

Review every frozen item, held reason and the exact customer/provider/expected
Fondeka fee totals. Held and duplicate confirmation channels are excluded from
eligible totals. The preview POST returns a summary; the subsequent GET supplies
the saved snapshot and server expiry. A preview is approvable only after this
GET, before expiry and with eligible fees. Submission re-reads the same snapshot
and sends only its saved `previewHash`, after a deliberate unchecked review.
Changed snapshots and conflicts require review again; no replacement preview is
created automatically.

Approval creates debts and queues their combined fees; it is not collection.
The page follows resulting debt states with bounded ten-second GET polling,
pausing when hidden or on errors/denied access. Existing debt details show
collection attempts and provider freeze outcomes. Approved unpaid fees can then
use the separate [unpaid-fee recovery strategies](admin-card-fee-recovery.md).

Saved assessment IDs/hashes and uncertain approval intents are retained in
admin-scoped session storage. Reloading reads the same assessment first; it does
not automatically approve it. A known UUID can also be opened explicitly or via
`?declineAssessmentId=<uuid>`. A lost preview response has no client-generated
backend request key: use the audit's saved ID where available, or explicitly
prepare another preview. Do not infer that a preview approved anything.

## Resume an externally verified unsubmitted withdrawal

Open an original `WITHDRAW_FROM_CARD` transaction's details and choose **Inspect
dispatch**. `GET /anchor/card-withdrawals/{transactionId}/dispatch` shows the
current transaction version, original event, stage, failures and local submission
evidence. The dashboard does not hardcode incident transaction/event IDs.

Only an eligible failed inactive original event can be selected. Existing
submission evidence, active work, refunds and terminal states prevent a fresh
resume. A missing historical handler timestamp is not proof of non-submission.
Check both Anchor and the payout provider, enter the external review reference
and reason, and deliberately confirm that neither unload nor payout was
submitted. Local absence alone is insufficient.

The resume POST sends that original event ID, the inspected transaction version,
confirmation and review text. Its exact body is saved before submission. A lost
response retains that body for a fresh inspection and explicit identical retry;
it does not generate another withdrawal or alter its amount/reference. A known
validation/version rejection allows the rejected intent to be discarded before
reviewing current evidence. `QUEUED` and `ALREADY_RESUMED` mean the original work
is queued/already resumed, not that funds were paid. The original transaction and
open investigation timeline refresh afterwards.

Backend submission fences and provider reconciliation remain authoritative.
Accepted unresolved top-ups and pending refunds receive no new fail, refund or
replacement-funding action from this integration.

English/French copy, exact monetary units, role guards, partial import results,
stale previews and lost-response handling are tested with synthetic APIs only.
No production recovery or provider financial request is part of frontend
validation.
