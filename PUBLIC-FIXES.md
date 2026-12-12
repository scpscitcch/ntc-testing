# Public site — fix list (checked 12 Dec 2026, nothing built yet)

Status: **ALL BUILT in v2.7.0 (12 Dec 2026)** — see ROADMAP Phase 3B. Waiting for Talha's full list before building.
Checked on the v2 demo (v2.6.0) at phone (375), tablet (768) and desktop (1024 / 1280).
Admin site: not opened, as asked.

## 1. Registration not working (marked)

| # | What happens | Why | Fix when building |
|---|---|---|---|
| R1 | Every event's Register button is greyed out and says "Opens 25 Dec". | The registration opening date is set to 25 Dec 2026, 10:00 AM. Until then the buttons are locked, and the database also refuses every sign-up (only admins can get past it). | Ask Talha: move the opening date earlier on the v2 demo for testing, or add a "test accounts only" switch. |
| R2 | Cyber Pass page: the payment box stays on "Loading payment instructions…" forever, so nobody can buy the pass (and the 4 quizzes need it). | Timing bug from the merge: the box tries to fill itself before v2's page animation has drawn the page. | Start the box after the page is drawn (same hook the other features use). |
| R3 | A university student (Class 13) who tries a non-robotics event gets "University students may join robotics only". | The website text no longer has this rule (Talha decided to keep it removed), but the database still enforces it. | **Done 12 Dec** (Talha said yes): removed from the v2 database (`supabase/v2-13-remove-university-rule.sql`). |
| R4 | Talha's own test account (Class 6) has no guardian phone or consent yet. | Normal: Class 5–12 need them. | No fix: the registration form already asks for both in step 1 and saves them. |

Checked and fine: the form sends exactly the 11 fields the database expects; signed-in students are allowed to save guardian details; the log-in → back to the event → form flow is wired.

## 2. About page — logo hierarchy (Talha's request)

- Now: Ex-Cap, IT Club and Cyber Hub sit in one row and SCPSC drops alone onto a second line (desktop). On phones all four are stacked as equal cards.
- Wanted:
  - Top row: **Ex-Cap** (powers and leads) and **SCPSC** (venue), larger.
  - Second row: **SCPSC IT Club** and **SCPSC Cyber Hub** (organisers, affiliated clubs of Ex-Cap), smaller.
  - The same order on every screen size.
- Also on phones: the small role label ("POWERED BY", "ORGANISED BY", "VENUE") is squeezed against the club name. Give it its own line with space.
- The same 3 + 1 problem shows in the logo strip on the Contact page (phone: three uneven logos, then SCPSC alone) and in the footer. Apply the same 2 + 2 hierarchy there.

## 3. Broken or collapsing items found in the full check

| # | Where | Problem |
|---|---|---|
| B1 | Every page, phone | Two "back to top" buttons at the bottom right: v2's scroll buttons and the team's own one. At the bottom of a page they stack on top of each other and cover the "What's new" button and the developer credit. Keep one. |
| B2 | Every page, phone | The floating scroll buttons cover text and buttons near the right edge (for example the "2 events" label and the "Opens 25 Dec" button on the Events page, rule text on event pages). Make them smaller or give the page bottom padding. |
| B3 | Contact page, phone | Logo strip is uneven (see section 2). |
| B4 | About page, phone | Role label squeezed under the name (see section 2). |
| B5 | Log in page | Comes from the team version: the big condensed "WELCOME BACK" heading, all-caps small links and a flat green button don't match the rest of v2. The fields also run almost to the screen edge on phones. Restyle in the v2 look (layout and steps unchanged). |
| B6 | Event pages | The browser tab says "Events · …" instead of the event's name (e.g. "MLBB · …"). |
| B7 | Tablet, Contact page | The form was 8px too wide. **Already fixed** in v2.6.0. |

Pages with no problems found: Home, Events list, Schedule, Gallery, Developers, Typing Exam, Create account, Privacy, Profile (signed out).

## 4. Do with the build

- Bump the version (v2.7.0) and add every change above to "What's new" in the footer, in plain words, so the team can see what was updated.
- Test at phone, tablet and desktop before pushing.
- Organizer names: still none shown anywhere (checked).
- Leave the event, segment and registration details as a format only; they will change later.

## Questions waiting for Talha

1. Registration opening date on the v2 demo: move it earlier for testing, or keep 25 Dec?
2. ~~Remove the university rule from the database?~~ Yes — done 12 Dec.
3. Any more items from Talha's own check.
