# Missed Anchor purchase fee recovery

Open **Cards & Products → Card Providers → Anchor fee collection → Card
payments → Recover missed fees**, or
`/dashboard/cards/anchor-fees#purchase-fee-recovery`. Full ADMIN and SUPER_ADMIN
profiles can use it; restricted partner and other roles cannot mount the flow.
Deploy backend migration `20270197_anchor_purchase_recovery.sql` first and run
the worker with `ANCHOR_CARD_RECONCILIATION` enabled.

Choose a past period in explicit UTC instants, with an inclusive start and
exclusive end. The period starts on or after 18 December 2026 and spans at most
31 days. Up to six fractional-second digits are preserved without JavaScript
millisecond rounding. The default purchase fee code is `CARD_PURCHASE` and can
be changed under Advanced. Candidates come from persisted payment observations;
the worker also checks the actual merchant date. Sync missing payment activity
first, then create a fresh preview to include newly observed payments.

**Preview missed fees** persists its UUID and exact from/to/code in actor-scoped
browser session storage before POST `/admin-api/anchor/purchase-fee-recovery`.
HTTP 202 saves a durable preview without fee assessments or provider debits.
Timeouts and reloads read that UUID first. An unresolved preview can be recovered
only with the same request; another UUID or scope is not silently substituted.
Rejected validation requests can be edited explicitly. No financial rows,
provider credentials or signed URLs are stored for recovery.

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
Provider-completed charges awaiting accounting remain in progress. Collected
amounts and realised revenue use only the server's new-recovery, completed and
accounted totals. Existing charges stay separate. A pending purchase and a
completed fee may coexist. All money is exact integer USD cents, displayed as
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
