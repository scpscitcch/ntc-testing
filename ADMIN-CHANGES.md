# Admin panel: what was added, changed and removed

Plain list of every visible change to the admin panel, phase by phase, so nothing disappears without a record.
Newest phase first. "Removed" is always listed, even when empty.

---

## Phase 8.3: pages open at the top, v2.17.1 (12 Dec 2026)

### Changed
- web/src/js/core/router.js: `history.scrollRestoration="manual"` (the browser no longer restores the old position a few seconds after a reload or revisit). After a route change, a second check one frame later finishes the move to the top if a smooth scroll was still running.
- web/src/js/core/home.js: the "tracks" tab section (`.segx`) on screens ≤760px slides only its tab row (`row.scrollTo`) instead of `scrollIntoView`, which also scrolled the whole page there when the home page opened.

### Removed
- Nothing.

### Database
- None.

---

## Phase 8.2: designed reply emails, v2.17.0 (12 Dec 2026)

### Added
- supabase/functions/support-send/email.ts: the reply email template (topic-based: General, Registration, Payment, Competitions, Cyber Pass, Sponsorship). Plain-text version included.
- web/public/email/header.jpg (main NTC 1.0 title logo on a dark green banner), partners.jpg (SCPSC, Ex-Cap, SCPSC IT Club, SCPSC Cyber Hub), ntc-mark.png.
- Admin Support inbox: "Preview email" (Computer / Phone, Light / Dark).
- supabase/v2-22-support-email-data.sql (applied): admin_support_recipient also returns the original message, its time and the event dates (for the email).
- Function action "preview" (admins only; nothing is sent or saved).

### Changed
- Reply emails: the simple text email is replaced by the designed email. A first line like "Hi Rahim," is dropped from the email body because the heading greets them. SMS unchanged.

### Removed
- Nothing.

---

## Phase 8.1: home venue card + SMSQ, v2.16.1 (12 Dec 2026)

### Changed
- Home "Find us, or ask us anything" map: the small "Open in Google Maps" label on the map is replaced by a full venue card (Map / Satellite / Area views, live carnival badge, dates, Day 1 start, entry, help line, gate pass tip, Get directions, Open in Google Maps, Copy address). Contact page map unchanged.

### Added
- supabase/functions/support-send: SMSQ sending (POST https://api.smsq.global/api/v2/SendSMS, numbers sent as 8801XXXXXXXXX, Bangla/emoji sent as Unicode). Secrets SMSQ_API_KEY, SMSQ_CLIENT_ID and SMSQ_SENDER_ID are saved; SMS sending is live (test SMS to Talha accepted).

- Brevo connected: secrets BREVO_API_KEY, BREVO_SENDER_EMAIL / BREVO_REPLY_TO (scpscntc@gmail.com for now), BREVO_SENDER_NAME. Email sending is live (test email to Talha arrived in the inbox).

### Removed
- Nothing.

---

## Phase 8: message the team, support inbox replies, FAQ, v2.16.0 (12 Dec 2026)

### Removed
- Contact form "Subject" text box. Replaced by topic buttons; the subject column is still filled (with the topic).
- The old Support inbox table layout. Everything it had (received time, name/email, subject and message, status, organizer note, save) is in the new list + window.

### Database
- supabase/v2-21-support-inbox.sql (applied): support_tickets.phone and .topic; status "replied"; support_replies table; admin_support_data now includes replies; new admin_support_recipient and admin_support_reply_log.
- Renamed my earlier files to keep the order: v2-13-typing-switch-judging.sql → v2-19-…, v2-14-typing-word-scoring.sql → v2-20-… (content unchanged, already applied).
- New server function supabase/functions/support-send (deployed, no keys yet): sends email with Brevo; SMS with SMSQ once its API details are known.

### Added
- Message box on Home (beside the map) and Contact (beside the map, same height). Phone + topic. Auto-fill for signed-in users. Sent state.
- Admin Support inbox: tabs, search, conversation window, reply by email / SMS / own app / WhatsApp, saved replies, account Alerts.
- FAQ page (More → FAQ) with 25 questions, 8 topics, search. Home FAQ redesign with 6 key questions.

### Changed
- More → FAQ now opens the FAQ page (before: scrolled to the home FAQ). Home FAQ section id is now "home-faq".

### Waiting for Talha
- Brevo: API key, sender email (must be verified in Brevo), sender name, optional reply-to.
- SMSQ: API documentation/URL, API key, sender ID. The SMS sending code is written once these are known.

---

## Phase 7B: standard typing scoring, v2.15.0 (12 Dec 2026)

### Removed
- Nothing.

### Changed
- Mistakes counted word by word instead of letter position (supabase/v2-20-typing-word-scoring.sql: new typing_score_text, typing_exam_submit updated; same arguments, same columns).
- Accuracy = correct / (correct + mistakes) (before: correct / typed).
- Finishing the passage early ends the exam and uses the real time (before: always 2 minutes, which capped scores at about 62–70 WPM).
- Exam page highlighting follows the same word-by-word rule.

### Fixed
- Result card could show the word "null" for a result below the minimum accuracy (found in testing before release).

---

## Phase 7: typing exam switch and judging, data restore, v2.14.0 (12 Dec 2026)

### Removed
- Nothing. The typing ranking order changed (see Changed). The old ranking by net WPM is still shown as the "Net WPM" column.

### Database (Talha approved)
- Restored from ~/Documents/NTC_v2_data_backup_2026-12-12: 26 events (6 hidden), 31 schedule_slots, 6 typing_passages. Nothing else.
- supabase/v2-19-typing-switch-judging.sql applied: new site_config columns typing_exam_open (off), typing_min_accuracy (85), typing_error_penalty (1); new typing_attempts columns errors, backspaces, tab_switches, paste_attempts, resumes; new functions typing_ranked, admin_typing_settings; typing_exam_submit now takes an optional p_signals.

### Added
- Typing exam open switch with admin test while closed; registered-only when open.
- Judging: mistakes, score with penalty, minimum accuracy, cheating signals, Flagged count.

### Changed
- Typing rankings: ranked by score (after mistakes) and minimum accuracy, instead of net WPM only. Columns: Rank, Participant, Score, Net WPM, Accuracy, Mistakes, Signals, Report, Action. Raw WPM moved into the report.
- Before: anyone signed in could take the exam at any time. Now: closed until switched on, then registered participants only.

---

## Phase 6: bugs from Talha + final check, v2.13.0 (12 Dec 2026)

### Removed
- "Remember the last tab per section" (added by me in Phase 2). It caused menu clicks to open a tab in the middle of a section. A menu click now always opens the first tab. The tabs along the top still reach every page.

### Fixed
- Admin menu: section click opens the first page, scrolled to the top.
- Cyber Pass: top button follows sign-in ("Buy your Cyber Pass" when signed in); the account box waits for sign-in and refreshes after page redraws.
- Register: waits for sign-in to load before saying "Log in or create an account".
- Register: clear message when a segment is missing from the database (was a technical error).
- Events page: "Register · admin test" hover text showed raw code.

### Added
- Detailed team notes in the admin "What's new" window (versions 2.6.0 to 2.13.0, grouped by Admin panel / Public site / Fixes).

### Waiting for Talha
- The v2 database has no segments, schedule or typing passages (cleared by the 12 Dec data wipe), so registration cannot work yet. A restore from the backup is prepared and needs Talha's yes.

---

## Phase 5: safety and empty pages, v2.12.0 (12 Dec 2026)

All of this lives in one new file, `web/src/js/admin/admin-safety.js`. It does not change what any button does: it only asks first, and Cancel means nothing happens.

### Removed
- Nothing.
- The plain "No records to show" line under empty tables is replaced by a message (below). Typing rankings keeps its own "No typing attempts match." line, unchanged.

### Fixed
- **"Hold to…" buttons did not need a hold.** The hold code was only loaded on the public site, so in the admin these fired on a single click: "Hold to revoke all sessions" (Admin accounts), "Hold to revoke all active admin sessions" (Security) and "Hold to toggle marks lock" (Judging). Now a press-and-hold of about 1 second is needed, a short tap shows "Press and hold the button to confirm", and keyboard users get an "Are you sure?" window instead.

### Added: "Are you sure?" before
- Move to trash (Teams & bans, Walk-ins)
- Reject a Cyber Pass order
- Revoke a certificate
- Log a refund (shows amount, person and reason)
- Bulk "Apply to selected" (shows how many and approve/reject)
- CSV import "Save validated rows" (shows row count and what is imported)
- Institution name normalizer (shows old and new name)
- Sending a notification to a filtered group (shows who gets it)
- Admin accounts: turning an account off, or giving someone Super Admin
- Site switches: turning maintenance ON or closing registration
- Volunteers, Campus Ambassadors and segment registrations: saving a status change to Rejected or Revoked
- Already asking before this phase, left as they were: payment reject and waive, bans, page-content delete, typing attempt reset, broadcast to everyone.

### Added: empty pages
- 17 empty tables now say what will appear there, e.g. "No payments waiting", "Inbox is clear", "Trash is empty", "No duplicates found".
- Shortcut buttons: Add promo code (Promo codes), Add item (Page content), Check site switches (Volunteers, CAs), Open check-in desk (Walk-ins).
- With a search or filter in use, an empty table says "Nothing matches" instead.

---

## Phase 4B: inside-page redesign, v2.11.0 (12 Dec 2026)

Checked by recording every button, field and dropdown choice on all 27 pages before, and comparing after.

### Removed
- Nothing. No button, field or choice was lost on any page.

### Added
- **Audit log:** "Change" column now lists each changed field as before → after (old in red, new in green), plus a "Show full data" toggle with the complete raw record. Action shows Added / Changed / Deleted tags.
- **Notifications:** a live line under the filters saying who will receive the message (one participant, everyone matching the filters, or everyone).
- **Marks & results:** guidance box before a segment is chosen ("Pick a segment to start" / "No segments yet").
- **Teams & bans:** match count next to the search box; "Banned" tag on banned people.
- **Security:** an explanation list (who is signed out, nothing is deleted, hold to confirm).
- **Certificates:** a count in the "Issued certificates" heading; short hints under Record type and Segment.

### Changed (layout only, same actions)
- **Admin accounts:** form in a labelled card (Username, Password, Role, Account active); role choices show plain names, e.g. "Finance Admin (payments)", with the same saved values; table shows Active/Off tags and plain role names.
- **Security:** the full-width red bar is now a "Sign out every admin" danger card with a normal-size button.
- **Judging locks:** labelled Segment dropdown, a status chip (green when open, amber when frozen) and a normal-size hold button, all in one card.
- **Certificates:** issue form in a two-column labelled card.
- **Notifications:** two cards side by side, "Who gets it" and "Message".
- **Bulk tools:** "CSV import preview" and "Bulk registration review" are labelled cards; the loose checkbox is now a "Select all pending in segment" switch.
- **Cyber Pass:** settings in a "Pass settings" card.
- **Duplicates:** the institution name fixer is a labelled two-column card.
- **Check-in desk:** search and scan buttons inside a "Find a participant" card.
- **Volunteers:** "Find applications" and "Check a volunteer pass" as two side-by-side cards.
- **Participant directory:** full-width search box; Export CSV moved to the top right.
- **Teams & bans:** full-width search, person cards with ID chip, name and contact line.
- On phones, all two-column layouts stack into one column.

---

## Version label, v2.10.0 (12 Dec 2026)

### Removed
- Nothing. (The version history list moved from `data.js` to a new shared file `changelog.js`; same content plus two new entries.)

### Added
- Admin sidebar (above your account): "Version 2.10.0 · Updated 12 Dec 2026, 3:05 PM". Click it to see What's new.
- Admin sign-in page: the same version line under "Back to the public site".
- What's new window in the admin with the full update history (same list as the public site footer).
- "New version 2.x is live: Reload now / Later" bar when a newer version goes live while the admin is open.
- Two new entries in the history: 2.9.0 (teaser reels, new admin menu, sign-in page, dashboard) and 2.10.0 (Phase 4 + this label).

### Changed
- Public footer now shows v2.10.0 (it reads the same list).

---

## Phase 4: page design system (12 Dec 2026)

**Checked:** before starting, every button, switch and field on all 27 admin pages was recorded. After the changes the same check was run again:
nothing is missing on any page. The only extra control is the new "Discard changes" button on Site controls.

### Removed
- Nothing.
- The top-bar label "Live data" was **replaced** (not removed) by "Updated just now / Updated x min ago" (see Changed).

### Added
- **Site controls:** short explanation under every switch (for example "Visitors only see the 'We'll be back soon' page").
- **Site controls:** shortcut chips at the top to jump to each section.
- **Site controls:** a save bar that stays at the bottom of the screen. It says "All changes saved" or "Unsaved changes".
- **Site controls:** a new **Discard changes** button (appears only when something has been changed).
- **Site controls:** an orange warning at the top when Maintenance mode is switched on.
- **Page content:** a page heading ("Public website content") with a short line that changes per type (Schedule, Sponsors, FAQs, Notices & downloads, Segment details, Team/contact/venue).
- **Page content:** opening Add item or Edit now scrolls the form into view.
- **Short description lines** under the headings of five pages that had none: Judging, Walk-in roster, Support inbox, Trash, Bulk tools.
- **Top bar:** the freshness label turns orange after 10 minutes, as a hint to press Refresh. Hovering shows the exact load time.

### Changed
- **Site controls** are grouped into five sections. All 13 switches and 12 fields are still there, with the same names, so saving works exactly as before:
  - *Registration & dates:* Master registrations open, Volunteer applications open, Campus Ambassador applications open, "Notify me" sign-ups open, Registration opens, Registration deadline, Event start, Event end.
  - *What the public sees:* Public results visible, Show schedule page, Show sponsors section, Show FAQs, Show gallery, Show notices, Show certificate verification, Homepage teaser link.
  - *Announcement:* Announcement banner enabled, Announcement text, Announcement link URL.
  - *Maintenance:* Maintenance mode, Maintenance message.
  - *Payment details:* bKash number, Nagad number, Rocket number, Payment instructions.
- **One heading style on every page:** title and short line on the left, the page's buttons on the right (they stack on phones). Before, some pages put the line next to the title and some buttons sat below.
- **Page content:** "Add item" / "Edit team/footer details" moved from its own row to the right of the heading.
- **Payment queue:** the heading now comes first and the revenue cards sit under it (they were above the heading).
- **Top bar:** "Live data" → "Updated just now", then "Updated 3 min ago", and so on. Refresh is unchanged.
- **Form buttons** no longer stretch the full width on laptops (for example "Save validated rows" on Bulk tools). On phones they are still full width.
- **Page titles** in the top bar now match the menu names:
  - Segments and results → Marks and results
  - Event setup → Segment setup
  - Global site controls → Site switches and dates
  - Public website content → Page content
  - Fast Typing Rankings → Fast typing rankings
  - Certificate manager → Certificates
  - Cyber Pass management → Cyber Pass
  - Participant controls and teams → Teams, suspensions and bans

### Fixed (bug that existed before Phase 4)
- **Page content: Add item, Edit and the Team/contact/venue form did not open at all** (a script error). Now all six content types open their form with every field. Saving logic was not touched.

---

## Phase 3: dashboard (12 Dec 2026)

### Removed
- The decorative "6 DIGIT PARTICIPANT ID" chip on the welcome card (it was not a button and did nothing). Its place is taken by the event countdown.

### Added
- Greeting in Dhaka time ("Good afternoon").
- Status chips: registration, volunteer applications, CA applications, results, and a warning when maintenance is on. They open Site switches.
- Countdown to the event ("54 days to go"; "Live" during, "Done" after).
- "Needs attention": payments to verify, volunteer applications, CA applications, open support tickets.
- "Quick actions": check-in desk, add segment, site switches, send notification, walk-in roster.
- Friendly "No registrations yet" box instead of an empty table.

### Changed
- "Open Gate Pass QR Scanner" button moved from the welcome card into Quick actions ("Open gate pass scanner").
- The six number cards: same numbers, now 3 per row and clickable.
- "View participants" lined up on the right of its heading.

---

## Phase 2B: sign-in page (12 Dec 2026)

### Removed
- Nothing. Both sign-in methods (NTC account and organizer username/password) kept.

### Added
- Brand panel (logo, dates, venue, club logos), Show/Hide password, Caps Lock warning, "Back to the public site" link.

---

## Phase 2: menu (12 Dec 2026)

### Removed
- Nothing. All 24 old menu pages still exist.

### Changed
- 24 menu items grouped into 9 sections with tabs along the top of each page.
- Payments split into tabs: Payment queue, Promo codes, Refunds, Cyber Pass.
- Install app and Lock panel moved into the account menu at the bottom of the sidebar.

### Added
- Waiting-count badges, page search, remembers the last tab per section.

---

## Phase 1: bug fixes (12 Dec 2026)

### Removed
- Nothing.

### Fixed
- Duplicates page error, Overview participant count, Cyber Pass heading price, empty-state boxes, phone tables.
