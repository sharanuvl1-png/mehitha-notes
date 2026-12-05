# Mehitha Notes

Offline-first notes PWA at https://sharanuvl1-png.github.io/mehitha-notes/

- Notes with clickable checklists (add items inline, ticked items tucked away, speak items), categories with icons and colours, #tags, pinning, colours, archive and trash (30 days)
- Reminders with quick picks, repeat, notifications, home "Up next" and Google Calendar link
- Sharing: WhatsApp, picture card, read-only link others can save, email, copy
- Search, grid or list, swipe a card (left archive, right pin), light/dark, 6 accents, text size, shortcuts (Ctrl K, Alt N, Ctrl E)
- Voice typing (Chrome/Edge, English India, Hindi, Kannada and more)
- Installable, works offline, share-to-notes from other apps
- Sync through the user's own private GitHub repo (one `notes.json`, merged per note); link devices by QR code

Data stays in localStorage (`mnotes.*`). Bump `CACHE` in `sw.js` when shipping changes.
`qr.js` is qrcode-generator 2.0.4 (MIT). Fonts: Fraunces and Plus Jakarta Sans (OFL), self-hosted.
