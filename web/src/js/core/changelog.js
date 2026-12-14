/* One version history for the whole project: the public footer, "What's new" and the admin panel all read this.
   Add a new entry at the TOP for every release: [version, date, [changes], time (Dhaka, optional)]. */
const CHANGELOG=[
 ["2.17.1","12 Dec 2026",["Every visit, reload and shared link now opens at the top of the page, on phones and computers"],"8:53 PM"],
 ["2.17.0","12 Dec 2026",["Support replies now arrive as designed emails with the NTC 1.0 logo, in light and dark mode, on phones and computers","Each email changes with the topic: its own colour, icon, tips and quick-link buttons","Admin: Preview email in the Support inbox, as a computer or phone, light or dark"],"8:38 PM"],
 ["2.16.1","12 Dec 2026",["Home page venue card: Map, Satellite and Area views, a live carnival countdown, dates, start time, entry, help line, directions and copy address","Admin: Support inbox replies now send by email (Brevo) and SMS (SMSQ)"],"8:16 PM"],
 ["2.16.0","12 Dec 2026",["Message the team from the home page or the Contact page: name, phone, email, topic and your question","Home page: the map and the message box sit side by side","New FAQ page under More with 25 answers and a search; the home page keeps the 6 most asked questions in a new design","Admin: new Support inbox to read messages and reply by email or SMS"],"7:58 PM"],
 ["2.15.0","12 Dec 2026",["Fast Typing Exam: mistakes are checked word by word, like standard typing tests, so one slip costs only that word","Fast Typing Exam: finishing the passage early ends the exam and uses your real time, so fast typists are not held back"],"7:43 PM"],
 ["2.14.0","12 Dec 2026",["Fast Typing Exam: stays closed until an organiser switches it on; admins can test it before","Fast Typing Exam: only people registered for Speed Typing can take it","Fast Typing Exam: mistakes now lower the score, and very low accuracy is not ranked","Registration works again: the competition list is back"],"7:37 PM"],
 ["2.13.0","12 Dec 2026",["Admin: clicking a menu section opens its first page, at the top","Cyber Pass: the page recognises when you are signed in","Register: waits for sign-in to load instead of asking you to log in again","Clearer message when a segment is not set up yet"],"5:39 PM"],
 ["2.12.0","12 Dec 2026",["Admin: \"Hold to…\" buttons now really need a press-and-hold (before, one click was enough)","Admin: \"Are you sure?\" before moving to Trash, rejecting or revoking, bulk approve/reject, imports, school-name changes, refunds, group messages, turning off accounts, giving Super Admin, turning on maintenance and closing registration","Admin: empty tables explain what will appear there, with a shortcut button where useful","Admin: an empty search now says \"Nothing matches\" instead of looking like there is no data"],"4:08 PM"],
 ["2.11.0","12 Dec 2026",["Admin: 12 more pages redesigned inside: forms in labelled cards, two-column layouts, clear empty-page guidance","Admin: Audit log shows what changed (before → after) instead of raw code, with the full data one click away","Admin: role names in plain words (e.g. Finance Admin) and Active/Off tags on accounts","Admin: Notifications shows who will receive the message before you send","Admin: Security has a clear danger card explaining what signing everyone out does"],"3:56 PM"],
 ["2.10.0","12 Dec 2026",["Admin: one tidy heading style on every page, with each page's buttons on the right","Admin: Site controls grouped into sections (Registration & dates, What the public sees, Announcement, Maintenance, Payment details) with a save bar and Discard changes","Admin: top bar shows when the data was last updated","Admin: Page content Add item and Edit work again","Admin: version and update date shown in the panel"],"3:05 PM"],
 ["2.9.0","12 Dec 2026",["Home page video teaser: the YouTube playlist plays as swipeable reels, the middle one plays with sound, and it stops when you scroll away","Admin: new 9-section menu with tabs, page search and waiting-count badges","Admin: new sign-in page","Admin: new dashboard with Needs attention, Quick actions and an event countdown","The page no longer jumps to the top when settings finish loading"],"2:30 PM"],
 ["2.8.0","12 Dec 2026",["Install the site as an app on your phone (footer: Install app); a friendly page when you are offline","Admin console: menu search, NTC logo, tables that read well on phones","Admin site controls: registration opening date, event end and the Notify-me switch, all in Dhaka time","Admins can install the console as its own app, with the QR scanner","Safer sign-in and contact form: limits against bulk lookups and spam","One account per phone number","Missing profile picture? Tap + on My profile to add it","About: the school card shows the address instead of repeating the name","Faster home page: the title image is less than half the size"]],
 ["2.7.0","12 Dec 2026",["About page: the event, then Ex-Cap, the two clubs and the school","Logo order: Ex-Cap and SCPSC on top, the two clubs below (Contact page, and the footer on phones; desktop footer keeps one row)","Fest protocols now have their own page (More menu)","New look for Log in, Edit profile, Volunteer and Campus Ambassador forms","Cyber Pass page: payment details now load","Admins can test event registration before opening day","Participants: Class 5–12 only. Rubik's Cube is open to everyone; Classes 5–6 can join only Rubik's Cube","Phones: one set of scroll buttons, smaller and out of the way","Event pages show the event's name in the browser tab"]],
 ["2.6.0","12 Dec 2026",["Green background across the site","Official 3-day schedule (admins can edit it)","Cyber Pass: one pass for all four quizzes","Fast Typing Exam page","Event registration asks for team details and takes entry uploads","Gate passes, profile tabs and live notifications","SCPSC venue logo; Ex-Cap's affiliated clubs credited","Developers page and version info"]],
 ["2.5.0","10 Dec 2026",["Neon countdown","Scroll walk-through for Our segments","New Events page with search and filters","Step-by-step account sign-up"]],
 ["2.4.0","10 Dec 2026",["Step-by-step event registration","Restyled Volunteer and Campus Ambassador forms"]],
 ["2.3.0","10 Dec 2026",["New About, Event, Contact and Maintenance pages"]],
 ["2.2.0","10 Dec 2026",["Living circuit hero","Three-milestone countdown","Notify-me list"]],
 ["2.1.0","10 Dec 2026",["NTC 1.0 icons, new menu bar and footer"]]
];
const SITE_VERSION=CHANGELOG[0][0],SITE_UPDATED=CHANGELOG[0][1];
window.NTC_VERSION={version:SITE_VERSION,updated:SITE_UPDATED,time:CHANGELOG[0][3]||"",log:CHANGELOG};

/* Detailed notes for the organising team, shown in the admin "What's new" window (System side).
   Same versions as CHANGELOG above, explained in full: what changed, where to find it, and why. */
const TEAM_NOTES={
 "2.17.1":{
  "Pages open at the top":[
   "Fixed: on phones the home page opened partway down, at the \"tracks\" tab section. When that section picked its first tab it also scrolled the whole page to itself. Now only the row of tabs slides sideways; the page stays put.",
   "Fixed: a few seconds after a reload, the browser moved the visitor back to where they had been before. The site now tells the browser not to do that, so a visit, a reload or a shared link (for example the FAQ or an event page) always opens at the top.",
   "Fixed: tapping a menu link while the page was still gliding (for example just after \"Go to bottom\") could leave the new page slightly scrolled down.",
   "Unchanged: the buttons that jump to a spot on a page (event categories, Emergency contacts) still jump there, and Back works as before."
  ]
 },
 "2.17.0":{
  "Reply emails":[
   "Replies sent with \"Send email\" in the Support inbox now arrive as a designed email: the main NTC 1.0 logo at the top, your reply, the person's original question, quick-link buttons, \"Good to know\" tips, event facts (dates, venue, registration deadline, a countdown), directions, \"Did this answer your question?\" buttons, the organiser logos and the footer.",
   "The email changes with the message topic. General (green 💬), Registration (teal 📝), Payment (amber 💳), Competitions (purple 🏆), Cyber Pass (blue 🛡️) and Sponsorship (rose 🤝) each have their own colour, tips and buttons (for example Payment: Check my payment, Fees and payment FAQ, Message the team).",
   "Light and dark mode: it switches to dark colours in apps that support dark mode (Apple Mail, Outlook, Gmail apps follow their own rules). The logo banners are images with their own dark background, so they look the same everywhere.",
   "Phones: buttons become full width and the facts sit two per row (one per row on very small phones). Checked from 300 px wide to desktop, and in real Gmail.",
   "If you start your reply with \"Hi Rahim,\", that line is removed in the email because the big heading already says \"Hi Rahim, we've replied\". SMS replies are unchanged.",
   "The \"Yes, thanks\" / \"I need more help\" buttons open an email to scpscntc@gmail.com with the reference number filled in."
  ],
  "Admin: Preview email":[
   "In a message window, \"Preview email\" (Email tab) shows exactly what will be sent. Switch Computer / Phone and Light / Dark. Nothing is sent from the preview."
  ]
 },
 "2.16.1":{
  "Home page venue card":[
   "The map on the home page (\"Find us, or ask us anything\") is now a venue card: the map on top and the venue details below, still the same height as the message box on computers.",
   "Map, Satellite and Area buttons switch the map view. A badge on the map shows \"Carnival in N days\", then \"Happening now\" and \"NTC 1.0 has ended\", using the dates in Site settings.",
   "Details: venue name and address, Dates, Day 1 start time, Entry (gate pass QR), Help line (tap to call), a reminder to bring the gate pass, and buttons for Get directions, Open in Google Maps and Copy address.",
   "If a Venue map link is set in Site settings, \"Open in Google Maps\" uses it. The Contact page map is unchanged.",
   "Checked on small phones (320 px), phones, phones held sideways, tablets, laptops and wide screens (up to 2560 px)."
  ],
  "Support replies":[
   "SMS replies now send for real through SMSQ from the Support inbox (sender 8809617632318). A test SMS to Talha's number was accepted on 12 Dec. Keep the SMSQ balance topped up (about ৳0.30 per SMS).",
   "Email replies now send for real through Brevo, from \"SCPSC National Tech Carnival\". When people reply to that email, it goes to scpscntc@gmail.com (this changes when the real domain is set up)."
  ]
 },
 "2.16.0":{
  "Message the team (public site)":[
   "A \"Message the team\" box is on the home page (new \"Find us, or ask us anything\" section, beside the Google map) and on the Contact page (beside the map, which now stretches to the same height).",
   "Fields: topic (General, Registration, Payment, Competitions, Cyber Pass, Sponsorship), name, phone, email and the question. A signed-in person's name, phone and email fill in by themselves.",
   "The phone must be a Bangladeshi mobile number (01XXXXXXXXX). After sending, the box shows \"Message sent\" with the email and phone the team will reply to.",
   "The old Contact form's \"Subject\" box was replaced by the topic buttons; the subject is saved as the topic. Spam limits are the same as before (5 per hour per device, 3 per hour per email)."
  ],
  "Admin: Support inbox":[
   "Messages appear as a list with tabs: Needs reply, Replied, Resolved, All, plus search. Open a message to see the conversation in a window.",
   "Reply by Email or SMS. With Brevo / SMSQ connected, \"Send email\" / \"Send SMS\" sends it from the site. Brevo and SMSQ are NOT connected yet (Talha will share the keys), so for now the button offers to open your own email or SMS app with the reply ready. WhatsApp is also there for SMS replies.",
   "Every reply is saved in the conversation with how it was sent, and the message becomes \"Replied\". If the sender has an NTC account, the reply also shows in their profile Alerts.",
   "Status (Open, In progress, Replied, Resolved) and the organizer note are kept, under \"Status and organizer note\" in the window."
  ],
  "FAQ":[
   "New FAQ page (More → FAQ): 25 questions in 8 topics (About the carnival, Registration, Fees and payment, Cyber Pass and quizzes, Fast Typing Exam, On the carnival days, Results and certificates, Volunteers and Campus Ambassadors), with search and topic buttons.",
   "Home page FAQ redesigned: two columns, numbered cards, only the 6 most asked questions, and buttons to \"See all questions\" and \"Ask the team\".",
   "Admin → Website → Page content → FAQ still works: a question with category \"Home\" shows on the home page (instead of the built-in 6); any other category adds it to that topic on the FAQ page (a new category makes a new topic).",
   "The \"FAQs\" switch in Site switches still hides the home FAQ section."
  ]
 },
 "2.15.0":{
  "Fast Typing Exam: fairer scoring (the standard way, as on Monkeytype and 10FastFingers)":[
   "Word by word: each typed word is compared with the same word in the passage. Wrong, missing or extra letters in that word are mistakes. Before, letters were compared by position, so one skipped letter made every later letter wrong and the person could drop below the 85% minimum.",
   "Example: typing \"th cat sat\" for \"the cat sat\" is now 1 mistake (before: almost every letter after it was wrong).",
   "Finishing early: the passages are 619–702 characters, so with a fixed 2 minutes nobody could score above about 62–70 WPM and the fastest typists would tie. Now, finishing the whole passage ends the exam at once and the score uses the real time taken.",
   "Accuracy = correct ÷ (correct + mistakes). The exam page colours letters the same way: green correct, red wrong, wavy underline for letters left out of a finished word.",
   "The admin Typing rankings page explains this under \"Exam switch and judging\"."
  ]
 },
 "2.14.0":{
  "Fast Typing Exam: open switch":[
   "New switch in Admin → Competitions → Typing rankings → \"Exam switch and judging\": \"Exam open to participants\". It is OFF now.",
   "While OFF: participants see \"The exam is not open yet\". Admins (accounts in the admin list) can still take it as an admin test, with a yellow \"Admin test\" note on the page.",
   "While ON: only people registered for Speed Typing can take it. Others see \"Register for Speed Typing first\" with a button.",
   "Turn it ON when the competition starts. Opening asks \"Are you sure?\" first. Anyone already in the middle of the exam can still finish if it is switched off.",
   "Admin test attempts are marked \"Admin test\" in the rankings. Reset them with Reset attempt before the real competition."
  ],
  "Fast Typing Exam: judging":[
   "Mistakes: every wrong character counts as a mistake and is shown per person.",
   "Score = (characters typed ÷ 5 − penalty × mistakes) ÷ minutes. Penalty 1 (default) is the standard net WPM. Admins can change the penalty.",
   "Minimum accuracy (default 85%): results below it are listed as \"Below 85%\" but not ranked. Admins can change it.",
   "Ranking: highest score, then accuracy, then raw speed, then who submitted first. Changing the penalty or minimum re-ranks everyone at once.",
   "Cheating signals for judges, next to each result: times the person left the page, paste attempts, page reloads, and backspaces. Anything suspicious is highlighted in yellow, and a \"Flagged\" count is at the top.",
   "Participants see the same rules on the exam page, and their result shows score, mistakes and whether it is ranked."
  ],
  "Registration":[
   "The competition list (26 segments, 6 of them hidden), the 3-day schedule (31 slots) and the 6 typing passages were copied back from the 12 Dec backup with Talha's OK. They had been cleared by the full data wipe, which is why Register showed an error. No users, registrations or payments were restored.",
   "Checked up to the final \"Slide to confirm\" step without registering: solo paid (Competitive Programming, Rubik's Cube, Startup Pitch, Prompt Challenge), teams (LFR, MLBB team of 5), free (Project Display, Speed Typing), uploads (AI Video asks for the file). Quizzes go through Cyber Pass."
  ]
 },
 "2.13.0":{
  "Fixes":[
   "Admin menu: clicking a section (Payments, Competitions, Applications…) now always opens its FIRST page, at the top. Before, it reopened whichever tab you used last, so it looked like it started \"from the middle\".",
   "Cyber Pass page: the big top button said \"Create account / Log in\" even when you were signed in. It now says \"Buy your Cyber Pass\" and jumps to the payment form. The account box under the instructions also refreshes itself if the page redraws.",
   "Register buttons: if you clicked Register a moment after the page opened, it could wrongly say \"Log in or create an account\" because sign-in was still loading. It now waits for sign-in first.",
   "Register: when a segment is missing from the database, you now get a clear message (\"This segment is not set up in the database yet…\") instead of a technical error.",
   "Events page: the \"Register · admin test\" button's hover text showed raw code instead of the opening date. Fixed."
  ],
  "Found":[
   "The v2 database had NO segments, schedule or typing passages (cleared in the 12 Dec full data wipe), so registration failed. Restored in 2.14.0."
  ],
  "Checked":[
   "All 27 admin pages and all public pages open with zero errors.",
   "Phone: public pages at 390 px and admin at 500 px, no sideways scrolling."
  ]
 },
 "2.12.0":{
  "Admin panel: safety":[
   "The three \"Hold to…\" buttons (revoke all sessions in Admin accounts, revoke all admin sessions in Security, toggle marks lock in Judging) now need a press-and-hold of about 1 second. Before, a single click was enough because the hold code was only loaded on the public site. A short tap shows \"Press and hold the button to confirm\". Keyboard users get an \"Are you sure?\" window instead.",
   "\"Are you sure?\" window before: Move to trash; reject a Cyber Pass order; revoke a certificate; log a refund (shows amount, person, reason); bulk Apply to selected (shows how many, approve or reject); CSV import (shows rows and type); school-name normaliser (shows old → new); sending a notification to a filtered group (shows who); turning an admin account off; giving someone Super Admin; turning maintenance ON or closing registration; saving a Volunteer / CA / registration status as Rejected or Revoked.",
   "Cancel is always the pre-selected button, so pressing Enter by mistake does nothing.",
   "Actions that already asked before (payment reject/waive, bans, page-content delete, typing reset, broadcast to everyone) are unchanged and do not ask twice."
  ],
  "Admin panel: empty pages":[
   "17 empty tables now say what will appear there, e.g. \"No payments waiting\", \"Inbox is clear\", \"Trash is empty\", \"No duplicates found\".",
   "Shortcut buttons on empty pages: Add Club Partner code, Add item (Page content), Check site switches (Volunteers, CAs), Open check-in desk (Walk-ins).",
   "With a search or filter in use, an empty table says \"Nothing matches\" so it does not look like the data is gone."
  ]
 },
 "2.11.0":{
  "Admin panel: 12 pages redesigned inside (nothing removed)":[
   "Audit log: the Change column shows each changed field as old → new (old in red, new in green) plus Added / Changed / Deleted tags; \"Show full data\" opens the complete record.",
   "Admin accounts: form in a labelled card; roles in plain words (\"Finance Admin (payments)\"), saved values unchanged; Active / Off tags.",
   "Security: a \"Sign out every admin\" card that explains what happens.",
   "Judging locks: labelled segment picker, a green \"open\" / amber \"frozen\" status chip, normal-size hold button.",
   "Certificates, Cyber Pass, Duplicates: labelled two-column cards with short hints.",
   "Marks & results: \"Pick a segment to start\" guidance instead of an empty page.",
   "Notifications: \"Who gets it\" and \"Message\" side by side, with a live line saying who will receive it.",
   "Bulk tools: CSV import and bulk review as two clear cards; the loose checkbox is now a \"Select all pending in segment\" switch.",
   "Check-in desk, Volunteers, Participant directory, Teams & bans: tidy search areas; Teams & bans uses person cards with a \"Banned\" tag.",
   "Checked by counting every button, field and dropdown choice on all 27 pages before and after: nothing lost."
  ]
 },
 "2.10.0":{
  "Admin panel":[
   "Version and update time shown at the bottom of the sidebar and on the sign-in page; click it to open this window.",
   "If a newer version goes live while the admin is open, a bar offers \"Reload now\" so nobody works on an old copy.",
   "Every page has the same heading style: title and one-line explanation on the left, the page's buttons on the right.",
   "Website → Site switches and dates: the same 13 switches and 12 fields, grouped into Registration & dates, What the public sees, Announcement, Maintenance, Payment details. A save bar shows \"Unsaved changes\" and has Discard changes. A warning shows while maintenance is on.",
   "Top bar shows \"Updated just now / x min ago\" instead of \"Live data\".",
   "Page titles in the top bar match the menu names (e.g. \"Marks and results\", \"Segment setup\")."
  ],
  "Fixes":[
   "Website → Page content: Add item, Edit and the Team form did not open (old crash). Fixed."
  ]
 },
 "2.9.0":{
  "Public site":[
   "Home page video teaser: the YouTube playlist plays as swipeable reels. It starts on the middle video, always shows one on each side and loops. The middle reel plays with sound after the visitor touches the page (browsers block sound before that, so the button says \"Tap for sound\"). Tapping the reel or the button only turns sound on/off. Video and sound stop when the reels scroll off screen.",
   "The page no longer jumps back to the top when settings or sign-in finish loading."
  ],
  "Admin panel":[
   "New menu: 9 sections (Dashboard, Participants, Payments, Competitions, Applications, Event day, Website, Support inbox, System) with tabs along the top of each page. All 24 old pages still exist.",
   "Page search box at the top of the menu; red badges show how many items are waiting.",
   "Install app and Lock panel moved into the account menu at the bottom of the sidebar.",
   "New sign-in page: \"Continue with my NTC account\" (main) and organizer username/password (second option), Show/Hide password, Caps Lock warning.",
   "New dashboard: greeting, live status chips (registration, volunteer apps, CA apps, results, maintenance warning), countdown to the event, Needs attention (payments, volunteers, CAs, support), Quick actions, 6 clickable numbers, recent registrations. Only shows what your role can open.",
   "The decorative \"6 DIGIT PARTICIPANT ID\" label on the dashboard was replaced by the countdown."
  ],
  "Fixes":[
   "Duplicates page error, Overview participant count, Cyber Pass heading price, empty-state boxes, tables on phones."
  ]
 },
 "2.8.0":{
  "Public site":["Install as an app (footer: Install app) and a friendly offline page","One account per phone number","Add a missing profile picture with + on My profile","Lighter, faster home page title image"],
  "Admin panel":["Menu search, NTC logo, phone-friendly tables","Site controls: registration opening date, event end and Notify-me switch (Dhaka time)","Install the console as its own app with the QR scanner"],
  "Security":["Limits against bulk account lookups and contact-form spam; stricter browser security rules (CSP)"]
 },
 "2.7.0":{
  "Public site":["About page order: the event, Ex-Cap, the two clubs, the school","Logo order: Ex-Cap and SCPSC on top, the two clubs below","Fest protocols page (More menu)","New look for Log in, Edit profile, Volunteer and CA forms","Cyber Pass payment details load","Class 5–12 only; Classes 5–6 only Rubik's Cube","Event names in browser tabs"],
  "Admin panel":["Admins can test registration before opening day (\"Register · admin test\" buttons)"]
 },
 "2.6.0":{
  "Merged from the team's ntc-testing (version 668ce84)":["Green maze background","Official 3-day schedule, editable by admins","Cyber Pass (one pass, four quizzes) with admin orders, price and instructions","Fast Typing Exam with admin rankings","Team details and entry uploads inside the v2 registration steps","Gate passes and the QR scanner, profile tabs, live notifications","CA codes and discounts, volunteer gate passes","Six segments hidden (not deleted): TV Series Quiz, Chrome Dino Run, Digital Art Display, Tech Crack, Valorant, Minecraft","Every admin feature of the team version kept (checked 12 Dec: all 51 database actions, 20 pages, 49 fields present)"],
  "Not merged (Talha, 12 Dec)":["The team's 3 later home-page commits (fix 5.4, 5.6, 5.7) are intentionally not in v2"]
 }
};
window.NTC_VERSION.notes=TEAM_NOTES;
