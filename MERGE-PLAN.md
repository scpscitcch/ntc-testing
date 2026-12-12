# Merge plan — team's "ntc-testing" changes into NTC v2

Written 12 Dec 2026 · Owner: Talha Jubair · Status: **decisions answered 12 Dec; waiting for your go-ahead to start M0. No code has changed yet**

- Team repo: `github.com/scpscitcch/ntc-testing` (52 commits, 10–12 Dec, mostly by code3392)
- Team site: https://scpscntc-testing092.vercel.app
- Our site: `t-jubair/ntc-v2` → https://ntc-v2-chi.vercel.app (currently v2.5.0)

## Ground rules for this merge
1. **Read only on the team's side.** Their repo, their Vercel site and their Supabase database (`plwjtngjtkhjqyrhjwqy`) are never touched. We copy ideas and code *into* v2 only.
2. **Nothing of ours is removed silently.** Where their version and ours do the same job, the default is to keep ours and add their missing parts. Any replacement is listed under "Decisions needed".
3. **The v2 hero section stays exactly as it is** (living circuit board, animated title).
4. Database changes run only on the v2 database (`irdffoyzzjhhbbgbyoqn`), after a backup.
5. Every step is tested on phone, tablet and laptop, deployed to the demo, explained, then pushed (same as every phase so far).

---

## What the team changed (full inventory)

Their repo is a fresh copy of the original at the same point our v2 started from (`f6a70e1`, 10 Dec). Everything below is new on their side. Their root folder and `web/` folder are identical copies.

| # | Area | What they built | In v2 already? | Plan |
|---|---|---|---|---|
| T1 | **Green background** | Deep green page colour `#041a0d` and an animated maze image (`maze-bg.svg`) fixed behind every page. Section and footer backgrounds made see-through so it shows. (They also wrote glow orbs and a floating-spores canvas, then switched both off.) | No (v2 is black with a white circuit pattern) | **Take**: every public page except the hero |
| T2 | **Event list** | Removed 6 events from the site: Digital Art Display, Tech Crack, Chrome Dino Run, TV Series Quiz, Valorant, Minecraft. Track descriptions updated to match. Database script closes or deletes 3 of them. | Partly: v2 hides Valorant + Minecraft (not deleted) | Hide all 6 (Decision 1) |
| T3 | **Logo order** | New shared logo list: SCPSC school → Ex-Cap → SCPSC IT Club → Cyber Hub. Adds the **school logo**. Footer cards read Hosted by / Powered by / Organised by. | v2 rule: Ex-Cap always first (your decision, 10 Dec) | Roles as in Decision 2 |
| T4 | **Schedule** | Official 3-day schedule from the PDF (new times, e.g. Day 1 starts 11:00). Sorted by time. Adds a note that overlapping slots run at the same time. Database script replaces the saved schedule. | No | Take; editable from admin (Decision 4) |
| T5 | **Cyber Pass** | New `#cyberpass` page: one ৳250 payment unlocks all 4 quizzes. Student submits a transaction ID; an admin approves it. Quiz cards show "Get Cyber Pass" instead of Register. The server blocks quiz registration without an approved pass. Admin tab for orders and payment instructions. | No (it was on our "bigger gaps" list) | Take, restyled to the v2 look |
| T6 | **Event registration overhaul** | Different fields per event type. Solo: participant name, printed on the gate pass. Team: team name, leader email and phone, teammate **names** (no teammate emails needed). Submission events: drag-and-drop **entry upload** (video up to 200 MB, image up to 15 MB). "Autofill from my profile" button. Guardian consent. Promo / CA code box with an automatic discount. | v2 has the step-by-step wizard (Details → Payment → Confirm) with the old fields | Our wizard + all their fields (Decision 3) |
| T7 | **Gate pass (QR)** | Every approved registration gets a single-use QR entry pass. It shows in the profile and can be downloaded as an image. Admin **QR scanner** (phone camera or uploaded image) confirms entry once and locks the pass. Scan log shows who scanned and when. | No (on our "bigger gaps" list) | Take |
| T8 | **Volunteer form v2 + volunteer pass** | Volunteering limited to SCPSC students, with a simpler form. Approved volunteers get a **Volunteer Gate Pass** (VOL-… ID with QR), downloadable. Admin lookup and duty-roster CSV export. | v2 restyled the old volunteer form only | Take, using our restyled form look |
| T9 | **Campus Ambassador** | New CA codes are CA + 3 digits (CA123); existing codes keep working. Each CA gets a discount (percent or taka) that applies when someone registers with their code. Clearer error messages on the CA form. | No | Take |
| T10 | **Profile page** | Tabs: Events · Passes · Certificates · Alerts · Apply. Loading skeletons. Gate passes and volunteer pass live under Passes. | v2 fixed the "Loading…" bug only (tidy-up was planned for Phase 5) | Take, restyled. Keeps our loading fix |
| T11 | **In-site notifications** | An alerts bell with an unread count. When a new alert arrives (registration approved, etc.) it slides over the menu bar for 2 seconds. Admins can send alerts. | No | Take |
| T12 | **Fast Typing Exam** | `#typing-exam` page: a 2-minute online Speed Typing test. Anyone can preview it; you must log in to take it. One attempt, pasting blocked, WPM and accuracy checked on the server. Admin rankings and reset. Linked from the More menu. | No | Take |
| T13 | **Loading and speed** | Full-screen loader with "Try again" on errors, which never leaves a blank page. Skeleton placeholders. Scripts load in the background. Preconnects. Image sizes set to stop layout jumps. Offline fallback. | v2 has its own boot screen with the NTC logo | Take the behaviour, keep our NTC logo look |
| T14 | **Security** | Admin login locked after 5 wrong tries in 15 minutes. Old single-password admin login switched off. Database permissions re-checked on every sensitive table. Browser security headers (CSP, HSTS, no framing). | Planned as Phase 7.2 (approved) | Take (completes 7.2). Headers are tested so nothing breaks |
| T15 | **Small fixes** | Contact phone defaults to 01711-988862. "Organizers" renamed "Core Members". Map embed fixed. Privacy title uses "1.0". Updated event cover images and photos. Teaser poster image and a teaser-video field in settings. Join card for Club Partner. | Partly (v2 already shows 01711-988862 and "1.0") | Take the missing pieces |
| T16 | **Admin panel additions** | Cyber Pass management, Gate Pass scanner and log, Typing rankings, CA discount editor, volunteer pass lookup, duplicate account finder, institution-name normalizer, duty roster and CA report CSVs. | No | Take, adding new tabs. **Nothing removed.** |

### What we will **not** take (and why)
| Their item | Reason |
|---|---|
| Their hero section, title artwork and header logo image | You asked to keep the v2 hero. The v2 header brand stays. |
| Their countdown | It is a copy of the v2 neon countdown already. |
| Their account sign-up page | Unchanged from the original. v2 already has the new 3-step version. |
| Their "Club Partner" button | It only sends people to the Contact page; no real application exists yet. Our Phase 4 builds the real one. |
| Their registration-open date (15 Dec in code) | Already decided for v2: website launch 15 Dec, registration opens 25 Dec 10:00, closes 25 Jan 23:59. |
| The duplicate root-folder copy of the site | v2 keeps one copy in `web/`, which avoids things drifting apart. |
| Unused glow-orb and spores effects | The team switched them off themselves. |

---

## Merge roadmap (M-phases)

Status key: ⬜ not started · 🟨 in progress · ✅ done · ⏸ waiting on you

### M0 — Safety first ⬜
- [ ] Tag the current v2 as `v2.5.0` so we can return to it at any time
- [ ] Back up the v2 database (schema and data dump) before any SQL runs
- [ ] Keep the team's repo as a read-only reference copy (outside the project)

### M1 — Green background on every public page (hero untouched) ⬜
- [ ] Page colour `#041a0d` plus the team's animated maze image, fixed behind the page
- [ ] Applies to Home (below the hero), Events, Event detail, Schedule, Gallery, About, Contact, sign-up / log-in, Profile, Cyber Pass, Typing exam, legal pages and maintenance. **Not** applied to the admin panel.
- [ ] Re-tune v2 panels (countdown, segments, event cards, footer) so they sit well on green and text stays readable
- [ ] The hero keeps its own circuit background, with a smooth fade into the green below it
- [ ] Reduced-motion users get the still version

### M2 — Content sync ⬜
- [ ] Hide the 6 removed events (hidden, not deleted)
- [ ] Logos: Ex-Cap (Powered by · lead) → IT Club + Cyber Hub (Organised by · affiliated with Ex-Cap) → SCPSC (Venue); add the affiliate line
- [ ] Official 3-day schedule + overlap note, stored in the database so admins can change it
- [ ] Updated event photos and cover images, teaser poster
- [ ] "Core Members" wording, map embed fix, contact-phone default

### M3 — Database upgrades (v2 database only) ⬜
Run in this order, each one checked afterwards. Each file is fixed if it has the `pg_catalog` bugs we found before.
1. `ca-discount-upgrade` → 2. `ca-validation-site-defaults-upgrade` → 3. `cyber-pass-upgrade` → 4. `gate-pass-upgrade` → 5. `registration-overhaul` → 6. `volunteer-gate-pass-upgrade` → 7. `typing-exam-upgrade` → 8. `schedule-pdf-upgrade` → 9. `remove-segments-upgrade`, rewritten to *hide* all 6 events instead of deleting them → 10. `security-hardening` → 11. re-apply our `v2-01` and `v2-02` so our date guard, notify list and hidden-events stay intact.
- [ ] Check after: our "no registering before 25 Dec" guard, hidden events, notify list and admin site settings still work

Note: the `delete` lines in their files only clear a student's own *rejected* registration when they re-register, exactly as the original did. They do not wipe data.

### M4 — Cyber Pass ⬜
- [ ] `#cyberpass` page in the v2 style; quiz cards and the Events page show "Get Cyber Pass"
- [ ] Purchase step (transaction ID + sender number), status shown on the page and in the profile
- [ ] Admin: orders, approve / reject, payment instructions, price

### M5 — Event registration (merged) ⬜
- [ ] Keep the v2 step-by-step wizard and add the team's fields per event type: participant name, team name, leader email and phone, teammate names, guardian consent, entry upload (drag and drop with size and format limits), promo / CA code with live discount, "Autofill from my profile"
- [ ] Uses their new server registration call; our date and hidden-event guards still apply

### M6 — Profile, passes and notifications ⬜
- [ ] Profile tabs: Events · Passes · Certificates · Alerts · Apply (v2 style, phone friendly)
- [ ] Gate pass QR cards with an image download; volunteer pass
- [ ] Alerts bell, unread count and the slide-in alert over the menu bar

### M7 — Volunteer v2 and Campus Ambassador upgrades ⬜
- [ ] SCPSC-only volunteer form (in our restyled form look) + Volunteer Gate Pass
- [ ] CA123-style codes, per-CA discount, clearer CA form errors

### M8 — Fast Typing Exam ⬜
- [ ] `#typing-exam` page in the v2 style, linked from More and the Speed Typing event page
- [ ] Admin rankings and reset

### M9 — Admin additions (nothing removed) ⬜
- [ ] New tabs: Cyber Pass, Gate Pass scanner and log, Typing rankings, CA discounts, volunteer pass lookup, duplicate finder, institution normalizer, extra CSV exports
- [ ] Camera QR scanner tested on a phone

### M10 — Loading, speed and security headers ⬜
- [ ] Loader with "Try again", skeletons, background script loading, image sizes, offline fallback, keeping our NTC logo boot screen
- [ ] Browser security headers added to v2's `vercel.json`, with fonts, the map, YouTube and Supabase checked so nothing is blocked

### M11 — Full check and release ⬜
- [ ] Every page at phone, tablet and laptop size; no sideways scroll; no new console errors
- [ ] Test flow with a test account: sign up → Cyber Pass → register → admin approves → gate pass → scan → typing exam
- [ ] Deploy as **v2.6.0**, update ROADMAP and report

### After the merge — the remaining v2 roadmap (unchanged, re-ordered)
- Offline cash registration (now builds on the team's walk-in + gate-pass tables, with ONLINE / OFFLINE tags, receipt number and collecting admin)
- Phase 4 Club Partner (real application + admin queue; the team only has a placeholder)
- Phase 5 admin redesign (grouped, searchable menu; nothing removed)
- Phase 6 installable app (PWA)
- Phase 7 leftovers: phone → email lookup leak (`resolve_login_email` is still used by the team), contact-form spam protection, phone uniqueness, video teaser
- Phase 8 final QA and handover

---

## Decisions — 12 Dec 2026 (answered)
1. **Events:** hide all 6 (Digital Art Display, Tech Crack, Chrome Dino Run, TV Series Quiz, Valorant, Minecraft). They are hidden, not deleted, so each can come back with one switch. The team's delete script is rewritten to hide instead.
2. **Logos and roles:**
   - **Ex-Cap** = *Powered by*, and also the lead / head of the event, so it stays **first**.
   - **SCPSC IT Club** and **SCPSC Cyber Hub** = *Organised by*. Both are shown as **affiliated clubs of Ex-Cap** (a line on About and in the footer, e.g. "SCPSC IT Club and SCPSC Cyber Hub are affiliated clubs of Ex-Cap").
   - **SCPSC (the school)** = *Venue*; its logo is added.
   - Order everywhere: Ex-Cap → SCPSC IT Club → SCPSC Cyber Hub → SCPSC (Venue).
3. **Event registration:** keep the v2 step-by-step wizard and add every one of the team's new fields and checks.
4. **Schedule:** use the team's new official schedule, but it **will change again**. So it is loaded into the database, not written into the code, and admins edit it from the admin panel (no developer needed). Checking that the admin schedule editor works well is part of M9.

## Suggestions (extra features we could add later)
1. **Email confirmations**: "registration received", "approved", "rejected", "Cyber Pass approved", with the gate pass attached.
2. **Printable admit card (PDF)** with QR, photo and reporting time, for students without smartphones.
3. **Seat counters and waitlist**: "12 seats left" on cards, with automatic waitlisting when an event is full.
4. **"Now happening" live strip** during the 3 days: the current and next slot, with the venue.
5. **Add to calendar** buttons (Google / Apple) for each registered event.
6. **Live results and leaderboard page** that admins fill in during the event, then certificates auto-unlock.
7. **Organizer dashboard**: registrations per day, per event and per school; payment totals; check-in progress.
8. **Team invite link** so a team leader can share one link and teammates confirm their own names.
9. **Duplicate-payment guard** for students: a warning before submitting a transaction ID that was already used (admins already see DUPLICATE TRXID).
10. **Post-event gallery upload** by admins, plus a shareable certificate link.

- 12 Dec 2026: the university-students rule (robotics only) stays removed, as in the team version. Confirmed by Talha.
