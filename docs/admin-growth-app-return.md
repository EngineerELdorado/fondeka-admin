# App return — admin dashboard implementation guide

**Location**  Growth Analysis → App return · Analyse de la croissance → Retour dans l’appli

**Route**  `/dashboard/growth`

**Primary outcome**  A customer without a current or recovered push token registers a new token. Track mobile activity separately, since opening Fondeka may leave notifications disabled.

Use the existing Growth campaign workflow. The admin selects a priority group, previews eligible people, prepares a bilingual invitation and saves a draft. A Super Admin reviews the draft before sending. The backend owns audience selection, deduplication, scheduling and delivery.

> **Rollout context · 29 December 2026**
>
> The production check found 18,506 users without a current or recovered token. Of those, 2,002 had a qualifying success. None had a recorded Tips permission for email, WhatsApp or SMS. Growth delivery was configured for email in DR Congo only. Treat these as historical observations. Always read live counts and settings from the API.

## 1. Add the tab and load its settings

Use `api.growth` in [lib/api.js](../lib/api.js). All API paths below are relative to `/admin-api/growth`. Keep the existing authenticated Growth access checks. The current dashboard restricts Growth to unrestricted Super Admins. The API also supports ordinary admin previews and drafts. Launch, pause, resume, cancellation and WhatsApp template submission require a Super Admin.

| Request | Dashboard behavior |
|---|---|
| `GET /catalog` | Show the tab only when `appReturnPriorities` is a nonempty array. Preserve its order. Use `markets`, `actions`, `enabled`, `routes.HOME` and `whatsappTemplates` to populate the controls. |
| `GET /readiness` | Show delivery readiness separately from audience eligibility. Check market, enabled channels, worker heartbeat, pauses, daily limit, approved Home link and unsubscribe configuration before launch. |
| `POST /app-return/preview` | Fetch aggregate counts. No contacts or tokens are needed in the browser. |

Start with all markets for inspection. Require an explicit market before saving. Default to the dashboard language, wallet copy, the first two priorities and the enabled channels among email, WhatsApp and SMS. If none are enabled, allow preparation and clearly show that delivery is off.

## 2. Build the audience panel

Place countries, optional **Last successful product**, message language and channels above the priority table. Use `filter.lastSuccess` with an action code from the catalog. Clearing it restores people without a successful transaction. The message theme is independent of this filter.

Show three totals above the table — **Missing push**, **Selected accounts** and **Eligible people**. Display the preview timestamp and a Refresh button. Underneath, render a selectable row per priority with account count, verified emails, verified phones and eligible people.

| Priority | API value | English label | French label |
|---|---|---|---|
| 1 | `REPEAT_DAYS` | Success on multiple days | Réussite sur plusieurs jours |
| 2 | `ONE_DAY_SUCCESS` | Success on one day | Réussite sur un seul jour |
| 3 | `TRIED_ONLY` | Attempted without success | Tentative sans réussite |
| 4 | `RECENT_UNUSED` | No attempt · joined in the last 30 days | Aucun essai · inscription ces 30 derniers jours |
| 5 | `OLDER_UNUSED` | No attempt · earlier signup | Aucun essai · inscription plus ancienne |

A person qualifies for this audience only while none of their accounts has a `BOUND` or `HISTORICAL` push registration. Success means a completed, unrefunded customer transaction on a Growth product. Multiple successes on the same UTC date fall in priority 2. Within each group, the backend favors more successful days, more recent activity, then more successes. It ranks before applying the cap.

### Preview request

Send all five priorities for the comparison table. For draft review, send only the saved priorities and the channels in `messages`. Use `filter: {}` for an all-market preview. The following example previews the two highest priorities in DR Congo.

```json
{
  "audience": {
    "filter": { "countries": ["CD"] },
    "topic": "TIPS",
    "locale": "fr",
    "appReturn": ["REPEAT_DAYS", "ONE_DAY_SUCCESS"]
  },
  "channels": ["EMAIL", "WHATSAPP", "SMS"]
}
```

### Example response with synthetic counts

```json
{
  "asOf": "2026-12-29T20:00:00Z",
  "tiers": [
    {
      "priority": "REPEAT_DAYS",
      "accounts": 120,
      "verifiedEmails": 110,
      "verifiedPhones": 90,
      "eligible": 19,
      "routes": { "EMAIL": 12, "WHATSAPP": 5, "SMS": 2 }
    },
    {
      "priority": "ONE_DAY_SUCCESS",
      "accounts": 80,
      "verifiedEmails": 70,
      "verifiedPhones": 30,
      "eligible": 0,
      "routes": {}
    }
  ]
}
```

In this example, both rows selected give **200 accounts and 19 eligible people**. Missing route keys count as zero. Verified emails and phones can overlap. They do not establish permission. Sum `accounts` across all returned rows for the visible population, then sum `accounts`, `eligible` and each route across the selected rows. Preview counts precede the cap and control assignment.

Use the dedicated preview for channel totals. The server selects **one eligible channel per person** in the order email → WhatsApp → SMS, using only selected channels. A failed delivery does not cause a second send on another channel.

- Refresh on country, product, language or channel changes. Cancel stale requests. Preserve edits during refresh.
- Distinguish loading, failed preview and a successful zero count. Offer Retry on error. Never reuse a previous audience after a failed refresh.
- At zero reach, allow saving a draft and offer generic text with the approved Home link for a public post or story. Keep customer lists and tracking identifiers out of that text.
- Suggested empty state in English — “No eligible invitations yet. Save a draft for later or use the public invitation below.”
- Suggested empty state in French — « Aucune invitation éligible pour le moment. Enregistrez un brouillon ou utilisez l’invitation publique ci-dessous. »

## 3. Compose and save a draft

Provide editable English and French presets for **Wallet**, **Virtual cards**, **Bill payments** and **Everyday services**. Preserve edits independently by language, theme and channel. Each saved campaign uses one language. Keep the copy useful and generic. Never mention a missing token, past payment, specific balance or account history.

**Example in English**

Open Fondeka and go to Wallet to see the ways to add or withdraw money. Check the available methods before you choose.

**Exemple en français**

Ouvrez Fondeka et consultez votre portefeuille pour découvrir les moyens de dépôt et de retrait disponibles avant de choisir.

| Field | Default and validation |
|---|---|
| `name` | Required, 1–120 characters |
| `audience` | Nonempty priorities, at least one country, `TIPS`, one of `fr` or `en` |
| `messages` | One entry per selected channel. Require a single-line subject of 1–150 characters, including an internal subject for phone channels. Body limits are 3,000 for email, 900 for WhatsApp and 320 for SMS. |
| `route` | Fix to `HOME`. The service adds the approved link and unsubscribe instructions. Keep URLs and template variables out of the copy. |
| `mode` and `goal` | Use `INTERNAL` and JSON `null`. Omit push, announcements, CSV controls and the transaction goal picker. |
| `maxPeople` | 100 by default, range 1–50,000, including controls |
| `controlPercent` | 10 by default, range 0–50. Controls receive no invitation. |
| `windowDays` | 14 by default, range 1–30, measured from assignment |
| `recurring` | Off by default. When on, enroll newly eligible people until the cap or expiry. Each person enters once. |
| `endAt` | Default to the end of the UTC day 30 days ahead. Require a future instant within 90 days. |

Call `POST /campaigns` with an `Idempotency-Key`. Regenerate the example expiry relative to the current date. Include only selected channels in `messages`. The preview’s top-level `channels` array does not belong in this request.

```json
{
  "name": "Retour sur Fondeka · Portefeuille · CD",
  "audience": {
    "filter": { "countries": ["CD"] },
    "topic": "TIPS",
    "locale": "fr",
    "appReturn": ["REPEAT_DAYS", "ONE_DAY_SUCCESS"]
  },
  "messages": {
    "EMAIL": {
      "subject": "Découvrez les options de votre portefeuille",
      "body": "Ouvrez Fondeka et consultez votre portefeuille pour découvrir les moyens de dépôt et de retrait disponibles avant de choisir.",
      "route": "HOME"
    },
    "WHATSAPP": {
      "subject": "Retour sur Fondeka",
      "body": "Ouvrez Fondeka et consultez votre portefeuille pour découvrir les moyens de dépôt et de retrait disponibles avant de choisir.",
      "route": "HOME",
      "template": "fondeka_growth_return_wallet_v1"
    },
    "SMS": {
      "subject": "Retour sur Fondeka",
      "body": "Ouvrez Fondeka pour consulter les options de votre portefeuille.",
      "route": "HOME"
    }
  },
  "mode": "INTERNAL",
  "goal": null,
  "maxPeople": 100,
  "controlPercent": 10,
  "windowDays": 14,
  "recurring": false,
  "endAt": "2027-01-28T23:59:59Z"
}
```

WhatsApp template names must match `^fondeka_growth_[a-z0-9_]{1,90}$`. The example name does not imply Meta approval. Match the exact submitted text, route, topic and language for an existing template. A changed body needs a new template name and review.

Saving returns a run with `id`, `state`, `version`, `people`, `controls` and `contacts`. Open the resulting `DRAFT` in **Campaigns**. Saving must never launch delivery.

## 4. Review, launch and measure

1. Load `GET /campaigns/{id}`. Identify this campaign type through `definition.audience.appReturn`. Ordinary campaigns omit this field and retain their existing goals.
2. Recheck the saved audience and current readiness. Show the selected priorities, one-channel rule, language, copy, expiry, cap and holdout. A one-time draft needs positive reach to start from the dashboard. For a recurring draft with zero reach, explain that future eligible people may be enrolled after approval.
3. When available, submit a new WhatsApp template separately through `POST /campaigns/{id}/whatsapp/submit?version={version}`. Submission, approval and campaign launch are separate steps.
4. Require explicit confirmation for `POST /campaigns/{id}/review`. Send an `Idempotency-Key` and a JSON body such as `{"version":0,"operation":"START"}` using the current run version. Other operations are `PAUSE`, `RESUME` and `CANCEL`. Disable duplicate clicks. On a conflict, reload the campaign. For an uncertain create or review, check the saved state and reuse the original key only with an unchanged request.
5. The worker rechecks eligibility before delivery. It honors channel permission for the current address, language and Tips topic, suppression rules, quiet hours and contact limits. It skips the first 72 hours after signup, recent trusted mobile activity within seven days, pending return invitations and previous return attempts within 30 days. A new token or observed mobile return can stop a queued invitation.

Render `outcomes` by the `control` boolean, independently of array order. The campaign and control groups can each have zero observations.

| Result | Meaning |
|---|---|
| `assigned` | Total assignments in this group |
| `seen` | Trusted Android or iOS activity observed within the window, including windows still in progress |
| `registered` | New bound push registrations observed so far |
| `mature` | Assignments whose entire observation window has elapsed |
| `converted` | Mature assignments with a new bound push registration during the window |
| `conversion_pct` | 100 × converted ÷ mature. Show a dash if no window has matured. |
| `liftPercentagePoints` | Top-level difference between campaign and control conversion rates when both are measurable |

A device observation can occur without a token. The worker can miss short-lived changes between checks. Avoid attributing every return to the message. Keep provider outcomes from `deliveries` separate from registration results.

## 5. Implementation map and acceptance checks

| File | Responsibility |
|---|---|
| [Growth page](../app/(dashboard)/dashboard/growth/page.js) and [AppReturn.js](../app/(dashboard)/dashboard/growth/AppReturn.js) | Tab visibility, filter state, ranked table, message presets and draft creation |
| [Audience.js](../app/(dashboard)/dashboard/growth/Audience.js) and [shared.js](../app/(dashboard)/dashboard/growth/shared.js) | Reusable controls, Home route restriction, localization and request state |
| [Campaigns.js](../app/(dashboard)/dashboard/growth/Campaigns.js) | Review, channel allocation, approval controls and results |
| [Growth helpers](../lib/growth.js) and [API client](../lib/api.js) | Validation, request serialization, authenticated calls and idempotency |
| [App return tests](../scripts/growth-app-return.test.cjs) | Priority defaults, bilingual messages, zero reach and invalid plans |

Run `node --test scripts/growth-app-return.test.cjs scripts/growth.test.cjs` from the admin repository. Check these flows with test data before rollout.

- [ ] An older catalog hides the new tab. Normal campaign creation still requires a transaction goal.
- [ ] All five rows display in server order. P1 and P2 start selected. A market or product change refreshes counts without erasing message edits.
- [ ] A person eligible on three channels counts once. Removing email allows the next eligible channel. Zero reach and API failure look different.
- [ ] Drafts use the selected priorities, exact locale and Home route. Saving, previewing and opening the page never send invitations.
- [ ] A missing permission, new push registration or observed return prevents delivery during the worker recheck.
- [ ] Campaign and control results distinguish mobile activity from push registration. Incomplete windows stay out of the conversion denominator.
- [ ] Check the Home link on an installed iOS and Android app and verify its web fallback. Deploy the matching backend and worker before enabling the dashboard workflow.
