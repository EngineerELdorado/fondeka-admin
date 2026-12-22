# Anchor USD card fee protection

Open **Cards → Card fee protection** (`/dashboard/cards/fee-protection`), or follow the link from **Anchor fee collection** or **Card providers**. ADMIN and SUPER_ADMIN can use this page; restricted report profiles cannot. Deploy backend migration `20270198` and the matching web/worker release before using it. The dashboard does not configure a product or charge an account when opened.

## Review unpaid fees

The overview reads the complete exposure endpoint. It separates customer fees outstanding, unrecovered provider cost, provider cost absorbed through waivers, and collected Fondeka fees. These are USD amounts, not program profit. Counts include outstanding debts and unconfirmed provider freezes. The account filter and paginated debt table do not change the global overview.

Open **Review fee** for the original transaction, immutable assessment snapshot, cost/revenue split, collection attempts and provider freeze state/error. A requested or failed freeze is distinct from a provider-confirmed freeze. HTTP 403 and missing provider evidence require technical review, not an insufficient-funds classification.

- **Request another collection attempt** is available only when all existing attempts are definitively failed/canceled and collection is configured/enabled. It requires an audit reason and confirmation. The worker decides the actual outcome.
- **Waive unpaid fee** records the company decision to absorb the unpaid cost. Submitted, uncertain or completed charges must be reconciled first. Waived provider cost remains visible as a loss.
- **Open existing charge** uses the existing GET-only charge reconciliation flow; there is no replacement debit or submission-fence reset.

An unconfirmed action is not automatically repeated. Refresh the debt/attempt evidence before another action. Payment or waiver alone does not confirm reactivation or clear independent restrictions. Pending protection and all fee, loan and account checks must resolve. Customer recovery verifies reactivation separately; a failed unfreeze does not require repayment again, and a prior user freeze is preserved.

## Repay from an account's own USD wallet

Expand **Repay from this account's USD wallet**, choose the account ID and request its current full balance. The dashboard loads all account debt pages before quoting the complete outstanding amount; it never uses the visible table's subtotal. Failed/incomplete inventory reads prevent approval. The quote expires after two minutes, and the backend rechecks the exact amount under locks.

Obtain the customer's authorization and deliberately confirm the account and full amount. Repayment pays all current debts from that account's own USD wallet. There is no partial payment, currency conversion or additional Anchor debit. Submitted, uncertain or completed provider charges block this action until reconciled.

The exact account, UUID and amount are persisted in admin-scoped browser session storage before POST. After a reload, timeout or lost response, **Recover saved repayment** sends the same intent. A confirmed validation/version rejection allows a new reviewed quote; an unresolved request cannot be replaced. The saved response lists accounting entries and the outstanding amount at completion.

## Enroll a verified product

Use **Product enrollment** to select an exact local BridgeCard/Anchor USD card-product-provider mapping. Explicitly confirm that it belongs to `ANCHOR_USD_5000_2026`. The tier label is not interpreted as a card limit. No product is inferred from its daily limit, and no product is automatically enrolled.

Enter an explicit Fondeka decline fee in USD. The preview adds the profile's USD 0.50 provider cost, so USD 0.50 Fondeka fee gives one combined USD 1.00 fee per confirmed provider-billed insufficient-funds decline. A decline alone never creates debt: tolerated attempts and unattributed costs remain outside customer recovery. No local attempt counter is used. Use only confirmed provider reason codes. Saving a disabled policy prepares configuration without enabling collection. Enabling protection requires the existing global collector and assigned revenue account.

The **Provider fee evidence** and **Historical decline assessment** tabs implement
the confirmed-billing monitoring/import and reviewed historical assessment flow.
See [confirmed provider fees and original withdrawal dispatch](admin-anchor-fee-evidence.md)
for the migration, scan disclosure, frozen preview approval and recovery behavior.

Advanced choices are off by default:

- Applying provider prices explicitly changes only the selected mapping's provider purchase/maintenance/issuance components. Existing Fondeka and retail funding/withdrawal prices remain governed by their own configuration.
- Frozen-card repayment requires deliberate confirmation that Anchor supports funding/charging fee-arrears-frozen cards. Other restrictions still apply.

Saves send the current policy version. A conflict or uncertain response blocks more saves until the stored enrollment is reloaded and reviewed. Existing debt snapshots are not repriced. Commercial program overhead and other profile costs are presented as company/provider reference information, not blanket retail charges.

## Card and transaction context

Card details link to the account's fee register. Outstanding fee fields are shown when supplied, and `CARD_FEE_ARREARS` blocks carry an explanatory notice. The current admin card response does not expose the customer card resource's outstanding amount or an editable version; the dashboard does not invent these fields. Server-side card versioning and arrears guards remain authoritative.

Original transaction details display `cardFeeRecovery` in USD major units, including debts without an accounting child. The merchant transaction's status and original money are unchanged. Wallet repayment timeline events retain `FONDEKA / CARD_FEE_WALLET_REPAID`; they are not labeled as Anchor requests. Child fee accounting remains backend-owned.

English/French copy, API parsing, role checks and financial intent recovery are covered by the dashboard tests. Local validation uses synthetic responses only; it performs no production enrollment, repayment, waiver, freeze or provider charge.
