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

Choose an explicit card list, or explicitly select all unpaid cards (up to 1,000
per preview). Preparing a preview creates an audit but no charge or freeze.
HTTP 403 refusals without charge IDs require the separate reviewed-refusal
option. Unknown outcomes are held unless the advanced forced-recovery option is
selected. A forced preview shows the full eligible unknown amount and the
double-collection/reimbursement warning; its acknowledgement starts unchecked.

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

Validation uses synthetic API responses only. This dashboard work does not run
migrations, configure provider keys, charge/freeze cards, send notifications,
record production refunds, commit, push or deploy anything.

Approval controls now list their current locks beside the checkbox and final
button, with the read error in the same section. Expired, conflicted or empty
previews offer **Prepare a fresh preview** without creating it automatically.
An uncertain saved approval cannot be discarded through that action. Missing
fresh evidence offers a read-only refresh; review/risk confirmations are still
required and no client lock bypasses server validation.
