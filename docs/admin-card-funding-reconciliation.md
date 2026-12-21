# Anchor card top-up investigation

Open the original **FUND_CARD** transaction in `/dashboard/transactions`, then
use **Anchor card top-up lookup**. Full ADMIN/SUPER_ADMIN profiles can inspect
eligible Anchor/BridgeCard transactions outside review mode. Opening the panel
performs no provider lookup or reconciliation automatically.

Enter the native card funding **ledger transaction ID**, or let the backend
discover a saved candidate. A webhook event ID or merchant payment ID is not a
funding ledger ID. Choosing a candidate still requires a proof lookup. The
browser calls only the authenticated Fondeka admin API.

The Fondeka `TX…` reference, native ledger transaction ID (`…-anc_txn`) and native
transfer ID (`…-anc_ctf`) are separate identifiers. The ledger input rejects
the original Fondeka reference and recognized transfer/card/payment ID formats.
The compatibility acknowledgement only echoes our reference; the browser never
constructs a native transfer ID from it. Leave the input blank for backend
discovery of saved proof. Only the backend uses webhook-supplied or verified
bound transfer IDs for transfer GETs.

Before lookup, the panel shows the current local reference/status and explains
that processing is not confirmed card credit. Unknown/manual-review top-ups are
being checked. Both English and French notices ask the customer to wait for
confirmation before trying again. A receipt message is shown in this context
only when its returned status matches the current local transaction. Confirmed
receipt messages retain the backend's card credit and total paid, including
fees and any differing payment currency; the browser does not recalculate them
or rewrite historical receipts.

Saved receipt transfer evidence is labeled separately and never prepopulates
the ledger input or promotes a pending top-up to completed. A stale receipt
success message cannot replace current pending/review guidance. The existing
receipt view and transaction refresh read corrected status/message responses
from the backend.

The panel displays the server's outcome, waiting/explanation message and
`localStatus` separately. `PROVIDER_PENDING` and `PROVIDER_FAILED` have no
reconciliation form or confirmation checkbox. Neither outcome changes the local
transaction or assumes a refund. In particular, a pending provider lookup does
not replace an existing local COMPLETED status with PROCESSING.

Completed-transfer proof displays `providerTransferId`,
`providerTransferStatus` and `confirmationSource`. Genuinely absent balances are
shown as **Unavailable** rather than zero, and partial supplied balances remain
exact integer-cent values. Both supplied balances must have the expected delta.
Only `COMPLETED_CARD_TRANSFER` with a valid transfer ID and COMPLETED status
permits absent balances. `LEDGER_BALANCES` and older responses without transfer
metadata retain the required before/after balance proof. Unknown/contradictory
transfer evidence cannot fall back to a successful ledger interpretation.

After an explicit lookup returns PROVIDER_PENDING, the panel performs another
lookup GET after 30 seconds. The countdown identifies the next check; manual
lookups also wait for that interval. HTTP 429 honors a longer Retry-After.
Background tabs pause automatic checks. They stop when the outcome changes,
proof is malformed/conflicting, authorization fails, the panel unmounts, or 30
automatic checks have run. A paused panel can be checked explicitly again;
this browser limit does not infer a provider failure or the worker's review
deadline. Refreshing the original local transaction remains a separate read.

REVIEW_REQUIRED still requires deliberate reference-less assignment and a
reason. CONFIRMED may represent exact-reference, existing-binding or the
backend's conservative unique-request matching, so it does not always show a
confirmation checkbox. Every reconciliation still requires a fresh eligible
proof, the returned version and a reason of up to 500 characters. A lost/stale
or HTTP 503 reconciliation response clears the old proof and requires another
lookup; no timer retries a POST. This flow never submits funding, a replacement
payment, a wallet debit or a refund.

Provider transfer GET evidence remains on the original transaction timeline as
`LOOKUP_CARD_FUNDING_TRANSFER`. The existing receipt payload view exposes
`anchorFundingTransferId`, `anchorFundingTransferStatus` and
`anchorFundingConfirmationSource` when returned. These are evidence fields, not
additional transactions or activities.

Release web/worker backend support and migrations 20270192, 20270194 and
`20270199_anchor_funding_transfer_confirmation.sql` through the normal backend
release process before relying on the corresponding new evidence. This
frontend change neither runs migrations nor performs the production recoveries
described in the backend guide. Tests use synthetic credits only.

The newer watchdog recovery uses the existing `native_transfer_id` column from
migration `20270208`; it introduces no additional migration or provider setup.
Recovery from saved transfer webhooks, including processed initiated events,
stays within the backend's shared inquiry backoff. It considers bounded native
IDs and requires fresh exact reference, wallet, card, amount/currency and
ownership proof. The dashboard neither guesses candidates by amount/time nor
replays funding. Provider-pending results remain pending after deployment.
