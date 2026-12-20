# Support workspace

`/dashboard/support` uses the existing support APIs and read/write permissions. Its default queue remains **All conversations**. Search, country/assignment filters, pagination, private notes, attachments and activity history remain available.

The design follows the existing Fondeka web project's raised controls, soft accents, readable spacing and action feedback while keeping the admin theme, including dark mode. Read/replied inbox rows stay understated; unread rows receive a stronger name, accent marker and count. Country codes stay beside customer names, and unassigned labels do not occupy row space.

The conversation uses a WhatsApp-inspired arrangement within Fondeka's palette: a muted, locally served decorative wallpaper, raised white incoming bubbles, sage outgoing bubbles with small tails, and timestamps below the message text. Sender names remain visible for support-team attribution. The header and rounded composer have separate elevation; the mobile send control is circular. Private notes retain their lock label and amber styling, distinct from customer-visible replies. The wallpaper follows theme colors and does not intercept scrolling or input. This is a presentation change; delivery, read state and other conversation behavior still come from the existing support flow.

On mobile, the workspace is portalled outside the dashboard layout and locks the background page's scroll. Its height and top offset follow the visual viewport, including keyboard resizing/panning. Only the list or message history scrolls. The composer grows within a bounded height, remains focusable while sending, and retains input focus when Send is tapped. Background styles and scroll position are restored when the workspace closes or returns to desktop sizing.

Conversation controls provide an explicit **Resolve** / **Reopen** action through the existing versioned update endpoint. Confirmed resolutions get a small acknowledgement and a count of unique conversations resolved in this session. This counter is local to the open workspace; it is not a daily performance metric, leaderboard or persisted score. Failed updates do not increment it. **Next conversation** opens another needs-reply conversation from the current page, or returns to that queue when no next row is loaded. It never sends a message automatically.

Conversation details include **Copy email** beside the customer's address on desktop and in the mobile bottom sheet, including for read-only support users. The button confirms only a successful clipboard write. If browser clipboard access fails, the address remains selectable for manual copying. Missing email addresses have no copy action. Feedback is available in English/French and announced to assistive technology.

Sending acknowledges a confirmed reply or private note. An uncertain outcome preserves the exact original message intent and visibility for retry. Ctrl/Command+Enter sends; plain Enter and input-method composition keep normal editing behavior. These shortcuts use the same send guard as the button.

New messages animate once when they arrive. Polling unchanged history does not repeatedly scroll the conversation. While reading older messages, new arrivals offer an explicit jump to the latest messages. Loading earlier history preserves the visible scroll position. Reduced-motion preferences disable animations and smooth automatic scrolling.

Local checks use synthetic conversations only. No real customer messages, account assignments or conversation statuses are changed by UI validation. Phone-width and reduced-height previews supplement the automated viewport/focus tests; physical-device keyboard behavior still benefits from checking on the target iOS/Android browser.
