# Admin Transactions API (Read-Only)

This guide explains how the Admin Dashboard can query transactions with rich filters.

## Endpoint
- Base path: `${app.api.baseUrls.admin-api}/transactions`
- Method: `GET`
- Pagination: required `page` (0-based) and `size` (default 20 recommended).

### Query Parameters (all optional unless noted)
- `page`, `size`: pagination
- `reference`: transaction internal reference
- `externalReference`: provider/external reference
- `operatorReference`: operator-specific reference
- `idempotencyKey`
- `action`: enum `Action`
- `service`: enum `Service`
- `balanceEffect`: enum `BalanceEffect`
- `status`: enum `TransactionStatus`
- `paymentMethodId`: ID of payment method (via PMP)
- `paymentProviderId`: ID of payment provider (via PMP)
- `paymentMethodPaymentProviderId`: PMP ID
- `accountReference`: account internal reference
- `userReference`: user internal reference/oauth_id
- `userNameContains`: substring match on username (case-insensitive)
- `minAmount`, `maxAmount`: numeric filters
- `refunded`: boolean (true => refundedAt not null; false => refundedAt null)
- `startDate`, `endDate`: epoch millis for createdAt range (default: from 0 to now)

### Response
`Page<AdminTransactionResource>`
```json
{
  "content": [
    {
      "customer": "Jane Doe",
      "username": "jane.doe",
      "accountReference": "ACC-123",
      "transactionId": 123,
      "createdAt": "2024-05-01T10:00:00Z",
      "reference": "TX123",
      "externalReference": "EXT-ABC",
      "operatorReference": "OP-999",
      "idempotencyKey": "IDEMP-1",
      "recipient": "Recipient info",
      "amount": 42.00,
      "debitOrCredit": "CREDIT",
      "status": "COMPLETED",
      "service": "WALLET",
      "action": "FUND_WALLET",
      "refunded": false,
      "paymentMethodId": 10,
      "paymentProviderId": 20
    }
  ],
  "pageable": { ... },
  "totalElements": 1,
  "totalPages": 1
}
```

## Notes
- The transaction-list endpoint is read-only. **Retry payout** opens the separately authorized payout-failover manual approval flow for supported wallet/Business API payouts; it does not execute a generic status change or provider resend. See [manual payout approvals](provider-failover-guide.md#11-approve-one-manual-payout-retry).
- Filters can be combined freely to trace transactions from any available identifier (references, PMP, user/account, amounts, refund state).
- `startDate`/`endDate` default to the widest range if not provided.


## HTTP endpoints in the investigation timeline

Each provider request, response or error now has an HTTP details row above the collapsed payload. It shows the recorded method, full URL (or path when only a path was recorded), available HTTP status and a **Copy endpoint** button. Copying copies plain text; it never sends or retries a provider request.

This applies to every provider and transaction type. The preferred source is `httpExchange.method`, `httpExchange.url`/`path` and `httpExchange.httpStatus` from the backend. Older saved method/path payload metadata and operations such as `GET /api/v1/orders/123` also work. The original payload remains separately available. Endpoint information follows the same regulator visibility restrictions as raw provider evidence.

Older events without a recorded destination show **HTTP endpoint · Not recorded for this event**. The UI does not guess from today's provider settings, another event, a callback URL or a payment/receipt link. Explicit pre-provider guards are labelled as local events. Incoming callbacks and internal transaction events do not acquire a fake outbound endpoint. Credentials in URI user information, sensitive query parameters and fragments are removed from displayed/copied endpoints.


## Review-mode transaction list

Review mode requests `GET /admin-api/transactions?reviewMode=true&page=0&size=20` and displays **Review view · filtered transaction history**. The backend applies the same service/action/country policy as the review dashboard before both the page query and count query. Savings, loans, wallet funding/withdrawals/transfers, crypto, Business API, Business Tools, commerce and payment requests are excluded. Fondeka-balance and credit funding are excluded, including named legacy balance methods and explicit fiat/crypto wallet debits. Native bill transactions linked to a Business API request are also excluded. Existing Rwanda exclusions remain in effect.

The review response has `{content, page: {number, size, totalElements, totalPages}, reviewScope}`. Scope version 1 includes `excludedCountryCodes: ["RW"]`, the included service codes and `excludedPaymentMethodTypes: ["BALANCE", "CREDIT", "CRYPTO"]`. The dashboard requires this confirmation; an old backend or inconsistent result shows an unavailable state rather than a partially hidden page with global counts. Paging and normal filters remain server-side. Filters show only included service/action/catalogue choices, and stale responses from another mode or query are ignored.

Deploy the matching backend before using the updated review list. Normal mode retains full transaction history and its existing request contract. This is a labelled reporting subset, not a financial-record modification, permission boundary or claim of regulatory completeness. Transactions, amounts, statuses, wallet balances and existing reconciliation actions are unchanged.
