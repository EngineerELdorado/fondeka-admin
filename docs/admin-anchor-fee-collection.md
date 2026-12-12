# Anchor fee collection

Open **Cards & Products → Card Providers → Anchor fee collection**, or `/dashboard/cards/anchor-fees`. Full ADMIN and SUPER_ADMIN profiles can use this page. Restricted partner profiles retain their report-only access.

The page uses `/admin-api/anchor/charges` for collection settings, fee rules and charges. The overall switch is an explicit edit. Entering an account or saving a rule does not activate collection, and an entered account is not presented as provider-verified.

Settings saves use the returned version. A conflict reloads the current settings for review. Lost settings/rule save responses trigger a configuration read before another write; unsuccessful recovery blocks the unresolved form. Rule code, trigger and product scope are immutable. Amounts and percentage conversions use exact decimal strings; a displayed 1% is sent as `0.01000000`. Product-specific rules replace same-code global rules, including disabled exclusions.

Charges use a plain-array offset list with no inferred global totals. Their saved description and revenue destination are preserved in details. Purchase/decline fees link to their originating transaction; monthly fees link to their accounting entry. Card service fee entries display the internal fee/gross amount rather than their zero principal. Existing card detail permissions still apply to card links.

For SUBMITTING, PENDING and REVIEW_REQUIRED, **Check existing charge** asks for the existing Anchor charge ID. HTTP 202 queues a GET-only inquiry and refreshes the list. The browser never creates a provider charge, retries an uncertain submission or drives the worker with repeated reconciliation requests. Original transaction statuses and financial totals are unchanged. Supplied fee timeline links, capture-source labels and webhook IDs are displayed without joining another transaction's timeline.

Deploy the backend and migrations `20270177_anchor_fee_charges.sql` and `20270178_anchor_charge_origins.sql` before using the page. A backend without those tables cannot serve these reads; the dashboard shows errors and retry controls. Provider charge acceptance and sandbox settlement still require separate validation before production activation.

Verification uses `scripts/anchor-fee-collection.test.cjs` for exact pricing, role/scope guards, optimistic settings, lost-response recovery, pagination, links, fee timeline evidence and GET-only reconciliation. Browser checks use isolated sample data for populated forms and charge states; no Anchor charge or live setting is changed.
