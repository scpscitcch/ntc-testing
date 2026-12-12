# Admin panel roadmap (started 12 Dec 2026)

Read this file first. Follow it phase by phase. After each phase: tick items, fill in "Done notes", update "Current state".

## Current state
- **Phase:** 2, 2B, T, 3 and 4 done + version label (v2.10.0). 4B and 5 done (v2.12.0). Phase 8 done (v2.16.1). SMS (SMSQ) and email (Brevo) replies both LIVE (see "Email and SMS" below)
- **Version:** one shared history in `web/src/js/core/changelog.js` (public footer, What's new, admin sidebar and sign-in). Add a new entry at the top for every release, and bump `VERSION` in `web/sw.js` to match.
- **Change log:** every added / changed / removed item is listed in `ADMIN-CHANGES.md` (Talha asked for this). Update it every phase.
- **Live demo:** https://ntc-v2.me-talhajubair.workers.dev/admin.html (sign in: "Continue with my NTC account")
- **Last deployed commit:** 246063f (v2.17.1)

## Rules (from Talha)
- Never remove or silently delete anything. Every current admin page stays; it can only be moved or grouped. Ask first before removing.
- Keep the site's look (dark, green accent, same fonts). Match the vibe; no generic "AI" look.
- Easy for admins, responsive (phone + laptop), error free.
- Every phase: test (desktop 1440 + phone 390), deploy, push, update this file.
- Never touch the team's repo, site or database. Never type passwords.

## Where things live
- `web/admin.html`: loads the scripts below.
- `web/src/js/admin/adminops.js`: shell, sidebar menu (`groups=[...]` in `panel()`), Overview, Participants, Payments, Segments, Volunteers, CAs, Event setup, Site controls, Cyber Pass, Admin access, Audit.
- `web/src/js/admin/admin-extras.js`: CMS hook, Notifications, Support, Gate pass, Check-in, Walk-ins, Bulk, Duplicates, Controls, Judging, Certificates, Trash, Security, Typing rankings.
- `web/src/js/admin/admin-cms.js`: Website CMS tabs.
- `web/src/js/admin/admin-v2.js`: brand, menu search, phone table labels, account sign-in, install button.
- `web/src/styles/admin.css`: all admin styles.
- Database: Supabase `irdffoyzzjhhbbgbyoqn`. Migrations in `supabase/v2-NN-*.sql`.
- Deploy: `cd cloudflare && wrangler deploy` (serves `web/` directly; `web/.assetsignore` skips `web/supabase`). See HOSTING.md.
- Public teaser reels: `web/src/js/teaser-reels.js` + "Teaser reels" block at the end of `web/src/styles/v2.css`. Turns on when Site controls → "Homepage teaser" is a YouTube playlist link; any other link keeps the old single-video player.

## Email and SMS for support replies (read this before touching it)
Status on 12 Dec 2026:
- **SMS (SMSQ): LIVE.** Admin → Support inbox → open a message → SMS tab → "Send SMS" sends for real.
- **Email (Brevo): LIVE.** "Send email" sends for real. Test email to Talha arrived in the Gmail inbox (not spam) on 12 Dec 2026.

How it works:
- The website never holds any key. The admin page calls the server function `supabase/functions/support-send` (deployed on Supabase `irdffoyzzjhhbbgbyoqn`, `--no-verify-jwt`; the admin's token is checked inside the DB functions).
- The function looks up the person's email/phone with `admin_support_recipient`, sends, then saves the reply with `admin_support_reply_log` (ticket becomes "Replied"; people with an account also get it in their profile Alerts).
- `{"action":"status"}` tells the admin page which services are connected (the green/orange chips at the top of the inbox).
- Keys are Supabase secrets only (names below). Never put values in this file, in git or in website code. List names: `supabase secrets list --project-ref irdffoyzzjhhbbgbyoqn`.

SMSQ (SMS):
- Secrets: `SMSQ_API_KEY`, `SMSQ_CLIENT_ID`, `SMSQ_SENDER_ID` (= 8809617632318, approved for OTP / Transactional / Promotional).
- API: POST https://api.smsq.global/api/v2/SendSMS (docs: https://api.smsq.global/swagger). Replies use PascalCase (`ErrorCode`, `Data[0].MessageErrorCode`); 0 = accepted. Numbers are sent as 8801XXXXXXXXX. Bangla/emoji go as Unicode (70 characters per SMS instead of 160).
- Balance on 12 Dec 2026 after one test SMS: ৳11.91 (one English SMS cost ৳0.30, so about 40 SMS left). **Top up before registration opens.** Check: GET /api/v2/Balance with ApiKey + ClientId.

Brevo (email):
- Account is signed in on the "SCPSC Tech Carnival" Chrome profile. Free plan: 300 emails a day.
- Secrets: `BREVO_API_KEY` (key "NTC v2 support replies", Restricted: Transactional email only, created 12 Dec 2026), `BREVO_SENDER_EMAIL` = scpscntc@gmail.com, `BREVO_SENDER_NAME` = SCPSC National Tech Carnival, `BREVO_REPLY_TO` = scpscntc@gmail.com.
- Talha's decision (12 Dec 2026): **for now, replies from people come to scpscntc@gmail.com.** Because Gmail addresses can't be sent from other services, Brevo shows the sender as "SCPSC National Tech Carnival <scpscntc@…brevosend.com>"; the reply-to makes "Reply" go to scpscntc@gmail.com. Check that inbox for answers.
- Creating a new Brevo key asks for a code (SMS to Talha's phone, or email to scpscntc@gmail.com). Talha types it.
- No redeploy is needed after changing secrets; they are read on each request.

**Later, when the real domain is bought and the site moves to it (Talha's plan):**
1. Brevo → Settings → Senders, domains → Domains → add the domain, then add the DNS records Brevo shows (DKIM, DMARC, Brevo code) at the domain provider. Wait for "Authenticated".
2. Brevo → Senders → add the new sender (for example contact@<domain>) and verify it.
3. `supabase secrets set --project-ref irdffoyzzjhhbbgbyoqn BREVO_SENDER_EMAIL=contact@<domain> BREVO_REPLY_TO=contact@<domain>` (or keep reply-to on Gmail if the team still reads that).
4. Set `SITE_URL=https://<domain>` (email links and images) and add the new site address to `EXTRA_ORIGINS` (support-send secret, comma separated) so the admin page on the new domain may call the function, then send one test reply.
5. Update this section.
- Brevo keys expire after 1 year (Dec 2027) **or after 90 days without use**. If email stops working, check the key in Brevo first.

Reply email design (v2.17.0):
- Template: `supabase/functions/support-send/email.ts` (`renderEmail`). Topic list, colours, tips and buttons are in `TOPICS` at the top. Images: `web/public/email/` (made from `hero-title.png` and the logos).
- Links in the email use `SITE_URL` (secret, optional; default https://ntc-v2.me-talhajubair.workers.dev). **Set `SITE_URL` when the site moves to the real domain**, or the email images and buttons keep pointing at the workers.dev address.
- Admins can see it before sending: message window → Email tab → "Preview email".
- Rules learned in testing: Gmail turns emoji into images, so never style all `img` tags; keep each kind of CSS in its own `<style>` block (Gmail drops a block it does not like); give stacking rows their own classes (a rule on every `tr` broke the buttons).
- Local check: render with Node (`import { renderEmail } from ".../email.ts"`), then test widths 300–1024 px.

To change a key: create the new one, run `supabase secrets set …` with the same name, test, then delete the old key in the provider.

To test without making fake data: SMSQ Balance / Brevo GET https://api.brevo.com/v3/account need no message. A real end-to-end test needs one real support message from the site (ask Talha first).

## Inspection findings (12 Dec)
Bugs: Duplicates page DB error; phone menu cut off on the left; empty tables squeezed on phone; Event setup blank when empty; Overview counts the admin's own account as a participant; Cyber Pass heading fixed at ৳250; teaser link reset to the old Facebook link; almost no "Are you sure?" on risky actions.
Menu: 24 items in 5 groups, needs scrolling, related pages scattered, names inconsistent.

## Phase 1: Bug fixes
- [x] 1.1 Duplicates page: fix `admin_duplicates` "column reference id is ambiguous"
- [x] 1.2 Phone menu drawer: checked, not a bug (the earlier screenshot was taken mid-slide)
- [x] 1.3 Empty tables on phone: "No records to show" squeezed
- [x] 1.4 Event setup: friendly empty state with "Add segment"
- [x] 1.5 Overview: participants = accounts with at least one registration; show sign-ups separately
- [x] 1.6 Cyber Pass heading shows the real price
- [x] 1.7 Teaser link: done. Site controls holds the YouTube playlist (PLAwq-0tI4Axs); the home page shows it as reels (Phase T). Checked 12 Dec: 3 videos, no errors.

## Phase 2: New menu (24 items become 9)
Each new item is one page with tabs inside. All current pages kept.
- [x] 2.1 Dashboard: Overview
- [x] 2.2 Participants: Directory · Teams & bans · Duplicates & schools
- [x] 2.3 Payments: Payment queue · Promo codes · Refunds · Cyber Pass
- [x] 2.4 Competitions: Segments · Marks & results · Judging locks · Typing rankings · Certificates
- [x] 2.5 Applications: Volunteers · Campus Ambassadors
- [x] 2.6 Event day: QR scanner · Check-in desk · Walk-ins
- [x] 2.7 Website: Switches & dates · Page content · Notifications
- [x] 2.8 Support inbox (own item, unread badge)
- [x] 2.9 System: Admin access · Security · Audit log · Trash · Bulk tools & backup
- [x] 2.10 Roles still only see their own items/tabs; badges move to the new items; menu search still finds every tab; last tab remembered
- [x] 2.11 Sidebar: install button + name/role move into a small account menu; menu fits without scrolling

## Phase 2B: Admin sign-in page redesign (asked 12 Dec)
- [x] 2B.1 New look matching the site: split layout (brand panel + sign-in card), NTC mark, clear "Continue as <your email>" as the main way in
- [x] 2B.2 Username + password form kept (D1: keep both for now), shown as the second option
- [x] 2B.3 Show/hide password, caps-lock hint, friendly errors, loading state, phone layout

## Phase T: Public teaser reels (asked 12 Dec)
Playlist: https://youtube.com/playlist?list=PLAwq-0tI4Axs ("SCPSC NTC 1.0", 3 videos on 12 Dec). New videos added to the playlist must show up by themselves.
- [x] T.1 Playlist read in the visitor's browser with YouTube's official player API (`getPlaylist`), cached 30 min in localStorage. (A server endpoint was tried and dropped: Google blocks Cloudflare servers.)
- [x] T.2 Teaser section becomes a reel carousel: 9:16 cards, swipe/drag/arrows/dots, centre card plays (muted autoplay), others pause, smooth snap and scale
- [x] T.3 No YouTube title/logo/controls visible (cropped + covered); own mute/unmute button
- [x] T.4 Admin Site controls "Teaser video" field accepts the playlist link; fallback if the endpoint fails (one playlist player)
- [x] T.5 Perfect on phone, tablet, laptop, big screen; reduced-motion respected; only nearby videos load (speed)

## Phase 3: Dashboard
- [x] 3.1 "Needs attention" row: pending payments, volunteers, CAs, open support tickets (click to open)
- [x] 3.2 Remove the "6 DIGIT PARTICIPANT ID" chip; tidy the welcome card; quick actions (Scan passes, Add segment, Site switches)
- [x] 3.3 Heading + "View participants" button aligned

## Phase 4: Page design system
- [x] 4.1 One page header style (title, short line, actions on the right) on every page/tab
- [x] 4.2 Site controls split into sections: Registration & dates · What the public sees · Announcement · Maintenance · Payment details; sticky Save bar
- [x] 4.3 Website CMS: proper heading; "Add item" on the right, not wrapping
- [x] 4.4 Same buttons, spacing, cards and tables everywhere; consistent names ("Typing rankings", no "desk/manager" mix)
- [x] 4.5 Top bar: "Live data" becomes a real "Updated x min ago" with Refresh

## Phase 4B: Inside-page redesign ✅ (12 Dec 2026, v2.11.0)
Phase 4 unified headings, buttons and Site controls. These pages still have the old layout inside (long full-width stacks, unlabelled dropdowns, raw data):
- [x] 4B.1 Audit log: "Change" column shows raw JSON; make it readable (what changed, before → after)
- [x] 4B.2 Admin accounts: form in a card with labels, role names in words ("CMS editor" not "cms_editor"), accounts table tidy
- [x] 4B.3 Security: the full-width red bar becomes a proper danger card with explanation
- [x] 4B.4 Judging locks: label the segment dropdown, explain the state, normal-size "Hold to lock" button
- [x] 4B.5 Certificates: issue form with labels in a 2-column card
- [x] 4B.6 Marks & results: guidance before a segment is chosen; tidy marks table
- [x] 4B.7 Notifications: send form in two columns (who → message), preview of who will receive it
- [x] 4B.8 Bulk tools: CSV import and bulk review as two clear cards, labelled controls
- [x] 4B.9 Cyber Pass: settings in a card with labels; purchase requests table
- [x] 4B.10 Duplicates: institution normalizer as a labelled card
- [x] 4B.11 Check-in desk and Volunteers toolbar: tidy search/scan row, clear empty guidance
- [x] 4B.12 Participant directory and Teams & bans: proper search box and record cards
Rule: same inventory check as Phase 4 (no button/field lost), notes in ADMIN-CHANGES.md.
- Done: baseline of all 27 pages taken before; after: 0 buttons/fields/choices lost, 0 errors; only change = role choices show plain names (same saved values). Phone (500px): no sideways scroll on any of the 12 pages.

## Phase 5: Safety and empty states ✅ (12 Dec 2026, v2.12.0)
- [x] 5.1 "Are you sure?" on reject, revoke, delete, ban, bulk actions
- [x] 5.2 Every empty table/page: short friendly message + main action button
- Done: new `web/src/js/admin/admin-safety.js` (loaded by admin.html). Found and fixed: hold-to-confirm code was never loaded in the admin, so the 3 "Hold to…" buttons fired on one click. Tested on copies of buttons (no handlers) and with form submit swapped for a logger, so nothing was sent to the database. 27 pages, 0 errors; 500px no overflow.

## Phase 8: Message the team + Support inbox replies + FAQ (12 Dec, v2.16.0)
- [x] 8.1 Message box (name, phone, email, topic, question) on Home beside the map and on Contact beside the map (same height)
- [x] 8.2 Admin Support inbox: list + conversation window; reply by email / SMS; fallback to own email/SMS app or WhatsApp; replies saved; account Alerts
- [x] 8.3 Server function support-send deployed (Brevo email ready to switch on; SMSQ adapter waits for API details)
- [x] 8.4 FAQ page under More (25 Qs, 8 topics, search); home FAQ redesigned with 6 key questions
- [x] 8.5 Brevo connected 12 Dec 2026 (secrets saved; test email arrived in inbox). Old instructions: `supabase secrets set --project-ref irdffoyzzjhhbbgbyoqn BREVO_API_KEY=… BREVO_SENDER_EMAIL=… BREVO_SENDER_NAME="NTC 1.0"` (Talha to share; sender must be verified in Brevo)
- [x] 8.6a SMSQ sending written (api.smsq.global /api/v2/SendSMS) and SMSQ_API_KEY saved as a server secret
- [x] 8.6b SMSQ_CLIENT_ID + SMSQ_SENDER_ID saved; test SMS to Talha's own number accepted (12 Dec 2026)
- [x] 8.7 Home venue card: Map / Satellite / Area, live badge, facts, directions (v2.16.1)
- Test note: no real support message was created; the inbox was tested with sample messages in the browser only.

## Phase 7: Fast Typing Exam switch + judging ✅ (12 Dec, v2.14.0)
- [x] 7.1 Switch "Exam open to participants" (Admin → Competitions → Typing rankings). Off = admin test only; on = registered for Speed Typing only
- [x] 7.2 Judging (Talha chose): mistakes + score penalty + minimum accuracy; cheating signals (left page, pastes, reloads, backspaces)
- [x] 7.3 Talha did NOT choose: judge Verified/Disqualified review, rankings by class group. Do not add unless asked
- [x] 7.4 SQL: supabase/v2-19-typing-switch-judging.sql (applied)
- [x] 7.5 v2.15.0: word-by-word mistakes + finish-early real time (Talha: "do what is actually done everywhere"); SQL v2-20-typing-word-scoring.sql applied; tested with sample answers + fake-database page test

## Phase 6: Bugs from Talha + phone pass and final check ✅ (12 Dec, v2.13.0 + v2.14.0)
Talha's report (12 Dec): admin test registration shows an error; Cyber Pass page says "Log in or create account" while logged in; admin menu click opens the page scrolled to the middle. Wants every command and logic working, and a detailed What's new so the team sees every update. Do NOT bring in the team's later ntc-testing commits (fix 5.4/5.6/5.7).
- [x] 6.A Admin menu/tab click: page starts at the top. Cause: Phase 2 "remember last tab" made a section click reopen the last-used (middle) tab. Now a section click opens its first tab; window + workspace scrolled to top on tab change
- [x] 6.B Admin early-test registration: segments/schedule/typing passages restored with Talha's OK; every type checked up to the final step (not registered)
- [x] 6.C Cyber Pass: hero button was hard-coded "Create account / Log in"; now follows sign-in ("Buy your Cyber Pass" → form). State box waits for authReady, uses the loaded session, refills after router redraws and on auth change
- [x] 6.D register() waited on nothing: now waits for authReady + getSession before saying "log in". Profile already waits; typing exam uses getSession (OK, Start enabled for Talha; not pressed). Also fixed raw code in the "Register · admin test" hover text (pages.js)
- [x] 6.1 Public pages at 390 px (built-in browser) and admin at 500 px (Chrome minimum): no sideways scroll
- [x] 6.2 All 27 admin pages + 12 public pages: zero console errors
- [x] 6.3 TEAM_NOTES in core/changelog.js (2.6.0–2.13.0, grouped); admin What's new shows them; public footer keeps the short list
- [x] 6.4 v2.13.0 deployed + pushed; notes updated

## Open decisions (ask Talha, do not guess)
- D1 Admin sign-in: Talha (12 Dec): keep both for now; may change later.
- D2 Tools Talha won't use (CSV import, walk-ins…): until answered, keep all, placed inside System/Event day.
- D3 Teaser: answered 12 Dec, YouTube playlist (see Phase T).

## Done notes
(newest first)
- 12 Dec, v2.10.0 version label: CHANGELOG moved from data.js to new shared `core/changelog.js` (loaded by index.html and admin.html); entries 2.9.0 and 2.10.0 added. Admin sidebar + sign-in show "Version x · Updated date, time"; click = What's new dialog; a "New version is live — Reload now / Later" bar appears if a newer version is deployed while the admin is open (checks every 5 min and when the tab comes back). sw.js cache name → ntc-v2.10.0. Page-by-page look of all 27 pages → Phase 4B list.
- 12 Dec, Phase 4 (details in ADMIN-CHANGES.md): Site controls in 5 sections + sticky save bar + Discard + maintenance warning (same 13 switches / 12 fields / names); one shared `.section-heading` style for all pages (admin.css "Phase 4" block); headings/lines added to Page content + 5 pages; Payment queue heading first; "Live data" → "Updated x min ago" (`freshness()` + `loadedAt` in adminops.js); top-bar titles match menu names; form buttons natural width. Fixed old bug: Page content Add item / Edit / Team form crashed (admin-cms.js `E()` assigned `dataset`). Verified with a before/after inventory of all 27 pages: no button or field lost; only "Discard changes" added; 0 errors; 1440 + 500 px.
- 12 Dec, Phase 3 (dashboard, `overview()` in adminops.js + "Phase 3: Dashboard" block in admin.css): welcome card keeps "LIVE OPERATIONS" + text, adds a Dhaka-time greeting and live status chips (registration / volunteer apps / CA apps / results, plus a warning chip when maintenance is on; chips open Site switches). The decorative "6 DIGIT PARTICIPANT ID" chip is replaced by a countdown to the event (from site_config.event_start/event_end, falls back to 4–6 Feb 2027; shows "Live" during, "Done" after). New "Needs attention": payments to verify, volunteer apps, CA apps, open support tickets (green when something waits, "All clear" otherwise; click opens the page). New "Quick actions": gate pass scanner (the old welcome button, kept), check-in desk, add segment (opens the Create segment form), site switches, send notification, walk-in roster. Same 6 numbers kept, now 3 per row and clickable. Recent registrations: heading left, "View participants" right; friendly empty state. Everything is filtered by the admin's role (only pages they can open). Tested: all 18 dashboard buttons open the right page/form, Refresh, 0 console errors, 1440 + 500 px, no sideways scroll.
- 12 Dec, Phase T round 3 (Talha: "video still, only sound; button should stop sound not pause; play only when on screen"): cover image now fades to the video ~0.15 s after it really starts (was ~4 s, so people heard sound over a still picture). Tapping the middle reel or the button = sound on/off only (a mute/sound icon flashes on the reel); the video never pauses on tap. Plays only while at least ~55% of the reels are on screen; scroll away = video and sound stop and the cover image returns; scroll back = carries on. Middle player is prepared ~900 px before the section so it starts quickly.
- 12 Dec, Phase T round 2 (Talha: "always a video left, middle and right; autoplay with sound"): reels rebuilt as an endless ring (no scroll-snap track; cards placed by transform around a centre). Starts on the middle video of the playlist; always neighbours on both sides; next after the last wraps to the first. Swipe/drag (1 swipe = 1 reel), arrows, dots, keys, trackpad sideways scroll. Sound is ON by default: plays with sound once the visitor has touched the page anywhere; before that browsers only allow muted autoplay, so the button shows "Tap for sound" (pulsing) and the first tap anywhere turns sound on. Also fixed in core/router.js: a same-page re-render (fresh settings / sign-in arriving after load) no longer throws the visitor back to the top; real navigation still starts at the top.
- 12 Dec, Phase T: teaser-reels.js (loaded in index.html). 9:16 cards, scroll-snap + scale by distance, arrows/dots/keys/mouse drag, centre reel autoplays muted (not with reduced motion or data saver), others pause, players kept only for nearby reels, own Sound button, loop by seeking on end. YouTube title/logo cropped (iframe taller than card) and its start icon hidden by keeping the cover image ~4 s then crossfading. Landscape videos cropped to fill. Fallback: one playlist player if the API fails. CSP script-src + https://www.youtube.com (vercel.json and web/_headers). DB: site_config.teaser_video_url = playlist link. Tested local + live, desktop + 375 phone, 0 CSP violations. Known noise: one 404 per landscape video (tall thumbnail check).
- 12 Dec, Phase 2B: login() in adminops.js builds `.login-page` (brand panel + card). NTC-account button (admin-v2 accountLogin) goes into `.acct-slot` as the main green button; username form kept below as second option; show/hide password, Caps Lock hint. CSS "Phase 2B" block; phone stacks with short brand header. Checked 1366 + 375, no sideways scroll.
- 12 Dec, Phase 2: adminops.js panel(): `sections` (9 items, icon paths) replace `groups`; inner tabs = `.page-tabs` in the top bar; last tab per section in localStorage `adm_last`; `window.AdminNav` {sections, open(id)}; Payment page split by `paymentDesk(c, part)` into queue/promos/refunds tabs; account menu (`.acct-row` + `.acct-menu` holds Lock panel + Install). admin-v2.js: search lists tabs ("Refunds · Payments"), KEYS keyed by tab id. CSS "Phase 2" block (shell width only on >960px). Tested all 27 tabs, 0 errors, phone OK. Old adminops backup: scratchpad adminops-before-p2.js.
- 12 Dec, Phase 1: v2-18 migration fixes admin_duplicates (qualified columns). adminops.js: emptyState() helper, Event setup empty state, Overview participants = accounts with a registration, Cyber Pass heading follows price. admin.css: .admin-empty, phone empty-table fix. Tested live in Chrome (desktop + phone), 0 errors. 1.7 still waits for the YouTube link; "Are you sure?" moved to Phase 5.
