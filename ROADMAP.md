# SCPSC National Tech Carnival 1.0 — Upgrade Roadmap (v2)

Owner / head: **Talha Jubair** · Working copy: `Documents/NTC_v2` · Started 10 Dec 2026

## Ground rules (apply to every phase)

1. **The original is never touched.** `github.com/scpscitcch/ntc`, `ntc-jade.vercel.app` and its Supabase database stay exactly as they are. In this folder, pushing to the original is switched off (`upstream` push URL is disabled).
2. All work goes to a **separate copy**: its own GitHub repo, its own Supabase database and its own Vercel demo link.
3. **Nothing is removed or deleted silently.** Anything that removes or replaces existing content, features or files is listed under "Needs your OK" and waits for a yes.
4. **Keep the theme.** The dark background, neon green, fonts and glass style stay. We upgrade them; we don't replace them.
5. **After every phase:** test → check every screen size (phone, tablet, laptop, desktop) → put up a demo link → tell you exactly what changed and where to test it → push to the v2 repo → bump the version.
6. Every phase must work on phones, respect "reduced motion" settings, and produce no console errors.

Status key: ⬜ not started · 🟨 in progress · ✅ done · ⏸ waiting on you

## Where we are (updated 12 Dec 2026)
- Live demo: **v2.7.0** at https://ntc-v2-chi.vercel.app (team version merged in; see MERGE-PLAN.md)
- Done: **v2.7.0 public polish** (12 Dec). Next: admin site (Phase 5) when Talha is ready
- Order agreed: public site first, admin site after
- Event, segment and registration details are a **format only**; real details come later
- Blocked on Talha: first admin account (0.7), payment numbers (7.9)

---

## Phase 0 — Setup and safety 🟨
- [x] 0.1 Local copy with push to the original disabled ✅
- [x] 0.2 Private GitHub repo `t-jubair/ntc-v2` ✅
- [x] 0.3 Supabase project `ntc-v2` (ref `irdffoyzzjhhbbgbyoqn`, Singapore) in the new account; schema → admin → release-auth-upgrade → seed loaded ✅
  - Found and fixed: `pg_catalog.position('@' in q)` is invalid SQL, so the original SQL files fail on a fresh database. Fixed in v2 with the equivalent `strpos`.
  - Auth site URL and redirect list set to the demo address.
- [x] 0.4 v2 `config.js` points at the new database ✅
- [x] 0.5 Vercel project `ntc-v2` → **https://ntc-v2-chi.vercel.app** ✅ (every push to `main` deploys automatically; a root `vercel.json` serves `web/`)
- [x] 0.6 Baseline check: every page matches the original ✅
  - Data difference only: the repo's seed adds 26 events and 38 schedule rows; the live database has 23 events and no saved schedule rows. Code is identical.
- [ ] 0.7 Create the first admin account on the v2 database (you set the password yourself) ⏸

## Phase 1 — Brand, menu bar, global UI (your items 1.2, 1.3, 1.4, 1.5, 1.9, 1.10, 1.11, 1.12)
- [x] 1.1 Event logo = the hero title artwork (decided 10 Dec). Square icons (favicon, app icon, loader) use **"NTC 1.0" in the logo's pixel style** (decided 10 Dec)
- [x] 1.2 Favicon = event logo (all pages, admin included) — *item 3*
- [x] 1.3 Loading screen uses the event logo instead of Cyber Hub — *item 11*
- [x] 1.4 Upgraded menu bar — *item 2*:
  - [x] brand reads **SCPSCNTC 1.0** with the event logo
  - [x] "More" menu: Developers, Verify a certificate, FAQ, Fest protocols, Emergency contact, Privacy policy. Results joins it when the results page exists (Phase 3); Notices is left out because that section hides itself when empty
  - [x] better hover effect, plus a click animation or transition — *item 4*
  - [x] upgraded mobile menu drawer, and the logo stays visible on phones
  - [x] fix "Contact" being cut off at tablet width
- [x] 1.5 Button contrast fix **site-wide** so hover text is always readable — *item 5*
- [x] 1.6 Go-to-top / go-to-bottom buttons on every page — *item 9*
- [x] 1.7 Footer redesign — *item 10*: event name, logo, venue and map link, contact details, every page link, and an "Organized by IT Club + Cyber Hub · Powered by Ex-Cap" logo row
- [x] 1.8 Remove organizer names; show emergency contacts and developers instead — *item 12* (approved)
- [x] 1.9 Developers: add **Talha Jubair (Head)** — approved
- [x] 1.10 Change "2027" in the name to **"1.0"** everywhere (tab titles, headers, forms, admin, privacy). Dates such as "4–6 Feb 2027" stay as they are.
- [x] Extra: the FAQ section was hidden whenever the database had no FAQs, even though the site has 5 built-in answers. Now it always shows (audit item).
- [x] Extra: inner pages had no side margin between ~760px and 1120px wide; content touched the screen edge. Fixed.

## Phase 2 — Home page (your items 1, 1.1, 1.6, 1.7, 1.8)
- [x] 2.1 Animated hero title: glitch/tech effect, moving cursor, lively 3D depth — *item 1*
- [x] 2.2 Animated hero background that isn't fully dark: **living circuit board** with green pulses (decided 10 Dec); the rest of the page background stays — *item 1.1*
- [x] 2.3 Smooth transition from the hero into the next section — *item 8*
- [x] 2.4 Multi-timer countdown — *item 6*:
  - timers: registration opens · registration deadline · event day (all shown)
  - before registration opens → "Registration opens" is the featured timer
  - while registration is open → "Registration deadline" is featured
  - after registration closes → "Event starts" is featured
  - during the event → a live state; afterwards → "Thank you / results"
  - uses server time, so a wrong phone clock can't break it; every timer stays aligned
- [x] 2.5 "Be part of the carnival" with three cards: **Volunteer · Campus Ambassador · Club Partner** — *item 7*
- [x] 2.6 "Our segments" grouped by category; hovering (or tapping on phones) a category shows its segments, each with a **Register** button — *item 7*
- [x] 2.7 More explanation on the home page: new "What is NTC 1.0?" section with key facts (3 days · 8 tracks · events · dates); FAQ now always visible. Prizes are not described yet; waiting for prize details from you
- [x] 2.8 Existing sections kept as they were (How to participate, sponsors, teaser, notices, FAQ, map). Nothing removed
- [x] Extra: **"Notify me" list** on the home page before registration opens (database `notify_signups`; admin RPC `admin_notify_list` ready for the Phase 5 admin screen)
- [x] Extra: the server now refuses online registrations before `registration_opens` and for hidden events (admin/offline entries allowed)
- [x] Extra: Valorant + Minecraft hidden via `events.is_hidden` (not deleted); admin RPC `admin_set_event_hidden` ready for Phase 5
- [x] Extra: **Ex-Cap logo first** in every logo row (decided 10 Dec)
- [x] Database: `supabase/v2-01-dates-notify.sql`, `supabase/v2-02-hidden-events.sql` (applied to the v2 project)

## Phase 3 — Page redesigns (your items 13, 14, 15, 16)
- [x] 3.1 About page fully redesigned (new header, key-dates timeline, host cards with Ex-Cap first, fixed date/venue display, closing call to action) — *item 13*
- [x] 3.2 Event "Learn more" (segment detail) page fully redesigned (breadcrumb, fact tiles, sticky registration card with dates, on-campus note, copy-link, "More in this track") — *item 15*
- [x] 3.3 Account registration page: added a "How it works" panel (steps, real dates, on-campus cash note, help link); the form itself is unchanged — *item 15*
- [x] 3.4 Event registration is now step-by-step (Details → Payment → Confirm, then a success screen); same checks and the same server call; full-screen on phones — *item 15*
- [x] 3.5 Volunteer and CA application forms restyled (bigger fields, full-screen on phones). Club Partner form comes with Phase 4
- [x] 3.6 Contact page fully redesigned (email / emergency phone / venue tiles, map, host logos, form, emergency section) — *item 16*
- [x] 3.7 Maintenance page redesigned (logo, admin message, Ex-Cap-first host row, emergency contact) — *item 14*
- [x] 3.8 Profile page "Loading…" bug fixed (data now loads after the page renders). Layout tidy-up moves to Phase 5 with the offline-registration work

## Phase 3B — Public polish → v2.7.0 ✅ (12 Dec 2026) (found in the 12 Dec check; details in PUBLIC-FIXES.md)
- [x] 3B.1 Cyber Pass payment box stuck on "Loading payment instructions…" (merge timing bug)
- [x] 3B.2 Logo hierarchy: Ex-Cap + SCPSC on top, IT Club + Cyber Hub below on Contact and on the phone footer. **Desktop/tablet footer keeps the original single row** (Talha, 12 Dec)
- [x] 3B.3 One back-to-top control on phones (v2 scroll buttons + team's `#totop` both show)
- [x] 3B.4 Floating scroll buttons cover text and buttons on phones
- [x] 3B.5 Log in page restyled in the v2 look (came from the team version)
- [x] 3B.6 Event pages: browser tab shows the event name
- [x] 3B.7 Forms and pop-ups restyled to match the site: edit profile, Volunteer, Campus Ambassador, Club Partner, and the other profile dialogs
- [x] 3B.8 "What's new" entries for the team; version v2.7.0
- [x] 3B.9 University "robotics only" rule removed from the database too (`supabase/v2-13-remove-university-rule.sql`, 12 Dec)
- [x] 3B.10 Contact form too wide on tablets (fixed in v2.6.0)
- [x] 3B.11 About page order: the event → Ex-Cap → the two clubs → the school; no rule book on About. Fest protocols moved to their own page `#protocols` (More menu), content unchanged
- [x] 3B.12 Admins (rows in `admins`) can register before opening day to test; everyone else still waits for 25 Dec (`supabase/v2-14-…sql`)
- [x] 3B.13 Classes 5–6: Rubik's Cube only (every other event now starts at Class 7); the form says so before opening

## Phase 4 — Club Partner program (new, needed for 2.5)
- [ ] 4.1 Database: Club Partner applications (fields to confirm: club name, institution, your designation, club logo, Facebook page, expected delegation size)
- [ ] 4.2 Apply form in the profile page, with status shown
- [ ] 4.3 Admin queue tab next to Volunteers and CAs (approve, reject, note, export CSV)

## Phase 5 — Admin panel (your item 17)
- [x] 5.1 Full review of every admin tab: all 24 tabs, desktop + phone, using a local practice copy with made-up data (see ADMIN-PLAN.md). A real signed-in check is still worth doing once you can log in.
- [x] 5.2 Admin menu: groups kept, search added (/ or Ctrl+K), tables readable on phones. **Nothing removed.**
- [x] 5.3 NTC logo, title and app icon in admin
- [x] 5.4 Admin bugs fixed (D1–D4 in ADMIN-PLAN.md)

## Phase 6 — Installable web app (PWA)
- [x] 6.1 App manifest and icons (event logo); "Install app" button on Android and iPhone
- [x] 6.2 Works like an app: full screen, splash screen, offline fallback page
- [x] 6.3 Admin console installable as its own app (organizers' phones), with the QR scanner working inside the app
- [x] 6.4 Safe caching: never cache private data; new versions update automatically

## Phase 7 — Security and error fixes (from the 10 Dec audit)
- [x] 7.1 Phone → email lookup limited to 20 tries per 15 min per connection (v2-16). Note: a single lookup still returns the email; full fix needs a server-side login (see MORNING.md)
- [x] 7.2 Admin login lockout already existed (5 fails → 15 min); old single-password login switched off (v2-16, function kept)
- [x] 7.3 Contact form spam: hidden bot trap + limits (5/hour per connection, 3/hour per email, 200/hour overall) (v2-16)
- [x] 7.4 Picture missing after confirming on another device: one-tap "+" on My profile to add it; the sign-up device still adds it automatically
- [x] 7.5 One account per phone number, enforced in the database with a clear message (v2-16)
- [x] 7.6 FAQ section hidden-by-bug fixed (Phase 1 extra)
- [~] 7.7 Placeholder phone replaced: Sajid Hossain real; two sample contacts shown as "Sample" until real ones arrive
- [x] 7.8 Valorant + Minecraft hidden (plus 4 more segments hidden in the merge, 12 Dec). TV Series Quiz: dropped by the team's segment list
- [ ] 7.9 Payment numbers (bKash, Nagad, Rocket), event dates and deadline set in the v2 admin
- [x] 7.10 About school card shows the address instead of repeating the name
- [ ] 7.11 "Per frame" fee and team-size text mismatches — **needs your decision**
- [x] 7.12 Classes 5–6: Rubik's Cube only (decided 12 Dec)
- [x] 7.13 Teaser checked: Facebook share links open Facebook (cannot embed); YouTube/MP4 links play in the page

## Phase 8 — Final QA and handover
- [ ] 8.1 Every page × every screen size check (overlaps, sideways scroll, cut-off text)
- [x] 8.2 Alt text, labels, headings, reduced motion checked on 8 pages; picture upload label added
- [~] 8.3 Home title image 530→223 KB and logo 182→77 KB (WebP, looks identical); more possible
- [ ] 8.4 Full flow test with a test account: sign up → register → admin approves → check-in → result → certificate
- [ ] 8.5 Handover notes: what changed, how to move v2 to the live site when you decide

---

## Bigger gaps
- ~~Online submission upload~~ done in v2.6.0 (merge)
- ~~Participant QR gate pass~~ done in v2.6.0 (merge)
- ~~Cyber Pass~~ done in v2.6.0 (merge); payment box bug in 3B.1
- Email notifications (registration received, approved, rejected) — not built; in-site alerts exist
- Offline (cash) registration by admins — not built (see Decisions)

## Needs your OK (nothing here happens without a yes)
| # | Change | Status |
|---|---|---|
| A | Remove organizer names from About/Contact | ✅ approved (item 12) |
| B | Rename "2027" → "1.0" in the event name | ✅ approved |
| C | Add Talha Jubair (Head) to Developers | ✅ approved |
| D | Delete unused files: `web/npx`, old `web/src/js/admin/admin.js`, duplicate `web/admin.html` (v2 only; verify nothing uses them first) | ✅ approved |
| E | Disable the old single-password admin login | ✅ approved |
| F | Hide Valorant + Minecraft (hidden, not deleted); add TV Series Quiz to the database (closed, Cyber Pass) | ✅ approved |

## Decisions — 10 Dec 2026 (dates and offline registration)
- Website launch: **15 Dec 2026**. Registration opens **25 Dec 2026, 10:00** and closes **25 Jan 2027, 23:59** (Asia/Dhaka). Event: 4–6 Feb 2027.
- From 15 to 25 Dec visitors can browse, create accounts, and join a **"Notify me" list** for registration news.
- **Offline (on-campus, cash) registration** goes through the same flow, done by an admin on the student's behalf:
  - The student gets a full account and an email to set a password, so they can log in for their pass, results and certificates.
  - Cash is marked **paid at once**, with an auto receipt number and the name of the collecting admin.
  - Every registration is tagged **ONLINE** or **OFFLINE**, and admin lists, filters and exports show the tag.
- **Ex-Cap logo always comes first** wherever the three logos appear.

## Decisions — 12 Dec 2026 (classes)
- Participants are **Class 5–12 only. No university** (sign-up has no University option).
- **Rubik's Cube is open to everyone** (Class 5–12). **Class 5–6 can join only Rubik's Cube**; every other event starts at Class 7 or higher.
- The old university rule was removed from the database (v2-13), so nothing university-specific is left to enforce.

## Content needed from you
- Official short descriptions for Ex-Cap, SCPSC IT Club, SCPSC Cyber Hub and SCPSC (About page uses neutral placeholder text)
- First v2 admin account (the v2 database has none yet, so the v2 admin site can't be used)
- Real emergency contacts to replace the two samples
- ~~Emergency contact~~ received: Sajid Hossain, 01711-988862, contact@scpscntc.com
- ~~Registration dates~~ received (see Decisions)
- bKash / Nagad / Rocket numbers (for the v2 demo only, or real ones)
- Your developer card: role text and photo (optional)
- Confirm the Club Partner form fields (4.1)

## Version log
- v2.0.0 — copy of the original at commit `f6a70e1` (10 Dec 2026)
- v2.1.0 — Phase 1: NTC 1.0 icon set, favicon, loading screen, new header + More menu, readable button hovers, scroll buttons, new footer, emergency contact, developers page, "1.0" naming (10 Dec 2026)
- v2.2.0 — Phase 2: living circuit hero, animated title, three-milestone countdown (server-aligned), notify list, What-is-NTC section, three join cards, segment explorer, Ex-Cap first, hidden events (10 Dec 2026)
- v2.3.0 — Phase 3 part 1: About, Event detail, Contact and Maintenance redesigns (10 Dec 2026)
- v2.4.0 — Phase 3 part 2: step-by-step event registration, sign-up side panel, restyled application forms, #my loading fix (10 Dec 2026)
- v2.5.0 — Neon digital countdown with milestone cards, pinned scroll walk-through for "Our segments", redesigned Events page (search, track and quick filters, new cards), step-by-step account sign-up (10 Dec 2026)
- v2.6.0 — Merged the team version (scpscitcch/ntc-testing@668ce84, see MERGE-PLAN.md): green maze background, official schedule, six segments hidden (not deleted), Cyber Pass, Fast Typing Exam, gate passes, profile tabs, live notifications, team registration fields and entry uploads inside the v2 wizard, CA codes, admin additions, loader, security headers (no CSP yet). Also: SCPSC venue logo, footer version line and "What's new", developers hierarchy, sample emergency contacts, organizer names removed (12 Dec 2026)
- v2.7.0 — Public polish: About page order (event → Ex-Cap → clubs → school), Fest protocols page, logo hierarchy (Ex-Cap + SCPSC on top) on Contact and footer, new look for Log in, Edit profile, Volunteer and CA forms, Cyber Pass payment box fix, admin early-test registration, Class 5–6 Rubik's Cube only, university rule removed, one set of phone scroll buttons, event names in tab titles (12 Dec 2026)
- v2.8.0 — Admin console polish (search, logo, phone tables, missing site controls), security hardening (v2-16, CSP), installable app, lighter images (12 Dec 2026)
