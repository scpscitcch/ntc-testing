const $=s=>document.querySelector(s),open_=()=>window.SITE_CONFIG?.registrations_open===true&&phase()==="open";
const ig='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>';
const fee=f=>f===null?'<span class="bd na">N/A</span>':f===0?'<span class="bd fee">Free</span>':'<span class="bd fee">৳'+f+'</span>';
const team=t=>t==="1"?"Solo":t==="T"?"Team (size to be announced)":t==="5"?"Team of 5":/–/.test(t)?t.replace("–"," to ")+" members":"Team of up to "+t;
const ci=k=>CATS.findIndex(c=>c[0]===k);
const regBtn=(e,card=false)=>{if(e[2]==="pass")return `<a class="btn sm" href="#cyberpass">Get Cyber Pass</a>`;const live=window.EVENT_FLAGS?.[e[0]],isOpen=live?live.is_open:e[4]!==null,regOff=window.SITE_CONFIG?.registrations_open===false,early=!!window.NTC_ADMIN_TEST&&isOpen&&!regOff&&phase()==="pre",disabled=regOff||!isOpen||(!open_()&&!early),reason=regOff?"Registrations are closed":phase()==="pre"?"Opens "+fmtDhaka(when().opens,{day:"numeric",month:"short"}):!open_()?"Registrations are closed":"Registration not open";return `<button class="btn sm" data-reg="${e[0]}"${card?(disabled?` aria-label="Register · ${reason}"`:""):disabled?` aria-label="Register · ${reason}"`:""}${disabled?` disabled title="${reason}"`:""}${early?` title="Admin test: registration opens to everyone on ${fmtDhaka(when().opens,{day:"numeric",month:"short"})}"`:""}>${disabled?reason:early?"Register · admin test":"Register"}</button>`};
const logoLinks=()=>LOGO.map((src,i)=>`<a href="${ORGLINKS[i]}" target="_blank" rel="noopener noreferrer" aria-label="${LOGONAMES[i]}"><img src="${src}" alt="" width="48" height="48" loading="lazy" decoding="async"></a>`).join("");
/* v2.7 logo hierarchy: Ex-Cap + SCPSC (lead and venue) on top, the two affiliated clubs below */
const LOGO_TIERS=()=>{const ix=n=>LOGONAMES.indexOf(n);return[["Ex-Cap","SCPSC"].map(ix).filter(i=>i>=0),["SCPSC IT Club","SCPSC Cyber Hub"].map(ix).filter(i=>i>=0)]};
const tieredLogos=(f,cls)=>LOGO_TIERS().map((t,k)=>`<div class="${cls} ${k?"lt-sub":"lt-top"}">${t.map(f).join("")}</div>`).join("");
const logoBadges=()=>LOGO.map((src,i)=>{const name=LOGONAMES[i],content=`<img src="${src}" alt="" width="48" height="48" loading="lazy" decoding="async"><b>${name}</b>`;return `<a class="host" href="${ORGLINKS[i]}" target="_blank" rel="noopener noreferrer">${content}</a>`}).join("");
const heart=e=>`<button class="heart-pop glass-action" type="button" data-favorite="${e[0]}" aria-label="Save ${e[1]}" aria-pressed="false"><span aria-hidden="true">♡</span></button>`;
const hero=(img,h,p,x="")=>`<div class="hero"><img class="hbg" src="${IMG[img][0]}" alt="" width="1600" height="1000" decoding="async"><div><h1>${h}</h1>${p?`<p>${p}</p>`:""}${x}</div></div>`;
const ART_NO_NAME=new Set(["quiz-marvel-dc"]);
function card(e){const k=ci(e[2]),src=PHOTO[e[0]]?`public/images/events/${PHOTO[e[0]]}.webp`:((IMG[e[6]]||IMG.gm)[0]),isFree=e[4]===0,isSolo=e[3]==="1",isTeam=!isSolo,isOnline=String(e[5]||"").toLowerCase()==="online",q=(e[1]+" "+CATS[k][1]+" "+(isSolo?"solo":"team")+" "+(isFree?"free":"paid")+" "+(e[5]||"")).toLowerCase().replace(/\s+/g,""),more=e[2]==="pass"?"#cyberpass":"#ev-"+e[0],moreLabel=e[2]==="pass"?"Cyber Pass details":"Learn more",showTitle=ART_NO_NAME.has(e[0]);return `<article class="card event-card s${k}" id="c-${e[0]}" data-event-card data-category="${e[2]}" data-free="${isFree?"1":"0"}" data-solo="${isSolo?"1":"0"}" data-team="${isTeam?"1":"0"}" data-online="${isOnline?"1":"0"}" data-q="${q}"><a class="event-banner-link" href="${more}" aria-label="${e[1]}"><img class="bg" src="${src}" alt="" width="800" height="800" loading="lazy" decoding="async"><h3 class="event-title${showTitle?"":" sr-only"}">${e[1]}</h3></a><div class="event-actions">${regBtn(e,true)}<a class="btn o sm" href="${more}">${moreLabel}</a></div></article>`}
/* v2.16: full FAQ (FAQ page under More) and the short list on the home page.
   Organisers can add more in Admin → Website → Page content → FAQ: the category picks the group on the
   FAQ page; category "Home" puts a question on the home page instead of the built-in short list. */
const FAQ_GROUPS=[
 ["About the carnival",[
  ["What is NTC 1.0?","The SCPSC National Tech Carnival 1.0 is a national tech festival for school and college students: programming, robotics, quizzes, gaming, design, displays and more. It is organised by SCPSC IT Club and SCPSC Cyber Hub, powered by Ex-Cap."],
  ["When and where is the Carnival?","4 to 6 February 2027 at Savar Cantonment Public School and College (SCPSC), Savar, Dhaka. The Schedule page shows what happens on each day."],
  ["Who can take part?","Students from Class 5 to Class 12 from schools and colleges across Bangladesh. Rubik's Cube is open to everyone, and students in Classes 5–6 can join Rubik's Cube only. Each event page lists its own class range."],
  ["What do participants get?","An official welcome kit, refreshments and sponsor vouchers. Top performers receive crests, medals, certificates, event t-shirts and category prizes."]]],
 ["Registration",[
  ["When does registration open?","Registration is open now. Create your account, add your photo, then register for your events online."],
  ["How do I register for an event?","Create an account and complete your profile. Open the event from the Events page, press Register, fill in the details (and your team, for team events), pay if the event has a fee, then confirm. Your registration appears in Profile → Events."],
  ["Can I join more than one event?","Yes. Register for each event separately. Check the Schedule so your events do not happen at the same time."],
  ["How do team events work?","The team leader registers the team, gives it a name and adds the other members. Each event page shows how many people a team can have."],
  ["Can I make two accounts?","No. Each phone number can have one account. Use the same account for all your events."]]],
 ["Fees and payment",[
  ["What does it cost?","Fees depend on the event. Project Display, Wall Magazine, Speed Typing and several submission events are free. Every event page shows its fee."],
  ["How do I pay?","Send Money via bKash or Nagad using the details shown when you register. Then enter the transaction ID and your sender number. An organiser verifies it and confirms your registration."],
  ["My payment is not approved yet. What should I do?","Organisers check payments by hand, so it can take a little time. If it is taking long, send us a message from the Contact page with your transaction ID."],
  ["Do Club Partner (CP) codes or Campus Ambassador (CA) codes give a discount?","Yes, if the code is valid. Enter the CP code or CA code in the payment step of registration (for example CA123)."]]],
 ["Cyber Pass and quizzes",[
  ["What is the Cyber Pass?","One payment that gives you entry to all four quiz segments: IT Olympiad, Marvel / DC Quiz, Anime Quiz and Gaming Quiz. The price is shown on the Cyber Pass page."],
  ["How do I get the Cyber Pass?","Open the Cyber Pass page (under More), pay the shown amount and submit your transaction ID once. Your pass becomes active after an organiser approves the payment."]]],
 ["Fast Typing Exam",[
  ["How does the Fast Typing Exam work?","It is an online, 2-minute typing test with one attempt per person. Register for Speed Typing first. The exam opens on competition day when the organisers switch it on."],
  ["How is the typing exam scored?","Each word you type is checked against the passage, and wrong, missing or extra letters are mistakes. Your score is your speed after mistakes. Very low accuracy is not ranked, and finishing the passage early ends the exam with your real time."],
  ["Can I paste or switch tabs?","Pasting is blocked. Leaving the page, paste attempts and reloads are recorded and shown to the judges."]]],
 ["On the carnival days",[
  ["What do I bring to the gate?","Your gate pass QR code from Profile → Passes, on your phone or printed."],
  ["Are there rules on campus?","Yes. Read the Fest protocols page (under More) before you come."],
  ["Who do I call in an emergency?","Use the emergency phone number on the Contact page. It is for urgent help before or during the carnival."]]],
 ["Results and certificates",[
  ["When are results announced?","Results appear on the website when the organisers publish them after judging."],
  ["How can someone check my certificate?","Open \"Verify a certificate\" (under More) and enter the certificate code."]]],
 ["Volunteers and Campus Ambassadors",[
  ["How can I volunteer or become a Campus Ambassador?","Apply from \"Be part of the carnival\" on the home page while applications are open. The organisers review every application."]]]
];
const FAQ_HOME=["Who can take part?","When and where is the Carnival?","How do I register for an event?","What does it cost?","How do I pay?","What is the Cyber Pass?"].map(q=>FAQ_GROUPS.flatMap(g=>g[1]).find(f=>f[0]===q));
const FAQ_DEFAULT=FAQ_HOME;
const faqItem=(q,a,n)=>`<details class="fq"><summary>${n!=null?`<span class="fq-n">${String(n).padStart(2,"0")}</span>`:""}<span class="fq-q">${q}</span><i class="fq-ic" aria-hidden="true"></i></summary><div class="fq-a"><p>${a}</p></div></details>`;
const faqHtml=()=>FAQ_HOME.map((f,i)=>faqItem(f[0],f[1],i+1)).join("");
const faqSlug=t=>String(t).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
/* Message box (Home and Contact). Sends to Admin → Support inbox. */
const MSG_TOPICS=["General","Registration","Payment","Competitions","Cyber Pass","Sponsorship"];
const msgBox=id=>`<form id="${id}" class="msgbox support-form" data-support novalidate>
<div class="msgbox-head"><i class="msgbox-ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16v12H4zM4 7l8 6 8-6"/></svg></i><div><h2>Message the team</h2><p>Ask about registration, payments or events. We reply to your email or phone.</p></div></div>
<fieldset class="msgbox-topics"><legend>Topic</legend>${MSG_TOPICS.map((t,i)=>`<label><input type="radio" name="topic" value="${t}"${i===0?" checked":""}><span>${t}</span></label>`).join("")}</fieldset>
<label class="hp-field" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
<div class="msgbox-grid">
<label class="mb-f"><span>Name</span><input name="name" required maxlength="100" autocomplete="name" placeholder="Your full name"></label>
<label class="mb-f"><span>Phone</span><input name="phone" type="tel" required maxlength="20" autocomplete="tel" inputmode="tel" placeholder="01XXXXXXXXX"></label>
<label class="mb-f mb-wide"><span>Email</span><input name="email" type="email" required maxlength="200" autocomplete="email" placeholder="you@example.com"></label>
<label class="mb-f mb-wide"><span>Your question</span><textarea name="message" required minlength="5" maxlength="4000" rows="4" placeholder="Write your question here…"></textarea><small class="mb-count">0 / 4000</small></label>
</div>
<div class="msgbox-foot"><small>We use these details only to reply. <a href="#privacy">Privacy policy</a></small><button class="btn neon" type="submit">Send message</button></div>
<p class="msgbox-status" role="status" aria-live="polite"></p>
</form>`;
const emergCards=()=>`<div class="emerg-grid">${EMERG.filter(c=>!c.sample).map(c=>`<article class="emerg-card spot"><i class="emerg-ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2 1a11 11 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg></i><div><small>${c.role}</small><h3>${c.name}</h3><a href="tel:${c.phone}">${c.display}</a>${c.email?`<a href="mailto:${c.email}">${c.email}</a>`:""}</div><a class="btn sm" href="tel:${c.phone}">Call now</a></article>`).join("")}</div>`;
const P={};
P.home=()=>`<div class="banner"><canvas class="circuit" aria-hidden="true"></canvas><h1 class="sr-only">SCPSC National Tech Carnival 1.0</h1><div class="ht" aria-hidden="true"><div class="ht-in"><img class="hero-title ht-base" src="public/images/hero-title.webp" alt="" width="960" height="387" decoding="async"><img class="ht-g g1" src="public/images/hero-title.webp" alt="" width="960" height="387" decoding="async"><img class="ht-g g2" src="public/images/hero-title.webp" alt="" width="960" height="387" decoding="async"><i class="ht-shine"></i><i class="ht-ping a1"></i><i class="ht-ping a2"></i><svg class="ht-cursor" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M4 2.5l15.5 9.2-6.6 1.6 3.9 7.3-3 1.6-3.9-7.4L4.5 19.6z" fill="#0a1a0a" stroke="#39ff14" stroke-width="1.6" stroke-linejoin="round"/></svg></div></div><i class="cue" aria-hidden="true"></i><div class="row"><a class="btn neon" href="#events">See all events</a><a class="btn o" href="#about">Learn more</a></div></div>`+
`<section class="sec cd-bg home-cd" id="countdown"><div class="wrap"><div class="cdx"><i class="cdx-c tl" aria-hidden="true"></i><i class="cdx-c tr" aria-hidden="true"></i><i class="cdx-c bl" aria-hidden="true"></i><i class="cdx-c br" aria-hidden="true"></i><div class="clk" id="tiles" role="timer"></div><p class="sr-only" id="cd-sr" aria-live="polite"></p></div><div class="cd-cta" id="cd-cta"></div></div></section>
<section class="sec home-intro"><div class="wrap intro-grid"><div><h2 class="left">A national stage for young builders, coders and creators</h2><p class="lead2">SCPSC National Tech Carnival 1.0 brings secondary and higher secondary students from across Bangladesh to the Savar Cantonment Public School and College campus for three days of competitions, showcases and stage events.</p><p class="muted">Compete solo or with your team across ${CATS.length} tracks, from programming and robotics to design, quizzes and esports, and meet the people building the same things you are.</p><div class="row left"><a class="btn" href="#register">Create your account</a><a class="btn o" href="#about">Read more</a></div></div><div class="intro-stats">${[["3","days on campus"],[CATS.length,"tracks"],[EV.length,"events"],["4–6 Feb","2027"]].map(x=>`<div class="istat spot"><b>${x[0]}</b><span>${x[1]}</span></div>`).join("")}</div></div></section>
<section class="sec"><div class="wrap"><h2>How to participate</h2><div class="steps">${[["Create your account","Sign up on the portal and receive your personal 6-digit Participant ID."],["Choose your segments","Pick solo or team competitions across all 8 tracks and lock your roster."],["Confirm registration","Complete payment or free entry and track approval live from your profile."],["Check in on campus","Bring your student ID and scan your pass at SCPSC Savar on 4–6 Feb 2027."]].map((s,i)=>`<div class="card flat spot"><small class="idx">0${i+1}</small><h3>${s[0]}</h3><p>${s[1]}</p></div>`).join("")}</div></div></section>
<section class="sec"><div class="wrap"><h2>Be part of the carnival</h2><p class="sec-lead">Not competing? There are three more ways to join the team behind NTC 1.0.</p><div class="join3">${[["Volunteer","Help run the carnival on campus across operations, media, tech and hospitality.",(window.SITE_CONFIG||{}).volunteer_apps_open,"M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z","data-account","Open account to apply"],["Campus Ambassador","Represent your school or college and bring your friends to the carnival.",(window.SITE_CONFIG||{}).ca_apps_open,"M12 2l3 6 6 .9-4.5 4.4 1 6.2L12 16.6 6.5 19.5l1-6.2L3 8.9 9 8z","data-account","Open account to apply"],["Club Partner","Bring your school or college club on board as an official partner club.",(window.SITE_CONFIG||{}).club_apps_open!==false,"M4 21V9l8-6 8 6v12M9 21v-6h6v6","data-club-apply","Apply as a club"]].map(c=>`<article class="join-card spot"><i class="join-ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${c[3]}"/></svg></i><h3>${c[0]}</h3><p>${c[1]}</p><button type="button" class="btn ${c[2]?"":"o"}" ${c[4]}>${c[5]}</button></article>`).join("")}</div></div></section>
<section class="sec spx-sec" id="home-sponsors"><div class="wrap"><div class="spx-head"><h2>Previous Sponsors</h2><p class="sec-lead">New sponsors will be announced soon.</p></div><div class="spx-viewport" id="public-sponsors" role="region" aria-label="Previous Sponsors"><div class="spx-track" data-spx-track></div></div></div></section>
<section class="sec" style="padding-top:0"><div class="wrap"><h2>Video teaser</h2><div class="teaser-stage" data-teaser-stage><img class="teaser-poster" src="public/images/teaser-poster.svg" alt="SCPSC National Tech Carnival 1.0 teaser preview" width="1280" height="720" loading="lazy" decoding="async"><button class="btn teaser-play" type="button" data-video-play aria-label="Play event teaser"><span aria-hidden="true">▶</span> Play teaser</button><div class="teaser-player" data-teaser-player hidden></div><a class="teaser-fallback" href="https://www.facebook.com/share/r/1CWLD845Nu/" target="_blank" rel="noopener noreferrer" data-teaser-fallback>Open on Facebook</a></div></div></section>
<section class="sec segx-sec" id="segments" style="padding-top:0;--n:${CATS.length}"><div class="segx-pin"><div class="segx-stage"><div class="wrap"><h2>Our segments</h2><p class="sec-lead">${CATS.length} tracks, ${EV.length} events. Pick a track to see its events.</p><div class="segx-prog" aria-hidden="true"><span class="segx-count"><b>01</b> / ${String(CATS.length).padStart(2,"0")}</span><span class="segx-track"><i></i></span><span class="segx-hint">Scroll ↓</span></div><div class="segx"><div class="segx-tabs" role="tablist" aria-label="Segment tracks">${CATS.map((c,i)=>{const n=EV.filter(e=>e[2]===c[0]).length;return `<button type="button" role="tab" class="segx-tab" id="sx-t${i}" aria-controls="sx-p${i}" aria-selected="${i===0}"${i===0?' aria-current="true"':""} tabindex="${i===0?0:-1}" data-sx="${i}" data-no-busy="1"><span class="segx-ic"><img src="${CIC[i]}" alt="" width="24" height="24" loading="lazy" decoding="async"></span><span class="segx-tt"><b>${c[1]}</b><small>${n} ${n===1?"event":"events"}</small></span></button>`}).join("")}</div><div class="segx-panels">${CATS.map((c,i)=>{const l=EV.filter(e=>e[2]===c[0]);return `<div class="segx-panel" role="tabpanel" id="sx-p${i}" aria-labelledby="sx-t${i}"${i?" hidden":""}><div class="segx-head"><small class="idx">${String(i+1).padStart(2,"0")} / ${String(CATS.length).padStart(2,"0")}</small><h3>${c[1]}</h3><p>${c[2]}</p></div><ul class="segx-list">${l.map((e,j)=>`<li style="--i:${j}"><a class="segx-ev" href="#ev-${e[0]}"><b>${e[1]}</b><span>${team(e[3])} · ${e[4]===0?"Free":e[4]===null?"Fee TBA":"৳"+e[4]}</span></a><div class="segx-act"><a class="btn o sm" href="#ev-${e[0]}">Details</a>${regBtn(e)}</div></li>`).join("")||`<li class="muted">Events for this track will be announced soon.</li>`}</ul><a class="segx-all" href="#events" data-go="cat-${c[0]}">See the full ${c[1]} track →</a></div>`}).join("")}</div></div></div></div></div><div class="wrap segx-cta-wrap"><div class="row segx-cta-row"><a class="btn" href="#events">See all events</a></div></div></section>
<section class="sec" id="notices" style="padding-top:0"><div class="wrap"><h2>Notices &amp; downloads</h2><div id="public-notices" class="notice-list"></div></div></section>
<section class="sec home-faq" id="home-faq"><div class="wrap faq2"><div class="faq2-side"><h2>Questions, answered</h2><p class="sec-lead">The things people ask most. Everything else is on the full FAQ page.</p><div class="faq2-acts"><a class="btn neon" href="#faq">See all questions</a><a class="btn o" href="#home" data-go="reach">Ask the team</a></div></div><div class="faq faq2-list" id="public-faqs">${faqHtml()}</div></div></section>
<section class="sec home-map home-reach" id="reach"><div class="wrap"><div class="reach-head"><h2>Find us, or ask us anything</h2></div><div class="reach-grid">${reachCard()}${msgBox("home-support-form")}</div></div></section>`;
const PI={cal:"M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",pin:"M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",cup:"M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 21h6M10 17h4v4h-4z",bulb:"M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",gift:"M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7S10 3 7.5 3a2 2 0 0 0 0 4M12 7s2-4 4.5-4a2 2 0 0 1 0 4",mail:"M4 6h16v12H4zM4 7l8 6 8-6",phone:"M5 4h4l2 5-2 1a11 11 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",link:"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"};
const carnDates=()=>{const w=when();return fmtDhaka(w.start,{day:"numeric"})+"–"+fmtDhaka(w.end,{day:"numeric",month:"short",year:"numeric"})};
/* v2.16.1: home venue card. Map with Map / Satellite / Area views, live carnival status, venue facts and actions. */
const RX_LL="23.907221,90.2668728",RX_ADDR="Savar Cantonment Public School and College, Savar Cantonment, Savar, Dhaka 1344",RX_SRC={map:`https://www.google.com/maps?q=${RX_LL}&hl=en&z=16&output=embed`,sat:`https://www.google.com/maps?q=${RX_LL}&hl=en&z=17&t=k&output=embed`,area:`https://www.google.com/maps?q=${RX_LL}&hl=en&z=13&output=embed`};
function reachCard(){
 return `<div class="reach-map rx" data-view="map"><div class="rx-frame">${MAPBOX}<div class="rx-top"><span class="rx-live" id="rx-live"><i></i><b>NTC 1.0</b></span><div class="rx-views" role="group" aria-label="Map view"><button type="button" data-rx="map" class="on" aria-pressed="true">Map</button><button type="button" data-rx="sat" aria-pressed="false">Satellite</button><button type="button" data-rx="area" aria-pressed="false">Area</button></div></div></div><div class="rx-acts"><a class="btn neon sm" id="rx-dir" href="https://www.google.com/maps/dir/?api=1&destination=${RX_LL}" target="_blank" rel="noopener noreferrer">Get directions</a><a class="btn o sm" id="rx-open" href="https://maps.google.com/?q=Savar+Cantonment+Public+School+and+College" target="_blank" rel="noopener noreferrer">Open in Google Maps</a><button type="button" class="btn o sm copy-button" data-copy="${RX_ADDR}">Copy address</button></div></div>`;
}
function bindReach(){
 const box=document.querySelector(".rx");if(!box)return;
 const w=when(),now=Date.now(),live=box.querySelector("#rx-live");
 if(live){const day=864e5,left=w.start-now;let txt,st;
  if(now>=w.end){txt="NTC 1.0 has ended";st="over"}else if(now>=w.start){txt="Happening now";st="now"}
  else{const d=Math.ceil(left/day);txt=left<day?"Starts today":d===1?"Starts tomorrow":`Carnival in ${d} days`;st="soon"}
  live.dataset.state=st;live.querySelector("b").textContent=txt}
 const url=(window.PUBLIC_CMS?.site_content||{}).venue_url;if(url&&/^https:\/\//.test(url))box.querySelector("#rx-open")?.setAttribute("href",url);
 if(box.dataset.bound)return;box.dataset.bound="1";
 box.querySelector(".rx-views").addEventListener("click",e=>{const b=e.target.closest("[data-rx]");if(!b||b.classList.contains("on"))return;const v=b.dataset.rx,f=box.querySelector("iframe");
  box.querySelectorAll("[data-rx]").forEach(x=>{x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",String(x===b))});box.dataset.view=v;if(f)f.src=RX_SRC[v]});
}
const ORGX=()=>{const g=l=>LOGOS.find(x=>x.label===l)||{label:l,name:l};return{ex:g("Ex-Cap"),it:g("SCPSC IT Club"),cy:g("SCPSC Cyber Hub"),sc:g("SCPSC")}};
const orgNode=(o,role,text,cls="",extra="")=>`<article class="org-node ${cls}"><div class="org-logo">${o.src?`<img src="${o.src}" alt="${o.alt||o.name||o.label}" width="84" height="84" loading="lazy" decoding="async">`:""}</div><div class="org-body">${role?`<span class="org-role">${role}</span>`:""}<h3>${o.name||o.label}</h3><p>${text}</p>${extra}${o.href?`<a class="org-visit" href="${o.href}" target="_blank" rel="noopener noreferrer">Visit page <span aria-hidden="true">↗</span></a>`:""}</div></article>`;
/* v2.7: fest protocols moved off the About page into their own page (content unchanged) */
P.protocols=()=>`<div class="wrap pg prot-pg"><p class="eyebrow-n">On the carnival days</p><h1>Fest protocols</h1><p class="lead">Rules every participant and visitor follows on the SCPSC campus.</p><ol class="handbook">${PROT.map((x,i)=>`<li class="spot"><small>${String(i+1).padStart(2,"0")}</small><b>${["Reporting time","ID & dress code","Zero tolerance","Campus safety","Conduct","Organizer compliance","Personal belongings","Enforcement"][i]||"Rule "+(i+1)}</b>${x}</li>`).join("")}</ol><p class="prot-help">Questions? <a href="#contact">Contact the team</a>.</p></div>`;
P.about=()=>{const w=when(),f=d=>fmtDhaka(d,{day:"numeric",month:"short",year:"numeric"}),now=nowMs();
const KD=[["Website launch",new Date(DATES.launch),"Browse events, create your account and join the notify list."],["Registration opens",w.opens,"Online registration and on-campus registration (cash) begin."],["Registration closes",w.closes,"Last day to register, online or on campus."],["The carnival",w.start,carnDates()+" on the SCPSC campus."]];
return `<section class="pgh"><img class="pgh-bg" src="public/images/about-team-bg.webp" alt="" width="986" height="642" decoding="async"><div class="pgh-in"><h1>About us</h1><p class="pgh-lead">A national stage where school and college students build, compete and learn together.</p><div class="pgh-chips"><span>${ic(PI.cal)}${carnDates()}</span><span>${ic(PI.pin)}Savar Cantonment, Dhaka</span><span>${ic(PI.cup)}${EV.length} events · ${CATS.length} tracks</span></div></div></section>
<div class="wrap pg ab ab2"><div class="ab-step"><span>01</span><div><h2>SCPSC National Tech Carnival 1.0</h2></div></div><section class="ab-intro"><p class="lead2">SCPSC National Tech Carnival 1.0 is a national inter-institutional science and technology festival hosted by Savar Cantonment Public School and College. It brings secondary and higher secondary students from across Bangladesh onto one platform.</p><div class="intro-stats">${[["3","days"],[String(CATS.length),"segments"],[EV.length,"events"],["4–6 Feb","2027"]].map(x=>`<div class="istat"><b>${x[0]}</b><span>${x[1]}</span></div>`).join("")}</div></section>
<div class="ab-cards"><section class="sx ab-card"><i class="ab-ic">${ic(PI.bulb)}</i><h3>Why it exists</h3><p>Classrooms alone cannot cover everything students want to build, test and explore. Over three days on the SCPSC campus, young programmers, builders, designers, speakers and gamers step outside textbooks to solve real problems, compete fairly and learn from peers across the country.</p></section>
<section class="sx ab-card"><i class="ab-ic">${ic(PI.gift)}</i><h3>What you take home</h3><ul><li>An official welcome kit</li><li>Refreshments and sponsor vouchers</li><li>Crests, medals and certificates for top performers</li><li>Event t-shirts and category prizes</li></ul></section></div>
<section class="ab-dates"><h2 class="rh">Key dates</h2><ol class="kd">${KD.map(([t,d,x])=>`<li${+d<=now?' class="done"':""}><i aria-hidden="true"></i><small>${f(d)}</small><b>${t}</b><span>${x}</span></li>`).join("")}</ol></section>
<section class="ab-orgs" aria-label="Who is behind NTC 1.0">
<div class="ab-step"><span>02</span><div><h2>Ex-Cap</h2></div></div>
${orgNode(ORGX().ex,"","Ex-Cap is the head of NTC 1.0. It powers and leads the carnival, and its two affiliated clubs organise the events under its lead.","org-top")}
<div class="dev-link org-link-line" aria-hidden="true"><i></i></div>
<div class="ab-step"><span>03</span><div><h2>The two clubs</h2></div></div>
<div class="org-tier">${orgNode(ORGX().it,"","SCPSC IT Club is an affiliated club of Ex-Cap and one of the two organisers of NTC 1.0.")}${orgNode(ORGX().cy,"","SCPSC Cyber Hub is an affiliated club of Ex-Cap and one of the two organisers of NTC 1.0.")}</div>
<div class="ab-step"><span>04</span><div><h2>The school</h2></div></div>
${orgNode(ORGX().sc,"","Savar Cantonment Public School and College hosts NTC 1.0 on its campus in Savar Cantonment, Dhaka.","org-venue",`<dl class="ab-dl"><dt>Dates</dt><dd id="public-about-dates"></dd><dt>Address</dt><dd id="public-about-venue"></dd></dl>`)}
</section>
<section class="ab-cta"><div><h2>Ready to take part?</h2><p>Explore the events now, create your account, and register for your segments online.</p></div><div class="row"><a class="btn" href="#events">Explore events</a><a class="btn o" href="#register" data-account>Create your account</a></div></section></div>`};
P.events=()=>{const catCounts=CATS.map((c,i)=>({key:c[0],name:c[1],icon:CIC[i],count:EV.filter(e=>e[2]===c[0]).length})).filter(c=>c.count>0);const total=EV.length;const filterBar=`<div class="evp-bar" id="evp-bar" role="region" aria-label="Filter events"><div class="evp-quick" role="group" aria-label="Quick filters">${[["free","Free"],["solo","Solo"],["team","Team"],["online","Online"]].map(([k,lbl])=>`<button type="button" class="evp-chip sm" data-f-q="${k}" aria-pressed="false">${lbl}</button>`).join("")}</div><div class="evp-chips" role="group" aria-label="Filter by track"><button type="button" class="evp-chip on" data-f-cat="all" aria-pressed="true">All<span>${total}</span></button>${catCounts.map(c=>`<button type="button" class="evp-chip" data-f-cat="${c.key}" aria-pressed="false"><img src="${c.icon}" alt="" width="18" height="18" loading="lazy" decoding="async">${c.name}<span>${c.count}</span></button>`).join("")}</div></div><p class="evp-count" id="evp-count" aria-live="polite">Showing all ${total} events</p>`;return hero("wm","Events","Pick a segment, find your event and get ready to compete.").replace('class="hero"','class="hero ev-hero"')+`<div class="wrap events-page evp">${filterBar}<div class="ev-empty box" id="ev-empty" role="status" aria-live="polite" hidden><p>No events match your filters.</p><button type="button" class="btn o sm" id="ev-reset">Reset filters</button></div>${CATS.map(c=>{const l=EV.filter(e=>e[2]===c[0]);return `<section class="cat" id="cat-${c[0]}" data-event-section="${c[0]}"><h2><span class="ct"><img src="${CIC[ci(c[0])]}" alt="" width="34" height="34" loading="lazy" decoding="async"></span>${c[1]}</h2><p class="muted category-description">${c[2]}</p><div class="grid">${l.map(card).join("")}</div></section>`}).join("")}</div>`};
const ic=d=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${d}"/></svg>`;
P.detail=s=>{const e=EV.find(x=>x[0]===s);if(!e)return P.events();const d=e[7]||{},k=e[2],det=DET[s]||["Details for "+e[1]+" will be announced soon. Check back here for the full description, format and judging criteria.","Follow the organizers' instructions for this segment.|The judges' and organizers' decision is final."],src=PHOTO[s]?`public/images/events/${PHOTO[s]}.webp`:((IMG[e[6]]||IMG.gm)[0]);
const dd={...XTRA[s],...d},money=k==="pass"?"Included with Cyber Pass":d.Fee||(e[4]===0?"Free":e[4]===null?"To be announced":"৳"+e[4]);
const size=e[3]==="1"?"Solo":e[3]==="5"?"Team of 5":e[3]==="1–3"?"Team of 1 to 3":team(e[3]);
const slots=SCH.flatMap(([day,,items])=>items.filter(x=>x[3]===s).map(x=>`${day}, ${x[0]}–${x[1]}`));
const meta=Object.entries(dd).filter(x=>x[0]!=="Fee").concat(slots.length?[["Schedule",slots.join("; ")]]:[]);
const online=k==="subm",rules=[...(dd.Rounds?["Format: "+dd.Rounds+"."]:[]),...det[1].split("|"),...(online?["Submit through the portal before the deadline announced there; late or incomplete entries may not be judged.","The judges' decision is final.",PROT[5],PROT[8]]:["The judges' and organizers' decision is final.",PROT[0],PROT[2],PROT[6],PROT[8]])];
const results=window.SITE_CONFIG?.results_public&&window.EVENT_FLAGS?.[s]?.results_public;
const cat=CATS[ci(k)],sib=EV.filter(x=>x[2]===k&&x[0]!==s),w=when(),ph=phase(),regOff=window.SITE_CONFIG?.registrations_open===false;
const regLine=regOff?"Registrations are closed":ph==="pre"?"Opens "+fmtDhaka(w.opens,{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"}):ph==="open"?"Open until "+fmtDhaka(w.closes,{day:"numeric",month:"short",year:"numeric"}):"Registrations are closed";
return `<div class="evh evh2"><img class="evh-bg" src="${src}" alt="" width="800" height="500" decoding="async"><div class="evh-in"><img class="evh-cover" src="${src}" alt="${e[1]}" decoding="async"><div><nav class="crumbs" aria-label="Breadcrumb"><a class="back" href="#events">← Events</a><span aria-hidden="true">/</span><span>${cat[1]}</span></nav><h1>${e[1]}</h1><p class="evh-meta"><span class="bd">${ic("M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z")}${e[5]||"Mode TBA"}</span><span>${ic("M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0")}${size}</span></p><p class="evh-fee"><small>FEE</small> ${money}</p><div class="evh-btns">${regBtn(e).replace('class="btn sm"','class="btn neon"').replace(">Register</button>",">REGISTER →</button>")}<button type="button" class="btn o" data-rules>RULES ↓</button></div></div></div></div>
<div class="wrap evx"><div class="evx-main"><section class="evs about-ev" id="public-segment-details" data-segment="${s}"><h2>About this event</h2><p class="ae-lead" id="ev-desc">${det[0]}</p><p class="ae-who"><b>Who can join</b>${dd.Groups||"Any registered participant"} · ${size} · ${e[5]||"Mode to be announced"} · ${money}</p><ul id="ev-meta" class="ev-facts">${meta.map(([a,b])=>`<li data-k="${a}"><b>${a}:</b> ${b}</li>`).join("")}</ul></section>
<section class="evs line" id="event-rules"><h2>Rules and regulations</h2><ol>${rules.map(r=>`<li>${r}</li>`).join("")}</ol><div id="ev-book"></div>${results?'<div id="public-results"></div>':''}</section></div>
<aside class="evx-side"><div class="evx-card"><small class="evx-k">Registration</small><b class="evx-st" data-ph="${ph}">${regLine}</b><dl><dt>Fee</dt><dd>${money}</dd><dt>Team</dt><dd>${size}</dd><dt>Mode</dt><dd>${e[5]||"To be announced"}</dd><dt>Track</dt><dd>${cat[1]}</dd></dl>${regBtn(e).replace('class="btn sm"','class="btn neon evx-reg"')}<p class="evx-note">You can also register on campus at the SCPSC registration desk and pay in cash.</p><button type="button" class="btn o sm evx-share" data-share="${s}">${ic(PI.link)} Copy share link</button></div>${sib.length?`<nav class="evx-more" aria-label="More events in ${cat[1]}"><h3>More in ${cat[1]}</h3>${sib.map(x=>`<a href="#ev-${x[0]}"><b>${x[1]}</b><span>${team(x[3])}</span></a>`).join("")}</nav>`:""}</aside></div>`};
P.cyberpass=()=>`<div class="wrap pg cyberpass-page"><div class="cyberpass-hero"><div class="eyebrow">ONE PASS · FOUR QUIZZES</div><h1>Cyber Pass</h1><p class="lead">One purchase gives you access to all four quiz segments at the National Tech Carnival 1.0.</p><div class="cyberpass-price"><strong id="cyberpass-price">৳250</strong><span>One-time payment</span></div><div class="cyberpass-cta"><a class="btn neon" href="#register">Create account / Log in</a><a class="btn o" href="#events">Browse events</a></div></div><section class="cyberpass-panel"><h2>Included with your pass</h2><div class="cyberpass-includes">${[["IT Olympiad","General IT knowledge and digital skills"],["Marvel / DC Quiz","Heroes, villains, films and comics"],["Anime Quiz","Series, characters, studios and iconic moments"],["Gaming Quiz","Games, franchises, consoles and esports"]].map(([n,d])=>`<article><span class="cyberpass-check">✓</span><div><h3>${n}</h3><p>${d}</p></div></article>`).join("")}</div></section><section class="cyberpass-panel cp-pay-panel"><h2>Purchase Cyber Pass</h2><div id="cyberpass-settings" class="cyberpass-paybox" aria-live="polite"></div><div id="cyberpass-account-state"></div><form id="cyberpass-order-form" class="cyberpass-order" novalidate hidden><div class="pay-fields"><label class="field" for="cyberpass-txn"><span>Transaction ID</span><input id="cyberpass-txn" name="txn_id" maxlength="80" autocomplete="off" placeholder="e.g. 9HX7…"></label><label class="field" for="cyberpass-payer"><span>Sender number</span><input id="cyberpass-payer" name="payer_phone" type="tel" maxlength="20" autocomplete="tel" placeholder="01XXXXXXXXX"></label><label class="field" for="cyberpass-promo"><span>Club Partner (CP) code (optional)</span><input id="cyberpass-promo" name="promo_code" maxlength="40" autocomplete="off" placeholder="e.g. CA123"></label></div><button class="btn neon" type="submit">Submit payment</button></form></section></div>`;
P.gallery=()=>`<div class="wrap pg gal-pg"><h1>Gallery</h1><p class="lead">Highlights from past events, Ex-CAP, and SCPSC tech clubs.</p><div class="gal">${GALLERY_SECTIONS.flatMap(sec=>sec.items).map(g=>`<button type="button" class="gi sk" aria-busy="true" data-gal-full="${g.full}" data-gal-alt="${g.alt}" aria-label="View photo: ${g.alt}"><img src="${g.thumb}" alt="${g.alt}" width="${g.w}" height="${g.h}" style="aspect-ratio:${g.w}/${g.h}" loading="lazy" decoding="async"></button>`).join("")}</div></div>`;
const SCH=[
 ["Day 1","Thursday, 4 Feb 2027",[["12:00 PM","1:00 PM","Reporting and opening ceremony",""],["1:00 PM","1:20 PM","Marvel / DC Quiz","quiz-marvel-dc"],["1:25 PM","1:45 PM","Anime Quiz","quiz-anime"],["1:50 PM","2:10 PM","Gaming Quiz","quiz-gaming"],["2:15 PM","2:35 PM","IT Olympiad","it-olympiad"],["2:40 PM","3:20 PM","Speed Typing","speed-typing"],["3:20 PM","3:35 PM","Prayer and refreshment break",""],["3:40 PM","4:30 PM","Rubik’s Cube","rubiks-cube"],["3:40 PM","4:30 PM","Prompt Challenge","prompt-challenge"]]],
 ["Day 2","Friday, 5 Feb 2027",[["8:30 AM","11:00 AM","MLBB","mlbb"],["11:05 AM","12:20 PM","E-Football","e-football"],["1:00 PM","2:30 PM","Namaz and lunch break",""],["2:30 PM","3:50 PM","Clash Royale","clash-royale"]]],
 ["Day 3","Saturday, 6 Feb 2027",[["8:30 AM","10:10 AM","Competitive Programming","cp"],["10:15 AM","11:10 AM","Code Debugging","code-debugging"],["11:15 AM","11:55 AM","Startup Pitch","startup-pitch"],["12:00 PM","12:40 PM","Project Display","project-display"],["12:45 PM","1:25 PM","Wall Magazine","wall-magazine"],["1:30 PM","2:00 PM","Break",""],["2:00 PM","2:30 PM","Result finalization and stage setup",""],["2:30 PM","5:00 PM","Prize giving ceremony & Musical Event",""]]]
];
P.schedule=()=>`<div class="wrap pg"><h1>Event schedule</h1><p class="lead">Three days of competitions, stage sessions, and live updates. Filter by day or search for your segment.</p><div class="sch" id="public-schedule"></div></div>`;
P["typing-exam"]=()=>`<div class="wrap pg typing-page"><h1>Fast Typing Exam</h1><p class="lead">The online Speed Typing test. Anyone can preview the exam below — log in to take the timed test. You get one attempt, the timer starts when you press Start, and your report goes straight to the exam admins.</p><div id="typing-exam-root"><div class="tp-sk-card" aria-busy="true"><div class="sk sk-line" style="width:45%;height:22px"></div><div class="sk sk-line" style="width:85%"></div><div class="sk sk-line" style="width:70%"></div><div class="sk" style="height:120px"></div></div></div></div>`;
P.faq=()=>`<div class="wrap pg faq-pg"><p class="eyebrow-n">Help</p><h1>Frequently asked questions</h1><p class="lead">Everything about taking part in NTC 1.0. Can't find your answer? <a href="#contact">Message the team</a>.</p><div class="faq-search"><input type="search" id="faq-q" placeholder="Search questions, e.g. payment, team, certificate" aria-label="Search the FAQ"></div><nav class="faq-cats" id="faq-cats" aria-label="FAQ topics">${FAQ_GROUPS.map(g=>`<a href="#faq" data-go="faq-${faqSlug(g[0])}">${g[0]}</a>`).join("")}</nav><div id="faq-groups">${FAQ_GROUPS.map(g=>`<section class="faq-group" id="faq-${faqSlug(g[0])}"><h2>${g[0]}</h2><div class="faq">${g[1].map(f=>faqItem(f[0],f[1])).join("")}</div></section>`).join("")}</div><p class="faq-none" id="faq-none" hidden>No question matches. <a href="#contact">Ask the team</a> instead.</p><div class="faq-cta"><div><h2>Still have a question?</h2><p>Send it to the organising team and we will reply by email or phone.</p></div><a class="btn neon" href="#contact">Message the team</a></div></div>`;
P.contact=()=>`<div class="wrap pg ct2 ct3"><h1>Get in touch</h1><p class="lead">Questions about registration, payments, sponsorships, or segments? Reach the organizing team directly.</p><div id="public-contact-details" class="ct-tiles"></div><div class="c2"><div class="ct-mapcol"><div class="contact-map">${MAPBOX}</div><div class="contact-logos ct-tiered">${tieredLogos(i=>`<a href="${ORGLINKS[i]}" target="_blank" rel="noopener noreferrer" title="${LOGONAMES[i]}" aria-label="${LOGONAMES[i]}"><img src="${LOGO[i]}" alt="" width="48" height="48" loading="lazy" decoding="async"><span><small>${LOGOROLES[i]}</small><b>${LOGONAMES[i]}</b></span></a>`,"ct-tier")}</div></div>${msgBox("public-support-form")}</div><section class="contact-emergency" id="emergency"><h2>Emergency contact</h2><p class="lead">For urgent help before or during the carnival.</p>${emergCards()}</section></div>`;
P.developers=()=>{const av=n=>n.split(/\s+/).map(w=>w[0]).slice(0,2).join(""),card=(d,top)=>`<article class="dev-node${top?" dev-top":""} spot"><i class="dev-av" aria-hidden="true">${av(d[0])}</i><div><b class="dev-role">${d[1]}</b><h3>${d[0]}</h3><p class="muted">${d[2]}</p></div></article>`,top=DEVS.filter(d=>d[3]===0),team=DEVS.filter(d=>d[3]!==0);return `<div class="wrap pg devs"><p class="eyebrow-n">Behind the website</p><h1>The NTC Web Team</h1><p class="lead">The people who design, build and run the National Tech Carnival 1.0 website.</p><div class="dev-tree"><div class="dev-tier">${top.map(d=>card(d,1)).join("")}</div><div class="dev-link" aria-hidden="true"><i></i></div><div class="dev-tier dev-tier-2">${team.map(d=>card(d,0)).join("")}</div></div><p class="dev-foot">Website v${SITE_VERSION} · last updated ${SITE_UPDATED}. <button type="button" class="ft-new" data-whatsnew>See what’s new</button></p></div>`};
P.privacy=()=>`<div class="wrap pg pre">${PRIV}</div>`;
const NAV=[["home","Home"],["about","About"],["events","Events"],["schedule","Schedule"],["gallery","Gallery"],["contact","Contact"]];
const NAV_MORE=[["/verify/","Certificate verification","Check a certificate code"],["#cyberpass","Cyber Pass","One pass for all four quizzes"],["#faq","FAQ","All common questions answered"],["#developers","Developers","Who built this site"],["#privacy","Privacy policy","How we handle your data"],["#typing-exam","Fast Typing Exam","Online speed typing test"]];
const FICON={mail:"M4 6h16v12H4zM4 7l8 6 8-6",phone:"M5 4h4l2 5-2 1a11 11 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",pin:"M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",cal:"M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"},fi=k=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${FICON[k]}"/></svg>`,HOSTS=LOGONAMES.map((n,i)=>[LOGOROLES[i],n]);
$("#foot").innerHTML=`<div class="wrap ft"><div class="ft-hosts ft-tiered">${tieredLogos(i=>`<a class="ft-host${i===0?" pw":""}" style="order:${i}" href="${ORGLINKS[i]}" target="_blank" rel="noopener noreferrer"><img src="${LOGO[i]}" alt="" width="44" height="44" loading="lazy" decoding="async"><span><small>${HOSTS[i][0]}</small><b>${HOSTS[i][1]}</b></span></a>`,"ft-tier")}</div><div class="ft-grid"><div class="ft-brand"><a class="ft-logo" href="#home" aria-label="SCPSC National Tech Carnival 1.0 home"><span class="brand-t">SCPSC<b>NTC</b><em>1.0</em></span></a><p>A national inter-institutional science and technology festival for school and college students.</p><p class="ft-meta">${fi("cal")}<span>4–6 February 2027</span></p><a class="ft-meta" href="${VENUE_MAP}" target="_blank" rel="noopener noreferrer">${fi("pin")}<span>Savar Cantonment Public School and College, Savar, Dhaka 1344</span></a></div><nav aria-label="Footer navigation"><h3>Explore</h3>${NAV.map(n=>`<a href="#${n[0]}">${n[1]}</a>`).join("")}</nav><nav aria-label="Participant links"><h3>Participants</h3><a href="#register">Register</a><a href="#login" data-open-login>Log in</a><a href="#my">My profile</a><a href="/verify/">Certificate verification</a><a href="#privacy">Privacy policy</a><a href="#developers">Developers</a></nav><div class="ft-contact"><h3>Contact us</h3><a class="ft-meta" href="mailto:${MAIL}">${fi("mail")}<span>${MAIL}</span></a>${EMERG.slice(0,1).map(c=>`<div class="ft-emerg"><small>${c.role}</small><b>${c.name}</b><a class="ft-meta" href="tel:${c.phone}">${fi("phone")}<span>${c.display}</span></a><a class="ft-meta" href="mailto:${c.email}">${fi("mail")}<span>${c.email}</span></a></div>`).join("")}</div></div><div class="ft-bottom"><span>© 2026 SCPSC National Tech Carnival 1.0</span><span>Powered by Ex-Cap · Organised by SCPSC IT Club &amp; SCPSC Cyber Hub, affiliated clubs of Ex-Cap · Venue: SCPSC</span></div><div class="ft-ver"><span class="ft-build"><i aria-hidden="true"></i>v${SITE_VERSION} · Updated ${SITE_UPDATED}<button type="button" class="ft-new" data-whatsnew>What’s new</button><button type="button" class="ft-new ft-install" data-install-app hidden>Install app</button></span><a class="ft-credit" href="#developers"><span class="ft-credit-av" aria-hidden="true">${DEVS.map(d=>`<i>${d[0].split(/\s+/).map(w=>w[0]).slice(0,2).join("")}</i>`).join("")}</span><span>Crafted by <b>${DEVS[0][0]}</b> &amp; the NTC Web Team</span></a></div></div>`;

function renderPublicCMS(){try{bindReach()}catch{};const cms=window.PUBLIC_CMS||{},site=cms.site_content||{},mk=(tag,props={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==="dataset"&&v){Object.entries(v).forEach(([a,b])=>n.dataset[a]=b)}else if(k==="role"||k.startsWith("aria-")||k.startsWith("data-")){n.setAttribute(k,String(v))}else n[k]=v}n.append(...kids.filter(x=>x!==null&&x!==undefined));return n},safe=url=>/^https:\/\//i.test(url||"")?url:"",organizers=[]/* v2.6: organizer names are never shown, even if saved in the database */;
 const safeImg=url=>{const u=String(url||"").trim();if(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/i.test(u))return u;if(/^https?:\/\//i.test(u)&&!/\.svg([?#]|$)/i.test(u))return u;return""};
 const spHost=document.getElementById("public-sponsors");
 if(spHost){
  const track=spHost.querySelector("[data-spx-track]")||spHost;
  const realSponsors=(cms.sponsors||[]).filter(s=>s&&s.active!==false&&safeImg(s.logo_url));
  const baseItems=realSponsors.length?realSponsors:Array.from({length:8},(_,i)=>({placeholder:true,name:`Sponsor ${i+1}`}));
  const minHalf=Math.max(8,baseItems.length),halfItems=[];
  while(halfItems.length<minHalf)halfItems.push(...baseItems.map((item,idx)=>({item,repeat:halfItems.length+idx>=baseItems.length})));
  const mkItem=({item,repeat},dup)=>item.placeholder
   ?mk("div",{className:"spx-card is-placeholder"+(repeat?" spx-repeat":""),dataset:repeat?{repeat:"1"}:undefined},mk("span",{className:"spx-ph-mark","aria-hidden":"true",textContent:"◇"}),mk("span",{className:"spx-ph-name",textContent:item.name}))
   :mk("div",{className:"spx-card"+(repeat?" spx-repeat":""),title:item.name,dataset:repeat?{repeat:"1"}:undefined},mk("img",{className:"spx-logo",src:safeImg(item.logo_url),alt:dup?"":item.name,decoding:"async"}));
  const groupA=mk("div",{className:"spx-copy"},...halfItems.map(x=>mkItem(x,false)));
  const groupB=mk("div",{className:"spx-copy","aria-hidden":"true"},...halfItems.map(x=>mkItem(x,true)));
  track.style.setProperty("--spx-dur",`${Math.max(22,Math.round(halfItems.length*3.2))}s`);
  track.replaceChildren(groupA,groupB);
  if(!spHost.dataset.spxBound){
   spHost.dataset.spxBound="1";
   let resumeT=0;
   const pauseTouch=()=>{clearTimeout(resumeT);spHost.classList.add("is-paused")};
   const releaseTouch=()=>{clearTimeout(resumeT);resumeT=setTimeout(()=>spHost.classList.remove("is-paused"),1200)};
   spHost.addEventListener("touchstart",pauseTouch,{passive:true});
   spHost.addEventListener("touchend",releaseTouch,{passive:true});
   spHost.addEventListener("touchcancel",releaseTouch,{passive:true});
   spHost.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")pauseTouch()},{passive:true});
   spHost.addEventListener("pointerup",e=>{if(e.pointerType==="touch")releaseTouch()},{passive:true});
   spHost.addEventListener("pointercancel",releaseTouch,{passive:true});
  }
 }
 /* v2.16: CMS FAQs. Category "Home" → home page short list; any other category → that group on the FAQ page. */
 const cmsFaq=(cms.faqs||[]).filter(f=>f&&f.question&&f.active!==false),esc=t=>String(t??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const faq=document.getElementById("public-faqs"),homeRows=cmsFaq.filter(f=>/^home$/i.test(String(f.category||"").trim()));
 if(faq&&homeRows.length)faq.innerHTML=homeRows.map((f,i)=>faqItem(esc(f.question),esc(f.answer),i+1)).join("");
 const groups=document.getElementById("faq-groups");
 if(groups&&!groups.dataset.cms){groups.dataset.cms="1";for(const f of cmsFaq.filter(f=>!/^home$/i.test(String(f.category||"").trim()))){const cat=String(f.category||"").trim()||"More questions",id="faq-"+faqSlug(cat);let sec=document.getElementById(id);if(!sec){groups.insertAdjacentHTML("beforeend",`<section class="faq-group" id="${id}"><h2>${esc(cat)}</h2><div class="faq"></div></section>`);sec=document.getElementById(id);document.getElementById("faq-cats")?.insertAdjacentHTML("beforeend",`<a href="#faq" data-go="${id}">${esc(cat)}</a>`)}sec.querySelector(".faq").insertAdjacentHTML("beforeend",faqItem(esc(f.question),esc(f.answer)))}}
 const notices=document.getElementById("public-notices");if(notices)notices.replaceChildren(...(cms.notices||[]).map(n=>{const card=mk("article",{className:"notice-card"},mk("p",{className:"eyebrow",textContent:n.pinned?"Pinned notice":"Notice"}),mk("h3",{textContent:n.title}),mk("p",{textContent:n.summary}),mk("time",{dateTime:n.publish_at,textContent:new Date(n.publish_at).toLocaleDateString()})),file=safe(n.file_url);if(file)card.append(mk("a",{href:file,target:"_blank",rel:"noopener noreferrer",textContent:"Open rulebook or file"}));return card}));
 notices?.closest("section")?.classList.toggle("none",!cms.notices?.length);
 const schedule=document.getElementById("public-schedule");if(schedule){
  const parseMin=(t,after=null)=>{if(!t)return null;const m=String(t).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i);if(!m)return null;let h=+m[1],min=+m[2],ap=(m[3]||"").toLowerCase();if(ap==="pm"&&h<12)h+=12;else if(ap==="am"&&h===12)h=0;else if(!ap){if(h>=1&&h<=7)h+=12;if(after!==null&&h*60+min<=after&&h<12)h+=12}return h*60+min};
  const fmtTime=(t,after=null)=>{if(!t)return"";const s=String(t).trim();if(/[ap]m/i.test(s))return s.toUpperCase();const mins=parseMin(s,after);if(mins===null)return s;const h24=Math.floor(mins/60),m=mins%60,ap=h24>=12?"PM":"AM",h12=h24%12||12;return `${h12}:${String(m).padStart(2,"0")} ${ap}`};
  const fmtDur=(sa,sb)=>{if(sa===null||sb===null||sb<=sa)return"";const d=sb-sa,h=Math.floor(d/60),m=d%60;return h&&m?`${h}h ${m}m`:h?`${h}h`:`${m}m`};
  const shortDay=d=>{const parts=String(d||"").split("·").map(s=>s.trim());if(parts.length<2)return d;const dt=parts[1].replace(/,\s*20\d{2}$/,"");return `${parts[0]} · ${dt}`};
  const evMap=new Map(EV.map(e=>[e[0],e])),catMap=new Map(CATS.map(c=>[c[0],c[1]]));
  const rawRows=(cms.schedule||[]).length?cms.schedule.filter(x=>x.visible!==false&&!HIDDEN_EVENTS.has(x.event_slug)):SCH.flatMap(([day,date,items])=>items.map(([starts_at,ends_at,title,event_slug],i)=>({id:`${day}-${i}`,day:`${day} · ${date}`,starts_at,ends_at,title,event_slug,status:"upcoming",room:"",visible:true}))).filter(x=>!HIDDEN_EVENTS.has(x.event_slug));
  const dayRank=new Map();rawRows.forEach(x=>{if(!dayRank.has(x.day))dayRank.set(x.day,dayRank.size)});
  const rows=rawRows.map((x,idx)=>{
   const ev=x.event_slug?evMap.get(x.event_slug):null,cat=ev?catMap.get(ev[2]):"",isBreak=/\bbreak\b/i.test(x.title||""),kind=isBreak?"break":x.event_slug?"comp":"stage";
   const sa=parseMin(x.starts_at),sb=parseMin(x.ends_at,sa),durMin=(sa!==null&&sb!==null&&sb>sa)?sb-sa:0;
   return {...x,idx,sa,ev,cat,kind,isBreak,durMin,durLabel:fmtDur(sa,sb),startFmt:fmtTime(x.starts_at),endFmt:fmtTime(x.ends_at,sa)}
  }).sort((a,b)=>(dayRank.get(a.day)-dayRank.get(b.day))||((a.sa??9999)-(b.sa??9999))||a.idx-b.idx);
  const totalSessions=rows.filter(r=>!r.isBreak).length;
  const days=[...new Set(rows.map(r=>r.day))],controls=mk("div",{className:"sch-controls"}),buttons=mk("div",{className:"schedule-tabs","role":"tablist","aria-label":"Schedule days"}),filters=mk("div",{className:"sch-filters"}),typeGroup=mk("div",{className:"sch-type-pills","role":"group","aria-label":"Filter by session type"}),searchInput=mk("input",{type:"search",className:"sch-search",placeholder:"Search event, category, or room...","aria-label":"Search schedule"}),body=mk("div",{className:"schedule-days"});
  filters.append(searchInput,typeGroup);controls.append(buttons,filters);
  let selected="all",kindFilter="all",query="";
  searchInput.addEventListener("input",e=>{query=e.target.value.trim().toLowerCase();drawList()});
  function drawControls(){
   buttons.replaceChildren(
    mk("button",{type:"button",className:"filter-pill "+(selected==="all"?"active":""),role:"tab","aria-selected":String(selected==="all"),onclick:()=>{selected="all";draw()}},"All Days",mk("span",{className:"sch-tab-cnt",textContent:String(totalSessions)})),
    ...days.map(day=>{const cnt=rows.filter(r=>r.day===day&&!r.isBreak).length;return mk("button",{type:"button",className:"filter-pill "+(selected===day?"active":""),role:"tab","aria-selected":String(selected===day),title:day,onclick:()=>{selected=day;draw()}},shortDay(day),mk("span",{className:"sch-tab-cnt",textContent:String(cnt)}))})
   );
   typeGroup.replaceChildren(...[["all","Everything"],["comp","Competitions"],["stage","Stage & General"]].map(([k,lbl])=>mk("button",{type:"button",className:"filter-pill sm "+(kindFilter===k?"active":""),"aria-pressed":String(kindFilter===k),textContent:lbl,onclick:()=>{kindFilter=k;drawControls();drawList()}})));
  }
  function drawList(){
   const groups=selected==="all"?days:[selected],sections=[];
   for(const day of groups){
    const dayRows=rows.filter(x=>{
     if(x.day!==day)return false;
     if(kindFilter!=="all"&&x.kind!==kindFilter)return false;
     if(query){const hay=`${x.title} ${x.cat} ${x.room} ${x.day}`.toLowerCase();if(!hay.includes(query))return false}
     return true;
    }).sort((a,b)=>(a.sa??9999)-(b.sa??9999)||a.idx-b.idx);
    if(!dayRows.length)continue;
    const parts=day.split("·").map(s=>s.trim()),dayTitle=parts[0]||day,dayDate=parts.slice(1).join(" · ");
    const compCount=dayRows.filter(x=>!x.isBreak).length;
    const head=mk("div",{className:"dh"},mk("div",{className:"dh-title"},mk("h3",{textContent:dayTitle}),dayDate?mk("span",{className:"dh-date",textContent:dayDate}):null),mk("span",{className:"dh-count",textContent:`${compCount} ${compCount===1?"session":"sessions"}`}));
    const timeline=mk("div",{className:"sch-timeline"});
    const blocks=[];
    for(const item of dayRows){
     const key=item.startFmt||item.starts_at||"TBA",last=blocks[blocks.length-1];
     if(last&&last.key===key)last.items.push(item);else blocks.push({key,items:[item]});
    }
    for(const blk of blocks){
     const hasLive=blk.items.some(i=>i.status==="live"),allBreak=blk.items.every(i=>i.isBreak);
     const timeCol=mk("div",{className:"sch-time-col"},mk("span",{className:"sch-dot"+(hasLive?" live":allBreak?" muted":"")}),mk("time",{className:"t",textContent:blk.key}));
     const colClass=blk.items.length===2||blk.items.length===4?" is-parallel cols-2":blk.items.length>1?" is-parallel cols-3":"";
     const itemsWrap=mk("div",{className:"sch-items"+colClass});
     if(blk.items.length>1)itemsWrap.append(mk("div",{className:"sch-parallel-note",textContent:`${blk.items.length} concurrent sessions`}));
     for(const x of blk.items){
      const st=(x.status||"upcoming").toLowerCase(),isLive=st==="live";
      const card=mk("article",{className:`sch-item sch-kind-${x.kind}${isLive?" schedule-live":""}`});
      const rangeText=x.endFmt?`${x.startFmt} – ${x.endFmt}`:(x.startFmt||"Time TBA");
      const top=mk("div",{className:"sch-top"},mk("span",{className:"sch-range",textContent:rangeText}));
      if(x.durLabel)top.append(mk("span",{className:"sch-dur",textContent:x.durMin>=180?`Ongoing · ${x.durLabel}`:x.durLabel}));
      if(!x.isBreak){const stLabel=isLive?"Live now":st==="completed"?"Completed":st==="delayed"?"Delayed":"Upcoming";top.append(mk("span",{className:`sch-status sch-status-${st}`,textContent:stLabel}))}
      card.append(top,mk("h4",{className:"sch-item-title",textContent:x.title}));
      if(!x.isBreak){
       const metaRow=mk("div",{className:"sch-meta"},mk("span",{className:`sch-cat sch-cat-${x.kind}`,textContent:x.cat||"Stage & General"}));
       if(x.ev){
        const mode=x.ev[5]||"",size=x.ev[3]==="1"?"Solo":x.ev[3]==="5"?"Team of 5":`Team ${x.ev[3]}`;
        metaRow.append(mk("span",{className:"sch-ev-meta",textContent:[mode,size].filter(Boolean).join(" · ")}));
       }
       card.append(metaRow);
      }
      if(x.room||x.event_slug){
       const foot=mk("div",{className:"sch-foot"});
       if(x.room)foot.append(mk("span",{className:"sch-room",textContent:`Room: ${x.room}`}));
       if(x.event_slug)foot.append(mk("a",{className:"sch-link",href:"#ev-"+encodeURIComponent(x.event_slug),textContent:"View segment →"}));
       card.append(foot);
      }
      itemsWrap.append(card);
     }
     timeline.append(mk("div",{className:"sch-block"+(allBreak?" is-break":"")},timeCol,itemsWrap));
    }
    sections.push(mk("section",{className:"sday box"},head,timeline));
   }
   if(!sections.length){
    body.replaceChildren(mk("div",{className:"box sch-empty"},mk("p",{textContent:"No schedule sessions match your current filter."}),mk("button",{type:"button",className:"btn o sm",textContent:"Reset filters",onclick:()=>{selected="all";kindFilter="all";query="";searchInput.value="";draw()}})));
   }else body.replaceChildren(...sections);
  }
  const scheduledSlugs=new Set(rows.map(r=>r.event_slug).filter(Boolean));
  const tbaList=EV.filter(e=>!scheduledSlugs.has(e[0]));
  const tbaWrap=mk("section",{className:"sday box sch-unscheduled"});
  function drawTba(){
   if(selected!=="all"||kindFilter==="stage"){tbaWrap.hidden=true;return}
   const filtered=tbaList.filter(e=>{
    if(!query)return true;
    const cat=catMap.get(e[2])||"";
    return `${e[1]} ${cat} ${e[5]||""}`.toLowerCase().includes(query);
   });
   if(!filtered.length){tbaWrap.hidden=true;return}
   tbaWrap.hidden=false;
   const head=mk("div",{className:"dh"},mk("div",{className:"dh-title"},mk("h3",{textContent:"Additional Segments"}),mk("span",{className:"dh-date",textContent:"Time / submission window to be announced"})),mk("span",{className:"dh-count",textContent:`${filtered.length} ${filtered.length===1?"segment":"segments"}`}));
   const grid=mk("div",{className:"sch-tba-grid"},...filtered.map(e=>{
    const cat=catMap.get(e[2])||"Competition",mode=e[5]||"Mode TBA",size=e[3]==="1"?"Solo":e[3]==="5"?"Team of 5":`Team ${e[3]}`;
    const note=String(mode).toLowerCase()==="online"?"Online submission (window TBA)":"Schedule time TBA";
    return mk("article",{className:"sch-item sch-kind-comp"},
     mk("div",{className:"sch-top"},mk("span",{className:"sch-range",textContent:note})),
     mk("h4",{className:"sch-item-title",textContent:e[1]}),
     mk("div",{className:"sch-meta"},mk("span",{className:"sch-cat sch-cat-comp",textContent:cat}),mk("span",{className:"sch-ev-meta",textContent:[mode,size].filter(Boolean).join(" · ")})),
     mk("div",{className:"sch-foot"},mk("a",{className:"sch-link",href:"#ev-"+encodeURIComponent(e[0]),textContent:"View segment →"}))
    );
   }));
   tbaWrap.replaceChildren(head,grid);
  }
  function draw(){drawControls();drawList();drawTba()}
  draw();schedule.replaceChildren(controls,body,tbaWrap,mk("p",{className:"sch-note",textContent:"Note: Events listed with overlapping time slots are scheduled to run concurrently. Please check the designated venue or event desk for track-wise arrangements."}));
 }
 const detail=document.getElementById("public-segment-details");if(detail){const d=(cms.segments||[]).find(x=>x.slug===detail.dataset.segment);if(d){if(d.description)document.getElementById("ev-desc").textContent=d.description;const slot=(cms.schedule||[]).find(x=>x.id===d.schedule_slot_id),list=document.getElementById("ev-meta");for(const [k,v] of [["Prize breakdown",d.prize_breakdown],["Room",d.room_number],["Schedule",slot&&[slot.day,slot.starts_at,slot.title,slot.room].filter(Boolean).join(" · ")]]){if(!v)continue;list.querySelector(`[data-k="${k}"]`)?.remove();list.append(mk("li",{"data-k":k},mk("b",{textContent:k+": "}),v))}const rule=safe(d.rulebook_url);if(rule)document.getElementById("ev-book").replaceChildren(mk("a",{className:"btn o",href:rule,target:"_blank",rel:"noopener noreferrer",textContent:"Download rulebook"}))}}
 document.querySelectorAll("#public-team,#public-about-team").forEach(host=>host.replaceChildren(...organizers.map((o,i)=>mk("article",{className:"organizer-card spot"},mk("i",{className:"mono",textContent:String(o.name).split(/\s+/).filter(w=>w&&!/^akm$/i.test(w)).filter((w,j,a)=>j===0||j===a.length-1).map(w=>w[0].toUpperCase()).join("")}),mk("b",{textContent:o.name}),mk("span",{textContent:o.role||"Organizer"})))));
 const venueName=site.venue_name||"Savar Cantonment Public School and College",venueAddress=site.venue_address||"Savar Cantonment Public School and College, Savar, Dhaka",email=site.contact_email||MAIL,date=document.getElementById("public-about-dates"),venue=document.getElementById("public-about-venue");if(date)date.textContent=carnDates();if(venue)venue.textContent=venueAddress.replace(venueName,"").replace(/^[\s,·]+/,"")||venueAddress; /* v2.8: the school card already names the venue; show the address only */
 const contact=document.getElementById("public-contact-details");
 if(contact){
  const tile=(d,k,main,sub,act)=>{const t=mk("div",{className:"ct-tile"});t.insertAdjacentHTML("afterbegin",`<i class="ct-ic">${ic(d)}</i>`);t.append(mk("small",{textContent:k}),main,mk("span",{className:"ct-sub",textContent:sub}));if(act)t.append(act);return t};
  const mapUrl=safe(site.venue_url)||"https://maps.google.com/?q=Savar+Cantonment+Public+School+and+College";
  contact.replaceChildren(
   tile(PI.mail,"Email",mk("a",{href:"mailto:"+email,textContent:email}),"Registration, payments and general questions",mk("button",{type:"button",className:"btn o sm copy-button","data-copy":email,textContent:"Copy"})),
   tile(PI.phone,"Emergency phone",mk("a",{href:"tel:"+EMERG[0].phone,textContent:EMERG[0].display}),EMERG[0].name+" · urgent help only"),
   tile(PI.pin,"Venue",mk("b",{textContent:venueName}),"Savar Cantonment, Savar, Dhaka 1344",mk("a",{className:"btn o sm",href:mapUrl,target:"_blank",rel:"noopener noreferrer",textContent:"Open in Maps"})));
 }
 const aboutTeam=document.getElementById("public-about-team");if(aboutTeam)aboutTeam.prepend(mk("h4",{textContent:"Core Members"}));
}
