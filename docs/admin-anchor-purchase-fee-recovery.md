# Missed Anchor purchase fee recovery

Open **Cards & Products → Card Providers → Anchor fee collection → Card
payments → Recover missed fees**, or
`/dashboard/cards/anchor-fees#purchase-fee-recovery`. Full ADMIN and SUPER_ADMIN
profiles can use it; restricted partner and other roles cannot mount the flow.
Deploy backend migration `20270197_anchor_purchase_recovery.sql` first and run
the worker with `ANCHOR_CARD_RECONCILIATION` enabled. Billing-date recovery also
requires web and worker migration `20270204_anchor_provider_billed_recovery.sql`.

Choose a past period in explicit UTC instants, with an inclusive start and
exclusive end. The period starts on or after 18 December 2026 and spans at most
31 days. Up to six fractional-second digits are preserved without JavaScript
millisecond rounding. The default purchase fee code is `CARD_PURCHASE` and can
be changed under Advanced. **Purchase date** remains the default. In that mode,
candidates come from persisted payment observations;
the worker also checks the actual merchant date. Sync missing payment activity
first, then create a fresh preview to include newly observed payments.

**Preview missed fees** persists its UUID and exact from/to/code/date basis in actor-scoped
browser session storage before POST `/admin-api/anchor/purchase-fee-recovery`.
HTTP 202 saves a durable preview without fee assessments or provider debits.
Timeouts and reloads read that UUID first. An unresolved preview can be recovered
only with the same request; another UUID or scope is not silently substituted.
Rejected validation requests can be edited explicitly. No financial rows,
provider credentials or signed URLs are stored for recovery.

**Anchor billing date** selects identified purchase fees by their verified
posting date in Anchor's USD fee wallet. A purchase before 18 December can
therefore qualify through a later bill. The merchant date and activation dates
are never changed. Old saved requests without a date basis replay with the
original omitted field and retain purchase-date behavior. The saved batch's
basis appears in history, review and approval, and participates in the approval
fingerprint. A response with a different basis is rejected.

Before a billing-date preview, **Import next pages** explicitly POSTs
`/provider-fees/sync`. Each call reads at most two provider pages. **Refresh
import status** reads the GET route; bounded status polling never starts an
import. The panel shows the wallet, cursor, lease, last successful completion
and errors. Processed evidence may already exist; the imported count is not a
count of debits created. A completed error-free scan must be less than 15 minutes
old. No import assesses a customer fee or approves collection.

The saved provider source list uses `/{id}/provider-fees`, independently paged
with 25–200 entries. Its full frozen debit count/amount and unmatched count/amount
remain separate from proposed customer recovery. Unmatched sources remain visible
even when absent from the payment list. Resolve the exact payment/card and
original activity, reconcile/import the payment where appropriate, then create
a fresh preview. New imports do not expand an existing manifest. Details show
the verified billed amount/date, wallet/payment/card IDs and signed before/after
balances, preserving integer-cent precision.

For `LEGACY_PRIOR_FEE_REVIEW_REQUIRED`, open the payment's details, check the
BridgeCard transaction, customer fee history and provider evidence, then enter
an internal review reference and explicitly confirm that no customer fee was
previously collected. The dashboard POSTs `/{id}/payments/{paymentId}/confirm-no-prior-fee`
with the current version, true consent and reference (maximum 500 characters).
Known existing fees cannot use this confirmation. Recording the audit returns
the preview to BUILDING; it does not approve any fee. Poll to READY, review the
new totals, then separately approve its current version. Version/evidence changes
clear the checkbox and reference. Conflicts or lost replies refresh saved state
without an automatic confirmation retry or approval.

In billing-date mode, the backend quote replaces the estimated provider component
with the actual bill. A USD 1.20 bill plus USD 1 Fondeka fee displays USD 2.20,
with USD 1.20 provider recovery and USD 1 planned revenue. The browser does not
add the old estimate or recalculate the tariff. Only completed, accounted fees
contribute to recovered cost or realised revenue; imported wallet evidence is
not booked again as an expense.

The saved view separates the workflow checkpoint from `progressStatus` and live
counts. Planned totals cover **new** recovery fees only. Existing attempted,
held, failed or completed obligations have separate counts and status groups,
including before approval; opening another preview never re-submits them.
Available-funds estimates are labelled as estimates, not reservations. Approval
covers all eligible fees, including those waiting for available card funds.

The per-payment table pages through GET `/{id}/payments?limit=50&offset=0`, with
25–200 rows per request. Full-plan totals never come from the current page.
Details expose identity and price snapshots, authorization basis, available
balance evidence, transaction/verification times and linked original/fee
transactions. Card/account links retain their existing permissions. A separate
saved-batch list reads plain metadata pages of 10, 20 or 50 entries; it has no
invented overall count or financial totals. A known UUID can be opened directly,
including `?purchaseRecoveryBatchId=<uuid>`.

**Check provider access and destination** explicitly POSTs `/{id}/check-access`.
The backend performs provider GETs, recording its Charge API read diagnostic
and checking the exact active USD revenue DepositAccount. The UI distinguishes
those two facts: a successful read does not prove charge-creation permission.
Fresh revenue verification is required separately from any operator assertion.

Under **Record Anchor support confirmation**, an admin must explicitly confirm
that Anchor enabled Card-source USD charge access and enter a support reference
of at most 200 plain-text characters. POST `/{id}/confirm-provider-access` sends
only that reference and the current batch version. It is labelled an audited
operator assertion, not provider verification, and the original diagnostic stays
visible. Credentials must never be entered. Confirmation can resume unsubmitted
work but never resets an attempted charge. Every access action refetches the
saved batch afterward; neither runs merely because the page opens.

**Review recovery plan** opens a readable, freshly loaded preview/page even when
approval is blocked. The page and review dialog explain server blockers and
expired access/destination evidence, so a ready preview does not leave an
unexplained inactive review button. Opening review performs no POST. Approval
still requires server `canSubmit: true`, an unexpired preview and access evidence
no older than 15 minutes, including separate revenue verification. The review freezes the scope,
destination, version and full-plan amounts and starts with an unchecked consent.
POST `/{id}/submit` sends the saved version only. The client also rechecks its
latest evidence so an old review handler cannot approve a newly changed plan.
A conflict reloads evidence without approving it or creating another preview.

Before submission, its exact batch/version are saved for recovery. A lost
response first reads the saved state. An already-submitted batch resolves by
GET; otherwise **Recover saved approval** repeats that same batch/version
explicitly. It never authorizes another amount or inventory. HTTP 202 is
approval, not proof of collection. Unresolved approval prevents another intent.

Selected batch and visible payment-page GETs run every 10 seconds during active
verification, queuing, collection or accounting, or every 30 seconds when waiting
for funds. Checks stop after 12 polls, on errors, while hidden/backgrounded, and
for ready, paused, blocked, review or terminal outcomes. **Check progress**
refreshes and resumes the bounded checks. No timer invokes a POST.

Queued `WAITING_FOR_CARD_FUNDS` and `CARD_BALANCE_UNVERIFIED` rows remain visible.
With the automatic-fallback backend, eligible low-balance queued fees are routed
to customer payment instead of indefinite fund retries. Inspect **Recover unpaid
fees → Saved recoveries** for system-origin batches. Unverified balances and
`CUSTOMER_RECOVERY_REQUIRES_REVIEW` need investigation. A native charge canceled
with `CUSTOMER_FEE_RECOVERY` was paid through confirmed customer recovery, not
waived; do not create a replacement purchase fee. See the [recovery guide](admin-card-fee-recovery.md).
Provider-completed charges awaiting accounting remain in progress. Collected
amounts and realised revenue use only the server's new-recovery, completed and
accounted totals. Existing charges stay separate. A completed purchase can have an unpaid,
pending or failed fee. All money is exact integer USD cents, displayed as
USD major units with the provider-cost/Fondeka-revenue split for admins.

Charge links open the existing protected charge detail. Its recovery action
queues a GET inquiry against an existing provider charge ID. There is no reset,
replacement-reference or repeat-debit control. Older unknown outcomes retain
their original transaction timeline for investigation.

The API uses the current admin bearer session and `Cache-Control: no-store`.
Browser code never contacts Anchor or handles its API key. English/French copy
covers progress, exclusions, blockers, funds/access waits and accounting.
`scripts/anchor-purchase-recovery.test.cjs` uses synthetic evidence for UTC
precision, frozen-intent recovery, role/scope guards, explicit approval/access,
stale versions, bounded paging/polling and separate financial outcomes. No
production data, settings or provider charges are changed by these checks.

The final approval dialog now includes its own refresh, provider-access/revenue
verification and re-review controls. A changed snapshot requires **Review updated
plan**, which displays the new saved values and clears consent before approval.
Expired/settings-changed plans offer a fresh preparation action; this does not
create or submit a preview. Existing-only fees link to the separate unpaid-fee
recovery page. Backend blockers and read errors remain visible beside the final
checkbox; no action bypasses approval eligibility or automatically submits fees.
