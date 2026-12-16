# Service audiences and operation modes

Open **Feature flags → Service audiences · withdrawals and repayments only**, or `/dashboard/service-visibility-policies`.

The editor loads the six backend policies through `GET /admin-api/service-visibility-policies`. ADMIN and SUPER_ADMIN can save one selected service; ASSISTANT can inspect. Restricted report profiles cannot open the editor. Review mode hides Savings, Loans and Crypto using the existing presentation rules.

Choose the audience, the presentation for unmatched customers, and the operation mode. Withdrawals and repayments only is available for Savings, Loans and Crypto. The page explains the selected service's existing-position rules and the actions retained or blocked by that mode. It does not derive membership from customer balances or history in the browser.

Each service also has independent **English name** and **French name** fields, available after deploying backend migration `20270185_service_display_names.sql`. Use these for customer-facing labels such as “Stablecoins”; the internal service key remains `CRYPTO`. Names are global, support up to 120 characters, and do not change products, permissions or operation modes. Blank restores the app's normal localized label for that language. The customer account response returns the chosen language as `serviceAccess.<SERVICE>.displayName`; customers see changes on their next account refresh. Existing clients retain their local labels until updated.

The editor only sends `displayNameEn`/`displayNameFr` when the saved backend resource advertises both fields. Older backends keep their supported access editor. Older admin payloads that omit names preserve the saved copy. Name changes use the same optimistic version, role checks and conflict recovery as access changes.

The Account overrides section looks up an account by ID or email and shows its identity before editing. Visibility can follow the global audience, include the account, or exclude it with a chosen presentation. Operation mode can independently follow the global policy, permit normal operations, or allow withdrawals/repayments only. Feature flags and account restrictions continue to apply. An explicit exclusion also hides existing holdings under the selected presentation. The list is paginated; Assistants can inspect, while Admin and Super Admin can write. The matching backend migration `20270184_service_visibility_account_overrides.sql` is required.

Overrides use `GET /service-visibility-policies/{service}/overrides`, lookup by account ID or `/by-email?email=...`, versioned PUT by account ID, and DELETE with the current `version` query parameter. Removal restores the global policy and returns a versioned inheritance record. Conflicts or uncertain responses retain the draft and require reloading the account; requests are not automatically replayed. The editor blocks account/service switches with an unsaved draft and ignores responses from a previous service or signed-in identity. No email is sent by these controls.

For the savings scenario, keep the separate `savings.enabled` flag on and explicitly save:

- Audience: **Existing positions or processing transactions**.
- For everyone else: **Hide the service**.
- Operations: **Withdrawals and repayments only**.

Opening the page makes no changes. Each save sends only that service's names (when supported), audience, mode, unmatched presentation and latest version. Other policies and feature flags are untouched. Conflicts and unconfirmed saves retain the draft and block resubmission until **Reload settings** establishes the saved state. Reload replaces the draft; the editor does not automatically retry writes.

Deploy the backend and migration `20270181_service_visibility_policies.sql` before using the page. Unavailable or unsupported responses show an error/reload state instead of editable default values. These UI controls do not replace backend admission checks or change accepted operations, callbacks, refunds or reconciliation.
