# Anchor card-payment completion and reporting

A verified authorization completes the original Anchor purchase in Fondeka.
This includes a first verified SETTLED resource with a positive authorization
and zero settlement. The dashboard displays the server's local COMPLETED status
as successful; missing settlement does not add a processing or manual-review
warning. Provider status remains separate and can still be AUTHORIZED.

Original CARD_ONLINE_PAYMENT details show the receipt's providerPaymentStatus,
authorizedAmount, settledAmount, paymentAmountBasis and providerReportedFees.
Authorization and settlement are USD major units, parsed without decimal loss.
Provider-reported fees retain their supplied data and are explicitly distinct
from customer fee collection and Fondeka revenue. Unknown amounts remain
unavailable rather than becoming zero. reportingOnly means that no settlement
posting exists yet; it does not make a completed purchase pending.

The main transaction amount always comes from the saved local transaction. The
browser does not replace a legacy principal, calculate a new purchase from a
partial settlement, or reconstruct completion from provider state. With no
positive authorization, the backend supplies the verified settlement fallback.
Partial and repeated settlements update the same activity. Genuine declines,
voids, refunds and reversals retain the server's status and accounting evidence.
The original and all fee rows retain their independent IDs, amounts and statuses.

An AUTHORIZATION fee is collected once from the authorization; SETTLEMENT timing
waits for a positive settlement. Payment completion does not depend on that
choice. Zero-value checks remain visible without a minimum purchase fee.
Historical recovery still needs its separate approval, and existing rule
activation dates and charge fences remain authoritative.

After the backend is deployed, its normal sync repairs known stale processing,
manual-review and zero-value authorization reports on their original transaction.
It also refreshes known payments before 18 December 2026; unseen purchases before
that cutoff stay excluded to avoid duplicate legacy imports. Repairs use fresh
provider GETs when the worker scans the page. No migration or bulk local status
rewrite is needed for this completion change.

Admins can explicitly use payment reconciliation or the bounded sync controls
in Anchor payment activity. These are not read-only previews: checking payment
evidence can assess eligible fees under saved rules. Opening these screens runs
no reconciliation, scan, fee assessment, recovery approval or webhook replay.
Webhook retries use the original stored event ID/payload. Both event spellings
are handled by the backend; the browser does not normalize signed payloads.

Payment monitoring links to transactions filtered by action=CARD_SERVICE_FEE.
Set the relevant dates and keep all statuses. A positive principal-minimum filter
excludes these entries because their principal is zero; their displayed fee is
the gross debit. Only completed, accounted fees contribute to recovered cost or
Fondeka revenue. A successful purchase can have an unpaid, pending or failed fee.

Validation uses synthetic observations and receipts. No production payment,
fee, webhook or configuration is changed by this dashboard work.
