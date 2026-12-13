# Admin API (specialized controllers)

Base URL: `${app.api.baseUrls.admin-api}` (default `/admin-api`). All endpoints require `Authorization: Bearer <JWT>` with `role=ADMIN` (Cognito claim mapped to `ROLE_ADMIN`). Create/Update endpoints expect request DTOs; IDs/timestamps are ignored on writes.

## Core
- **Accounts**: `GET /accounts` (filters `accountNumber/startDate/endDate`), `GET /accounts/{id}`, AML check at `/accounts/check-aml/{id}`, custom pricing `GET/PATCH/DELETE /accounts/{id}/custom-pricing` body `{ maxLoanAmount }`.
- **Admin users**: CRUD at `/admins`; change password `/admins/change-my-password`; reset `/admins/{id}/reset-password`.
- **KYC**: list `/kycs?status=&startDate=&endDate=`, detail `/kycs/{id}`, update `/kycs/{id}` with `KycUpdateResource`.
- **Transactions**: `GET /transactions` filters `service/balanceEffect/status/startDate/endDate/reference`, post-webhook retry `POST /transactions/{transactionId}/post-webhook/retry` (optional body: `railLabel`, `externalReference`, `force`).
- **Reports**: `GET /report?startDate&endDate` → aggregated counts.

## Loans
- **Applications**: `GET /loans`, `GET /loans/{id}`, approve/reject `/loans/{id}/approve|reject` body `ProcessLoanDto`.
- **Decisions**: CRUD `/admin-loan-decisions` body `{ loanId, adminId, adminDecidedAt, adminDecisionComments }`.
- **Installments**: CRUD `/loan-installments` body `{ dueAt, amount, fineAmount, repaymentStatus, loanId }`.
- **Installment payments**: CRUD `/loan-installment-payments` body `{ amount, loanInstallmentId, transactionId }`.

## Wallet
- **Balances**: CRUD `/account-balances` body `{ accountId, balance }`.
- **Balance activities**: CRUD `/account-balance-activities` body `{ accountBalanceId, transactionId, previousBalance, newBalance, delta, activityType }`.
- **Transfers**: CRUD `/account-transfers` body `{ transactionId, senderAccountId, receiverAccountId }`.
- **Credits**: `POST /accounts/{accountId}/wallet/credit` body `{ amount, action: BONUS|MANUAL_ADJUSTMENT, note? }`.

## Profile
- **Users**: CRUD `/users` body `{ internalReference, oauthId, firstName, middleName, lastName, username, dob }`.
- **Contacts**: CRUD `/contacts` body `{ email, emailVerified?, phoneNumber, phoneNumberVerified?, userId }`.
- **Addresses**: CRUD `/addresses` body `{ municipalityId, postalCode, street, houseNo, userId }`.

## Payments
- **Payment methods**: `/payment-methods` request `{ name:PaymentMethodName, displayName, logoUrl, type:PaymentMethodType, active?, allowingCollection?, allowingPayout?, rank?, countryId?, showCurrencyBadge?, currency? }` response adds `countryName`.
- **Payment method status overrides**: `/payment-method-status-overrides` request `{ paymentMethodId, active, accountId }` or `{ paymentMethodId, active, email }`; exactly one target is allowed. List supports `paymentMethodId`, `accountId`, and `email` filters. Runtime precedence is account override, then email override, then global payment method active state.
- **Payment providers**: `/payment-providers` `{ name:PaymentProviderName, active? }`.
- **Payment method ↔ provider mapping**: `/payment-method-payment-providers` `{ paymentMethodId, paymentProviderId, rank, active?, action?, context?, providerCode? }`. For Maplerad mobile money, `providerCode` is the per-relation institution/bank code and can differ between `COLLECTION` and `PAYOUT`.
- **Payment method ↔ crypto network mapping**: `/payment-method-crypto-networks` `{ paymentMethodId, cryptoNetworkId, rank, active? }`.
- **Fee configs**: `/fee-configs` `{ paymentMethodPaymentProviderId|null, action:Action, providerFeePercentage?, providerFlatFee?, ourFeePercentage?, ourFlatFee? }`.
- **Reloadly operator amounts**: `/reloadly-operator-amounts` `{ paymentMethodPaymentProviderId, minAmount?, maxAmount?, operatorId }`.
- **Fiat FX rates**: `/fiat-exchange-rates` CRUD plus `POST /fiat-exchange-rates/sync/maplerad` to refresh Maplerad default pairs manually.

## Bills
- **Products**: `/bill-products` `{ type:BillProductType, name:BillName, code:BillCode, displayName, logoUrl, icon, active?, rank?, internalFeePercentage?, internalFlatFeeAmount? }`.
- **Providers**: `/bill-providers` `{ name:BillProviderName, displayName, active?, rank? }`.
- **Product ↔ provider mapping**: `/bill-product-bill-providers` `{ billProductId, billProviderId, rank?, active? }`.
- **Product-provider options**: `/bill-product-bill-provider-options` `{ name, externalReference, displayName, price, currency, ourPriceInUsd }`.
- **Product-provider offers**: `/bill-product-bill-provider-offers` `{ billProductBillProviderId, name, externalReference, displayName, price, currency, ourPriceInUsd }`.
- **Offer options join**: `/bill-product-bill-provider-offer-options` `{ billProductBillProviderOfferId, billProductBillProviderOptionId }`.
- **Bill payment intents**: `/bill-payment-intents` `{ billName?, billCode?, shape?, status?, amount?, providerProductId?, unitPrice?, providerOfferId?, providerOptionId?, subscriberId?, accountNumber?, subscriptionNumber?, offerCode?, optionCode?, transactionId? }`.

## Cards (catalog)
- **Card products**: `/card-products` `{ cardBrandName, active?, rank?, logoUrl }`.
- **Card providers**: `/card-providers` `{ name:CardProviderName, active?, rank? }`.
- **Product ↔ provider mapping**: `/card-product-card-providers` `{ cardProductId, cardProviderId, currency, purchaseCost, price, monthlyMaintenanceCost, active?, transactionFeePercentage }`.

## Card operations
- **Card holders**: `/card-holders` `{ internalReference, externalReference?, accountId, verified?, metaData }`.
- **Cards**: `/cards` `{ internalReference, name, externalReference?, status:CardStatus, last4?, cardHolderId, accountId, issued, cardProductCardProviderId }`.
- **Card activities**: `/card-activities` `{ cardId, activityType, transactionId }`.
- **Card purchase intents**: `/card-purchase-intents` `{ cardProductId, transactionId }`.

## Payment requests
- **Requests**: `/payment-requests` `{ accountId, type:PaymentRequestType, title?, description?, image1?, image2?, image3?, image4?, amount?, minAmount?, maxAmount?, goalAmount?, currency, allowPartial?, feeInclusion?, approvalStatus?, lifecycle?, linkCode?, checkoutSecretHash?, activationAt?, expiresAt?, metadata?, items? }` where `items` use `{ name, description?, quantity?, unitPrice, lineTotal?, paymentRequestId? }`.
- **Items**: `/payment-request-items` CRUD on individual items, body same as item above (with `paymentRequestId`).
- **Payments**: `/payment-request-payments` `{ paymentRequestId, paymentMethodId, status:PaymentAttemptStatus, providerTxnId?, amount, currency, payerReference?, payerDisplayName?, payerAnonymous?, failureCode?, failureReason?, idempotencyKey, quoteBreakdown?, transactionId? }`.
- **Request type settings**: `GET /payment-request-type-settings` → `{ type, allowCustomSettlement, allowAutoApproveOnCreate }`, `PUT /payment-request-type-settings/{type}` body `{ allowCustomSettlement, allowAutoApproveOnCreate }` for type in `QUICK_CHARGE | INVOICE | DONATION`.

## Geography
- **Countries**: `/countries` `{ alpha2Code, alpha3Code, name }`.
- **Provinces**: `/provinces` `{ name, countryId, active? }`.
- **Territories**: `/territories` `{ name, provinceId, active? }`.
- **Municipalities**: `/municipalities` `{ name, territoryId, active? }`.

## Crypto
- **Catalog**: `/crypto-networks`, `/crypto-products`, `/crypto-product-crypto-networks` (request `{ cryptoProductId, cryptoNetworkId, rank, active?, displayName }`).
- **Wallets**: `/crypto-wallets` `{ accountId, productNetworkId, balance? }`.
- **Invoices**: `/crypto-invoices` `{ walletId, internalReference?, externalReference?, address?, memoTag?, expectedAmount?, status:InvoiceStatus? }`.

## Savings
- **Saving products**: `/saving-products` `{ title, shortDescription, icon, iconColor, interestPercentage, interestType, active?, rank?, code:SavingProductCode }`.
- **Savings**: `/savings` `{ name, description?, internalReference, startsAt, endsAt?, withdrawnAt?, status:SavingStatus, accountId, savingProductId }`.
- **Saving activities**: `/saving-activities` `{ internalReference, activityType, savingId, transactionId }`.

## Risk
- **Blacklist**: `/blacklist` `{ accountId, reason }`.
- **Previous debts**: `/previous-debts` `{ previousDebt, accountId, adminId }`.

## Beneficiaries
- **Beneficiaries**: `/beneficiaries` `{ externalReference?, name, email?, type:BeneficiaryType, relationship:BeneficiaryRelationship, address?, city?, state?, zip?, country?, accountId, provider? }`.
- **Beneficiary payment methods**: `/beneficiary-payment-methods` `{ title?, externalReference?, paymentMethodType:PaymentMethodType, paymentMethodName:PaymentMethodName, networkName?, recipient, beneficiaryId }`.

## Providers / tokens
- **Provider tokens**: `/provider-tokens` `{ providerName:TokenProviderName, token }`.
- **Maplerad sandbox tools**: `/maplerad/currencies` returns supported currencies. `/maplerad/test-wallet/credit` accepts `{ amount:int, currency:string }` and credits the Maplerad sandbox wallet; backend rejects non-sandbox keys with `403`.
- **Cega web tokens**: `/cega-web-tokens` `{ token }`.
- **Stripe customers**: `/stripe-customers` `{ accountId, stripeId }` response adds `accountInternalReference`.

## Misc catalog
- **Payment providers & methods**: see Payments section.
- **Airtime providers**: `/airtime-providers` `{ name:AirtimeProviderName, displayName, active?, rank?, defaultProvider? }`.
- **Esim providers**: `/esim-providers` `{ name:EsimProviderName, displayName, active?, rank?, defaultProvider? }`.
- **Esims**: `GET /esims`, `GET /esims/{id}` now include `expiresAt` (ISO-8601 timestamp) in `EsimResponse` alongside `createdAt`/`updatedAt`.
- **Reloadly operator amounts**: see Payments section.

## Webhooks
- **Webhook events**: `/webhook-events` `{ hash, provider, eventType?, payload?, lastError?, retries?, processedAt? }`.

## KYC jobs
- **KYC jobs**: `/kyc-jobs` `{ internalReference, externalReference?, country, idType, status?, vendorStatus?, vendorCode?, submittedAt?, kycId }`.

## QA
- **Stub failure modes**: `GET /qa/stub-failure-modes` returns shared trigger tokens (`1111`, `2222`, `3333`, `4444`, `5555`, `6666`, `stub_*`), expected outcome per mode, and per-provider injection fields to indicate where QA should place each trigger.

## Feature flags

The dashboard (`/dashboard/feature-flags`) groups controls into customer app, Business API, payments/wallets, commerce/resellers, security, savings/loans, crypto and operations. Category navigation and search by name/key narrow the view without writing settings. Sections start collapsed; matching search results expand and existing hash links reveal their target. `?q=<flag-key>` opens a filtered view. Generic rows keep the saved toggle, Edit and Overrides actions together; behavior metadata and reset/delete are in a separate disclosure. Existing scopes, permissions, confirmation dialogs and regulator filtering are preserved.

- **Global flags**: `GET /feature-flags`, `GET /feature-flags/{key}`, `PUT /feature-flags/{key}` body `{ enabled }`, `DELETE /feature-flags/{key}`.
- **Per-account overrides**:
  - `GET /feature-flags/{key}/overrides`
  - `PUT /feature-flags/{key}/overrides/{accountId}` body `{ enabled }`
  - `DELETE /feature-flags/{key}/overrides/{accountId}`
- **QA rollout pattern**: keep feature globally disabled (`PUT /feature-flags/{key}` with `{ "enabled": false }`) and allow only QA account(s) with override `enabled=true`. Remove override after testing.

### Bill-product API opt-in

Open **Bills → Products** (`/dashboard/bills/products`). The **API opt-in** column manages each product's global `business_api.bill_products.<lowercase_code>.enabled` flag, independently of the ordinary Active/Available fields. The same control appears in saved product details and editing, with an advanced-settings link filtered to that flag for account overrides. It saves immediately through the existing feature-flag API; no API field is added to the bill-product CRUD payload. Unsaved code/type/gift-card changes must be saved before changing that product's API opt-in.

Only ADMIN/SUPER_ADMIN may toggle it. Electricity, water and television products are supported; gift cards and other categories show **Not supported**. API opt-in does not bypass category rollout, account overrides, activation, country, provider or payment configuration. The page reads all flag metadata once, with no request per table row. Missing or failed reads remain unavailable, with an explicit reload instead of an invented default. Timeout/5xx or malformed save responses get one read-back, never an automatic second PUT. Failed recovery blocks another change until reloaded. These dashboard controls use existing backend support and require no new migration.

### International transactions

Open **Feature flags → Allow international transactions** (`/dashboard/feature-flags#cross-border-transactions`). ADMIN and SUPER_ADMIN can save the general default, country overrides and account overrides by ID or email. Existing override lists include Edit and Restore inheritance actions. Other readers have view-only controls.

The flag key is `transactions.cross_border.enabled`. **Allow** sends `{"enabled":true}`; **Domestic only** sends `{"enabled":false}`. **Inherit** deletes the selected override. Account overrides take precedence over the account's country override, then the global default (true if absent). A country override refers to the account's registered country. CD and CG remain distinct.

| Scope | Read | Write / restore inheritance |
| --- | --- | --- |
| Global | `GET /feature-flags/transactions.cross_border.enabled` | `PUT` on the same path |
| Country | `GET /feature-flags/transactions.cross_border.enabled/country-overrides` | `PUT` / `DELETE` on `…/country-overrides/{countryCode}` |
| Account | `GET /feature-flags/transactions.cross_border.enabled/overrides` | `PUT` / `DELETE` on `…/overrides/{accountId}` |
| Account email | Listed under the resolved account ID | `PUT` / `DELETE` on `…/overrides/by-email?email={encodedEmail}` |

Domestic-only policy keeps same-country transfers and Mobile Money operations available. Both participants must permit a cross-border Fondeka transfer. Bank and crypto rails have separate controls. Other eligibility and Business API country restrictions still apply. The dedicated editor sends only the Boolean; generic queue behavior and client presentation do not apply. Failed reads do not fabricate an enabled default, and uncertain saves read back the current policy without resubmitting the write.

Requires the backend cross-border support and migration `20270161_cross_border_transactions_flag.sql`. No deployment or policy change is performed by adding these dashboard controls.

**International permissions by action**, directly below the general policy (`#international-action-settings`), discovers all supported actions with `GET /feature-flags/cross-border-actions`. Saved explicit global allowances are shown above the picker and checked on page load or a successful **Refresh actions**. Inherited allowances are identified separately and are not copied into explicit settings. The searchable checklist edits these saved allowances: check to add an Allow, or uncheck to remove an existing Allow and restore the general policy. **Save allowed actions** saves additions and removals, including removal of the final allowance. Removing an allowance can leave the action permitted if the general policy allows it. Untouched explicit Domestic only settings, the general policy and country/account overrides are preserved.

The collapsed **Bulk permission changes** section retains target-based editing: select several actions, choose Allow, Domestic only or Inherit, and explicitly apply it to that selection. Clearing this bulk selection only excludes actions from the batch; it does not change saved permissions. Both editors write only changed global action values. Inherit uses DELETE without removing account/country overrides. Saves run sequentially through the existing endpoints, then use one discovery read to verify the result. A failure stops the remaining writes and shows per-action outcomes; it never automatically retries. Failed verification requires an explicit refresh. Reapplying skips choices already confirmed at the requested value.

**Individual action settings and overrides** is collapsed by default. Choose one action there to inspect its global setting and explicit country/account override lists. Only that action's override lists are fetched; multi-selection does not load every action's override lists. The editor uses the server's canonical `featureFlagKey`; **Online checkout** is `COMMERCE_CHECKOUT_PAYMENT`, with no separate alias switch. Multi-selection uses the existing backend API and needs no backend change.

Each action offers **Inherit**, **Allow international transactions**, and **Domestic only**. A nullable discovery `enabled` means inheritance; it is distinct from explicit false, even when both currently resolve to domestic-only. The displayed effective permission describes the global policy, not a customer's authorization. PUT sends only `{enabled}`; Inherit uses DELETE at the edited scope. Deleting a global action setting preserves its separate account/country overrides. Opening the page, choosing an action, or saving another scope never saves a computed value. Generic queue and presentation editors are hidden for these keys.

Precedence is **account action → account general → country action → country general → global action → global general → true**. An account's general false remains stronger than a global action allowance. Creating a request moves no money; `PAY_REQUEST` controls its collection. Same-country operations and all existing eligibility requirements remain separate. The backend action-policy support must be deployed first; an unavailable discovery endpoint shows an error and retry, with no simulated settings. No additional migration or environment variable is needed.

**Allowed international destinations / Destinations internationales autorisées** is a collapsed section inside International transactions and on account details. Opening it makes one no-store discovery read: `/feature-flags/cross-border-destinations` globally, or `/feature-flags/cross-border-destinations/accounts/{accountId}` for all account destinations and their inherited sources. Choosing another destination makes no new request. Server names and ISO codes distinguish CD and CG. Neither opening nor selecting creates an override.

Each destination offers Inherit, Allow and **Do not allow this exception**. The account editor shows the explicit choice separately from `effectiveEnabled` and its ACCOUNT/COUNTRY/GLOBAL/DEFAULT source. An unset global choice inherits false. A destination false removes this exception; it does not ban a destination when a general/action permission already allows international payments. Both transfer participants must permit the same actual destination. Payouts use the payment method's country; collections use the receiving Fondeka account's country. The country catalogue is not proof of provider or regulatory availability.

Saves use the canonical `transactions.cross_border.destination.<iso>.enabled` key and existing Boolean-only PUT/DELETE routes. Global controls also offer lazy account-country overrides for the selected destination: country CD on destination RW governs accounts registered in CD paying to RW. Account changes are managed on account details. No general/action setting, other destination or other scope is written implicitly. Every accepted or uncertain save reads the appropriate bulk resource once; failed verification blocks writes until refreshed. No automatic mutation retry, purchase, refund or reconciliation action is added. Both ADMIN and SUPER_ADMIN may write. Missing/404 endpoints show an unavailable state; deploy destination support first. No new migration or environment variable is required.

## Reseller analytics

Open **Reseller program → Analytics** (`/dashboard/resellers`). This is the default reseller view for ADMIN and SUPER_ADMIN. Existing account links (`?accountId=…`) still open enrollment management. Management writes retain their existing SUPER_ADMIN authorization.

The Analytics view includes a searchable directory, ranking presets, complete filtered summary cards, global activities and paginated breakdowns. Reseller commission is shown in summary/profile cards and the directory, breakdown and invitee tables using `metrics.usd.resellerCost`; **Highest commission** ranks that captured cost. Activity rows/details use `resellerCostUsd` from the backend. Missing USD values remain unavailable. These amounts are the recorded commission for the selected transactions, separate from currently available/redeemable points. **View reseller** opens activities, product/monthly breakdowns, invitees, current points/effective eligibility and account-specific rules/behavior. **Enrollment & account settings** returns to the existing management workspace.

All analytics requests are read-only under `/resellers/analytics`:

| GET route | Dashboard use |
| --- | --- |
| `/options` | Available grouping, ordering and enrollment choices; reporting defaults |
| `/` and `/summary` | Paginated directory and independent totals for the same applied filters |
| `/activities` and `/breakdown?groupBy=…` | Global purchase investigation and grouped metrics |
| `/{accountId}` | Current reseller profile/settings and period activity metrics |
| `/{accountId}/activities`, `/breakdown`, `/invitees` | Independently paginated reseller detail tabs |

Responses retain the `{period, snapshotAt, data}` envelope. Paginated results use `data.content` for rows and `data.page` for `number`, `size`, `totalElements` and `totalPages` (Spring Data VIA_DTO). The dashboard also accepts older responses with those pagination fields directly under `data`.

The default period is the latest 30 calendar days, in UTC. Dates are inclusive; the backend uses midnight through the start of the day after the end date in the selected timezone. All-history mode omits date parameters. Advanced profile timestamp controls use UTC and include the selected final second through an exclusive upper bound. Draft filters do not change the report until applied. Profile filters and metric thresholds are removed from single-reseller requests; date and transaction filters remain.

Summary cards use `/summary`, never sums of the displayed page. Separate requests have separate snapshot timestamps. Unknown USD totals remain unavailable, with the known convertible volume shown separately. Pending reward synchronization is disclosed beside financial results. Current points retain their returned decimal precision and stay separated by currency. Analytics uses captured attribution and never reconciles rewards, redeems points or edits enrollment. Personal and financial results are not stored in browser recovery or shared caches; requests use the existing authenticated no-store transport and cancel on view/filter changes.

Deploy backend analytics support and migration `20270162_reseller_analytics_indexes.sql` before using this view. Missing endpoints show an unavailable/retry state. This dashboard implementation performs no production deployment or financial operation.

## Individual expenses and liquidity

ADMIN and SUPER_ADMIN can open **Expenses & budgets** (`/dashboard/expenses`) and **Liquidity** (`/dashboard/liquidity`). The existing monthly-budget and category editors remain available. **Add expense** records a separate individual payment with a required label/amount, a currency (USD initially), the admin device's current date and optional category, payee, reference and notes. The default **Monthly expenses & budget** view lists recorded payments and posted totals for the selected month/currency, including months without a budget. A confirmed save closes the form, refreshes the entries/totals and selects the saved expense’s month/currency. **All expenses** retains the cross-month directory and filters. Details retain recorder/time and void evidence. Correct an incorrect payment by explicitly voiding it with a reason and creating its replacement; there is no expense edit/delete action. The budget editor separately labels its manual actuals and variance. Individual payments add to these manual actuals in reports, so do not enter the same payment in both places. Adding an expense never creates or updates a monthly budget.

Expense forms show Saving while a request is in flight. A definite 400/422 validation rejection retains an editable draft; a correction receives a new intent key. Timeouts, 5xx and unconfirmed results retain the saved request/key for recovery and never create a replacement intent automatically.

The expense client uses `GET/POST /expenses`, `GET /expenses/{id}`, `GET /expenses/totals` and `POST /expenses/{id}/void`. Totals omit `includeVoided`; changing table pages does not repeat the totals request. A failed totals read leaves valid table data visible. Categories come from every page of the existing `/expense-items` catalogue and remain optional. Expense and profitability PDF generation continues through the existing asynchronous export components; the backend includes individual payments automatically.

Liquidity reads `/liquidity` for one complete snapshot, with separate currency totals for available funds, settlements, receivables, assets, liabilities and net position. Search/table filters affect the paginated `/liquidity/sources` list, not the overview totals. Missing balances stay unknown; zero is retained. The live `ARCHIVED_LOANS` row is read only and already counted in receivables. Manual sources use `POST /liquidity/sources`, `GET/PUT /liquidity/sources/{id}` and paginated `GET /liquidity/sources/{id}/history`. Editing reads the latest source first, preserves immutable reference/currency, uses the global `version` as `expectedVersion`, and requires a reason. Archiving is a full versioned update with `active:false`, preserving history. Category creation/editing/archiving uses `/liquidity/categories` and its independent version.

The overview shows all six totals in one row on wide screens, with responsive wrapping on smaller screens. Net position remains **Total assets − Liabilities**. Colors, icons and short labels describe their roles; unknown and negative positions have distinct styles. This is presentation of the returned snapshot, with no new valuation, rounding or currency summation.

**Customer funds / Fonds des clients** supplies the liabilities total. The backend reuses the dashboard's current customer-funds calculation, including accrued savings interest. USD uses the consolidated USD total; other currency rows use the matching native liability. The response includes a read-only `customerFunds` resource (`key: CUSTOMER_FUNDS`, `currency: USD`, decimal-string `amount`, `byCurrency`, `editable:false`, `calculatedAt`). Historical manual liability sources remain visible as reference records and no longer contribute to liabilities or net position. The dashboard requires this response basis and shows an unavailable state if an older backend omits it; deploy the backend calculation and dashboard together. No customer balances are changed.

**Starter registry** loads `/liquidity/template` only when opened. Importing via `/liquidity/imports` requires explicit currency, date and balance confirmation; none is silently inferred from a CDF label or a historical seed. Existing starter references, including inactive sources, block a new import. The three Avada settlement entries retain their distinct references. Opening a page or viewing a template never imports amounts or creates a payment.

All finance writes persist an account-scoped, session-only canonical request and idempotency key before submission. An uncertain result freezes further changes in that register and offers replay of the exact request/key, including after reload. Definite rejections can be dismissed explicitly and reloaded before a deliberate new edit. Late reads and writes are aborted/ignored when their screen or admin changes. Logout/account switching clears recovery state. Requests use authenticated no-store transport, and no signed report URL, OTP, provider key or JWT is added to recovery data.

Deploy backend finance-register support and migration `20270165_admin_finance_registers.sql` before using these controls. This dashboard change does not install opening balances, seed a registry, move money or deploy backend code.

## Umeme electricity infrastructure

Open **Bills → Umeme infrastructure** (`/dashboard/bills/umeme-infrastructure`). SOCODEE and VIRUNGA retain global, product and account rollout controls, with account → product → global precedence. Only SUPER_ADMIN may save; other admins can inspect. Saves replace both override maps using the returned version. Failed or uncertain saves require a policy refresh before another write. Existing payments keep their pinned infrastructure.

The page reads `supportedProducts` from `/umeme-infrastructure`. When advertised by the deployed backend, **SNEL Kinshasa**, **SNEL Goma** and **SNEL Bukavu** appear separately as **V1 only**, without legacy/inheritance selectors. Explicit V1 city overrides are preserved during unrelated saves. Original `SNEL` and TV flows remain unchanged. The bill-product editor includes the three city codes while keeping their shared `name: SNEL`. Availability is controlled in the catalogue; the page does not activate a city or infer production approval from `v1Ready`. Each city's Business API feature flag remains a separate opt-in in feature-flag administration.

**Provider diagnostics** is collapsed by default and issues no request until an admin selects Services, Configuration or Provider wallet. It calls the corresponding `/umeme-infrastructure/provider/{services|configuration|portefeuille}` GET, one resource at a time, and displays the actual returned JSON. HTTP 429 honors `Retry-After` across these controls without automatic retries. Exiting cancels an outstanding request. Diagnostic errors do not lock routing forms or sign out an authenticated admin for a role denial.

SNEL city guidance explains delayed tokens (usually 30 minutes, sometimes 4 hours or the next morning), catalogue availability and the inquiry-only status refetch gate of 15 minutes per sale. It offers no purchase resubmission. Deploy backend SNEL support and migrations `20270167`–`20270168` before using these city products. These dashboard changes perform no provider sales, activation or production deployment.

## Notes
- Dates use epoch milliseconds; decimals are numbers (BigDecimal).
- Role enforcement: only `role=ADMIN` tokens can access these routes.

## Shared export progress

Revenue, expenses, assets and company-health reports, contact exports, active-card CSVs, referral ledgers, payout/refund audits and provider-investigation files share a persistent progress panel. Durable jobs display their actual queued/generating status, elapsed time and a countdown to the next existing progress check. The heading stays visible between reads. Paused checks retain the last known state and explain the manual check action. These timers do not estimate a completion percentage or change the backend polling schedule, retry limits, idempotency or session recovery.

Request-based CSV/JSON/PDF downloads show preparation activity only while the request runs; document previews describe preview preparation. Completed downloads retain their existing controls. The panel respects reduced motion and stops its timer when hidden or unmounted. It stores no signed URLs and makes no extra status requests.

### Unified expense CRUD

Use one expense table from `GET /admin-api/expenses/monthly?month=YYYY-MM&currency=USD`. All expenses share planned/actual/difference columns; a payment expense has planned zero and optional category. Use POST `/expenses`, PUT `/expenses/{id}` (with `expectedVersion`) and DELETE `/expenses/{id}?expectedVersion=N` with saved idempotency keys. Do not render separate individual/monthly expense views or add the payment actuals into a monthly budget row. See [the expense guide](admin-expense-budgets.md).


## Review dashboard filters

Review mode reuses the dashboard filter form, collapsed by default. Service/action and catalogue choices are scoped to this presentation: crypto, savings/lending, wallet, Business API, Business Tools, payment requests, Commerce and Rwanda-related choices are omitted. Hidden selections from another presentation cannot remain active. Date/time presets, account identity, country, status and permitted payment/bill filters retain the normal Apply and Reset behavior.

Review requests send `reviewMode=true` to `/dashboard` and require `reviewScope.version: 1`, Rwanda exclusion and the supported service scope before showing `reviewMetrics` or aggregate tables. The backend applies these exclusions before aggregating. Deploy the updated backend first; an older unscoped response is shown as unavailable. No new mutation or export action is added, and the ordinary dashboard keeps its original filters.


Review liquidity uses the read-only `/liquidity/review` response. Its scope marker is required before any values appear. The server excludes customer funds, liability reference records, archived loans and identified crypto/savings/lending/Rwanda sources before computing totals. The page labels totals as covering the included sources only; list filters and pagination do not alter them. Full registry editing, historical evidence and normal totals remain available in the ordinary presentation.
