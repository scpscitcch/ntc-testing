# Admin console: overnight plan (12–13 Dec 2026)

Rule for this whole plan: **nothing is removed or hidden.** Every tab, button, field, role and the organizer username login stay. Changes only add or improve.
Status: [x] done · [~] partly · [ ] not yet · ⏸ waiting for Talha

## How I reviewed it
- I can't sign in (I never type your password), so I built a **local-only practice copy** with made-up data: `admin-preview.html` served from my scratch folder, never committed or deployed.
- I opened all 24 tabs as super admin at desktop (1280) and phone (375) sizes. No JavaScript errors on any tab.

## What exists today (kept as is)
Core: Overview · Participants · Payment queue · Segments & results · Typing Rankings
Applications: Volunteer queue · Campus Ambassadors
Event Day: Gate Pass Scanner · Check-in desk · Walk-in roster · Certificates
Website & Comms: Event setup · Cyber Pass · Site controls · Website CMS · Notifications · Support inbox
Data & System: Bulk tools & backup · Duplicates & institutions · Participant controls & teams · Judging locks · Trash · Security settings · Admin access · Audit log
Roles: super_admin, finance_admin, volunteer_ca_lead, segment_judge, cms_editor, checkin_desk (each sees only its tabs).

## Changes
### A. Look and navigation
- [x] A1 Brand: NTC mark and "NTC 1.0 · Admin console" instead of the plain "C / CARNIVAL"; tab title "Admin · NTC 1.0"
- [x] A2 Menu search box at the top of the menu: type to filter, Enter opens the first match, `/` or Ctrl/⌘+K to jump to it, Esc clears. Groups and counts stay.
- [x] A3 Phones: tables become stacked cards (each value labelled), so nothing is squeezed or needs sideways scrolling
- [x] A4 Phones: top bar already stays pinned (checked; no change needed)

### B. Missing controls (database already supports them)
- [x] B1 Site controls: **Registration opens** date and time (currently 25 Dec 10:00)
- [x] B2 Site controls: **Event end** date and time
- [x] B3 Site controls: **"Notify me" sign-ups open** switch
- [x] B4 Payment instructions becomes a proper multi-line box
- [x] B5 All dates shown and saved in **Dhaka time** (today they follow the device's clock)

### C. Sign-in
- [x] C1 (approved 12 Dec, v2-15 applied) Button and flow built and tested up to the database step. "Sign in with my NTC account" on the admin page, for accounts listed as admins. Needs a database change (`supabase/v2-15-admin-account-login.sql`) that was held for your approval. The organizer username login stays.
- [x] C2 (approved 12 Dec, done) Your account (me.talhajubair@…) added as admin: held for your approval, same step

### D. Bugs found
- [x] D1 Site controls could not change Registration opens, Event end or the Notify-me switch (database supported them; the form did not show them). Added.
- [x] D2 "Payment instructions" was a one-line box (the textarea type fell back to a text input). Fixed for every multi-line field.
- [x] D3 Dates followed the admin's device clock; a phone set to another time zone would save wrong times. Now always Dhaka time.
- [x] D4 An ended session showed a raw database error ("invalid input syntax for type uuid"). Now: "Your admin session ended. Please sign in again."
- [x] D5 Scan for unsafe HTML in the admin code: none found.

### E. After the admin console
- [x] Security fixes from ROADMAP 7.1–7.5 (database v2-16, applied and tested) and a CSP rule (vercel.json; tested on 12 public pages and admin with zero violations)
- [x] Installable app: manifest + icons, service worker (own files only, network first), offline page, "Install app" in the footer and "Install admin app" in the admin menu (iPhone shows Add-to-Home-Screen steps). Admin installs as its own app.
- [ ] Final checks, release, morning notes in `MORNING.md`
