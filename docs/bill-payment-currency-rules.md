# Payment currency restrictions

Under **Resellers → Program settings → Payment currencies**, Admins can inspect rules and Super Admins can create or edit them. This uses the dedicated `/bill-payment-currency-rules` admin API, not the reseller commission or reward-policy APIs.

Backend migration `20270186_bill_payment_currency_rules.sql` seeds an enabled `CANAL_PLUS_RWANDA` / `RWF` / `RESELLERS` restriction. Normal customers remain allowed by default. To block them, add a separate rule targeting **Normal customers (not resellers)**, or **Everyone** to block both groups. Every enabled matching rule denies the selected currency. A disabled rule cannot cancel a different enabled matching rule.

Rules check the funding currency of internal wallets and stored external payment methods, across providers and customer/Business API payment paths. `FRW` normalizes to `RWF`. An RWF provider price does not prohibit paying from another funding currency. Suspended reseller enrollments remain in the reseller audience; removed and never-activated enrollments follow normal-customer rules.

The editor loads a paginated list and server-provided product/currency options. Failed or unsupported reads do not expose editable defaults. A new rule defaults to the reseller audience. Existing rule scopes are fixed; only enabled state and admin notes can change. Edits use saved versions, confirmed responses, audited actors and duplicate-submit suppression. Conflicts or uncertain results retain the draft and require a fresh read before another submission.

Reseller rejections explicitly mention resellers in the customer's locale. French: “Les paiements en RWF ne sont pas disponibles pour ce produit aux revendeurs.” Normal-customer rejections omit that qualifier. The full message also asks the customer to select another funding currency. Admin notes remain internal. Accepted payments keep processing, and no customer email is sent when saving a rule.
