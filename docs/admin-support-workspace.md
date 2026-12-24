# Support workspace

The shared inbox at `/dashboard/support` opens on **All conversations**. Unrestricted STAFF, ASSISTANT, ADMIN and SUPER_ADMIN profiles can read, reply and attach files. Only ADMIN and SUPER_ADMIN can write internal notes, change status or assign an agent. The access token and profile must both authorize the action. Report-only profiles have no inbox access. STAFF land on the inbox and retain access to Business Tools customers.

The bell opens a list of unread customer messages. The badge counts conversations across all queues, including those outside the current search. A focused, visible thread at the bottom acknowledges the latest displayed customer message for the team. A successful public reply also clears earlier alerts. Private notes and public replies have separate drafts. Changing roles clears the draft store.

## Browser notifications

Deploy the backend team inbox and browser push migrations and upgrade the notification worker and web instances before enabling the dashboard. Set `FIREBASE_ENABLED=true` on the worker and backend. For each environment, supply these public Firebase Web App values from the same project as that environment’s worker. Use local environment variables or the deployment build settings.

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_VAPID_KEY=
```

Use the **public** Web Push VAPID key. Keep service accounts, the private key and server credentials out of the admin build. Run `npm ci` with development dependencies available at build time. Both `npm run dev` and `npm run build` bundle the messaging worker at `/firebase-messaging-sw.js`. Rebuild after public configuration changes. Serve over HTTPS or loopback. Missing settings or denied permissions leave the shared badge and notification list available.

Open the bell and choose **Enable browser notifications**. This browser retains the preference for that admin. Closing a tab keeps delivery active. Sign-out removes the active binding and on the next sign-in the same admin can renew it. **Turn off** also forgets the preference. The worker stores a subscription ID, owner, expiry, locale and deduplication state. Notifications contain a generic translated message. Clicking opens the matching conversation through sign-in if needed.

Verify delivery in DEV with two separate browser profiles and synthetic messages. Close the dashboard tabs in one profile, leave the browser running and send a message. Check the system alert and thread link. Read or reply in one profile and confirm the other badge clears on its next refresh. Test sign-out and revoked permission separately.

## Conversation workspace

The design follows the existing Fondeka web project's raised controls, soft accents, readable spacing and action feedback while keeping the admin theme, including dark mode. Read/replied inbox rows stay understated; unread rows receive a stronger name, accent marker and count. Country codes stay beside customer names, and unassigned labels do not occupy row space.

The conversation uses a WhatsApp-inspired arrangement within Fondeka's palette: a muted, locally served decorative wallpaper, raised white incoming bubbles, sage outgoing bubbles with small tails, and timestamps below the message text. Sender names remain visible for support-team attribution. The header and rounded composer have separate elevation; the mobile send control is circular. Private notes retain their lock label and amber styling, distinct from customer-visible replies. The wallpaper follows theme colors and does not intercept scrolling or input.

On mobile, the workspace is portalled outside the dashboard layout and locks the background page's scroll. Its height and top offset follow the visual viewport, including keyboard resizing/panning. Only the list or message history scrolls. The composer grows within a bounded height, remains focusable while sending, and retains input focus when Send is tapped. Background styles and scroll position are restored when the workspace closes or returns to desktop sizing.

Conversation controls provide an explicit **Resolve** / **Reopen** action through the existing versioned update endpoint. Confirmed resolutions get a small acknowledgement and a count of unique conversations resolved in this session. This counter is local to the open workspace; it is not a daily performance metric, leaderboard or persisted score. Failed updates do not increment it. **Next conversation** opens another needs-reply conversation from the current page, or returns to that queue when no next row is loaded. It never sends a message automatically.

Conversation details include **Copy email** beside the customer's address on desktop and in the mobile bottom sheet, including for read-only support users. The button confirms only a successful clipboard write. If browser clipboard access fails, the address remains selectable for manual copying. Missing email addresses have no copy action. Feedback is available in English/French and announced to assistive technology.

Sending acknowledges a confirmed reply or private note. An uncertain outcome preserves the exact original message intent and visibility for retry. Ctrl/Command+Enter sends; plain Enter and input-method composition keep normal editing behavior. These shortcuts use the same send guard as the button.

New messages animate once when they arrive. Polling unchanged history does not repeatedly scroll the conversation. While reading older messages, new arrivals offer an explicit jump to the latest messages. Loading earlier history preserves the visible scroll position. Reduced-motion preferences disable animations and smooth automatic scrolling.

Local checks use synthetic conversations only. No real customer messages, account assignments or conversation statuses are changed by UI validation. Phone-width and reduced-height previews supplement the automated viewport/focus tests; physical-device keyboard behavior still benefits from checking on the target iOS/Android browser.
