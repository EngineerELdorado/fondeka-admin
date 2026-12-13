# Service audiences and operation modes

Open **Feature flags → Service audiences · withdrawals and repayments only**, or `/dashboard/service-visibility-policies`.

The editor loads the six backend policies through `GET /admin-api/service-visibility-policies`. ADMIN and SUPER_ADMIN can save one selected service; ASSISTANT can inspect. Restricted report profiles cannot open the editor. Review mode hides Savings, Loans and Crypto using the existing presentation rules.

Choose the audience, the presentation for unmatched customers, and the operation mode. Withdrawals and repayments only is available for Savings, Loans and Crypto. The page explains the selected service's existing-position rules and the actions retained or blocked by that mode. It does not derive membership from customer balances or history in the browser.

For the savings scenario, keep the separate `savings.enabled` flag on and explicitly save:

- Audience: **Existing positions or processing transactions**.
- For everyone else: **Hide the service**.
- Operations: **Withdrawals and repayments only**.

Opening the page makes no changes. Each save sends only that service's audience, mode, unmatched presentation and latest version. Other policies and feature flags are untouched. Conflicts and unconfirmed saves retain the draft and block resubmission until **Reload settings** establishes the saved state. Reload replaces the draft; the editor does not automatically retry writes.

Deploy the backend and migration `20270181_service_visibility_policies.sql` before using the page. Unavailable or unsupported responses show an error/reload state instead of editable default values. These UI controls do not replace backend admission checks or change accepted operations, callbacks, refunds or reconciliation.
