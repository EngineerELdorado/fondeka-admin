# Service notices · Sender domain and replies

Super Admins choose the email sender and reply destination for each notice at **Dashboard → Service notices → New notice** (`/dashboard/service-notices`). The same choices apply to English and French. They do not change campaigns, transactional emails, push notifications or private announcements.

## Choose a sender

| Sender domain | From address | Suggested use |
| --- | --- | --- |
| `fondekamail.com` (default) | `noreply@fondekamail.com` | Routine service updates |
| `fondeka.com` | `service@fondeka.com` | Important or time-sensitive communications, such as a card fee change |

Both domains use Amazon SES and share its sending quota. Changing domains does not guarantee delivery.

## Choose where replies go

| Customer replies | Reply-To address | Customer instructions |
| --- | --- | --- |
| **No reply · in-app support** (default) | `noreply@fondekamail.com` | Use support in the app. Nobody monitors this inbox. |
| **Allow replies** | `info@fondeka.com` | Reply to the email or use support in the app. |

These choices are independent. If you allow replies on `fondekamail.com`, the sender still reads `noreply@fondekamail.com`. The mail app uses the Reply-To address when the customer replies. **No reply** cannot disable a mail app’s Reply button.

## Prepare and approve a notice

1. Choose the notice type and audience. For a card price change, check the affected products and card statuses. Include blocked cards if the new pricing affects them.
2. Select **Sender domain** and **Customer replies** above the two messages. Check **From**, **Reply-To** and both footers. For a price notice with questions handled by email, select **fondeka.com** and **Allow replies**.
3. Include the effective date, time zone and fee changes in both languages. Review the delivery window in the displayed local time zone. Expiry stops queued sends and hides private announcements. The notice itself does not change prices.
4. Select **Save draft and review audience**. This saves the audience without contacting anyone. Check the recipient count, channel availability, SES capacity, addresses and schedule.
5. For changes, select **Edit as new draft**. Review the new preview and discard the superseded draft. When ready, confirm the review checkbox and use **Approve and send** or **Schedule**. The final confirmation repeats both addresses.

## If delivery is delayed

- **Primary domain unavailable** — Select **Refresh**. If the sender remains unavailable, wait or edit an unsent draft and explicitly choose the default domain. The worker holds queued primary-domain emails until readiness returns or the notice expires. It does not silently change the sender.
- **Already sent or scheduled** — The approved settings stay with that notice. **Stop notice** stops queued work and hides announcements. Email already accepted by SES may still arrive. Creating another notice can duplicate delivery.
- **Checking results** — Export the report before deciding who needs follow-up. For email, **Accepted** means SES accepted the submission. **Delivered** indicates recipient mail-server acceptance. Neither confirms the customer read the message. A processed notice can still receive later feedback.

## Guide rapide en français

Dans **Tableau de bord → Avis de service → Nouvel avis**, choisissez le **Domaine d’envoi**. Le domaine par défaut est `fondekamail.com`. Pour un avis urgent, sélectionnez `fondeka.com` pour envoyer depuis `service@fondeka.com`.

Dans **Réponses des clients**, choisissez **Sans réponse** pour orienter les clients vers l’assistance dans l’application, ou **Autoriser les réponses** pour recevoir les réponses à `info@fondeka.com`. Ce réglage ne change pas l’expéditeur. Vérifiez les champs **De** et **Répondre à**, puis les deux messages et leurs pieds de page.

Sélectionnez **Enregistrer et vérifier les destinataires**. Pour corriger les choix avant l’envoi, utilisez **Modifier dans un nouveau brouillon**. Vérifiez les dates et les destinataires, puis choisissez **Approuver et envoyer** ou **Programmer**. Si le domaine principal est indisponible, cliquez sur **Actualiser**. Les e-mails déjà acceptés par SES peuvent encore arriver. Évitez les doublons avant toute relance.

## Dashboard integration

Use the existing Super Admin API. Deploy the backend and worker before the dashboard. No schema migration is required for these choices.

| Endpoint | Dashboard behavior |
| --- | --- |
| `GET /admin-api/service-notices/health` | Read `primarySenderReady` on the `EMAIL` row. Only enable the primary option when true. Keep the existing per-channel `ready` checks. |
| `POST /admin-api/service-notices` | Include `senderDomain` and `noReply` at the top level of the draft alongside kind, filter, translations, channels and dates. |
| `GET /admin-api/service-notices/{id}` | Use the saved `definition` for preview and approval. Preserve both fields when editing as a new draft. Omit sender details in history when the original notice has no recorded domain. |
| `POST /admin-api/service-notices/{id}/send` | Confirm the saved values, current version, exact account count and service-only purpose. Reload on conflict. |

Example fields for a draft that accepts replies

```json
{
  "senderDomain": "fondeka.com",
  "noReply": false
}
```

Matching approval example for a draft with version 0 and 250 accounts

```json
{
  "version": 0,
  "recipients": 250,
  "serviceOnly": true,
  "senderDomain": "fondeka.com",
  "noReply": false
}
```

Use the actual `version` and `reach.accounts` from the saved preview. Give each write its own `Idempotency-Key`. Reuse it only for an identical retry. Omitted settings default to `fondekamail.com` and `noReply: true`. The server chooses the allowed addresses. Never submit arbitrary email headers.

### Verification before release

- Run `node --test scripts/service-notices.test.cjs` and `npm run build` from the dashboard root.
- Verify all four sender and reply combinations in both languages. Check the preview, saved draft, revision and confirmation prompt without sending to customers.
- Confirm that a missing or false primary readiness flag disables primary approval for an email audience and leaves the default sender available when email is healthy.
- Check [form defaults and request mapping](../lib/service-notices.js), [composer and previews](../app/(dashboard)/dashboard/service-notices/Compose.js), [approval and history](../app/(dashboard)/dashboard/service-notices/Workspace.js) and [dashboard tests](../scripts/service-notices.test.cjs).

## Edit a scheduled notice

Open **Service notices**, select the scheduled notice and choose **Edit scheduled text**. Review the English and French subjects and bodies, confirm both translations and choose **Save and keep schedule**. Only a Super Admin can approve a revision. The notice keeps its original audience, channels, start, expiry, sender and reply settings. Each save records a new approval and version without adding deliveries.

The last approved text is used automatically. An open editor does not pause delivery. Saving stops at the scheduled start, even if delivery is delayed. If someone else saves first, copy any unsaved changes before refreshing and review the new version. After delivery starts, use the correction workflow.
