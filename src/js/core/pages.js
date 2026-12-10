const $=s=>document.querySelector(s),open_=()=>window.SITE_CONFIG?.registrations_open===true&&(!window.SITE_CONFIG?.registration_deadline||Date.now()<new Date(window.SITE_CONFIG.registration_deadline).getTime());
const ig='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>';
const fee=f=>f===null?'<span class="bd na">N/A</span>':f===0?'<span class="bd fee">Free</span>':'<span class="bd fee">৳'+f+'</span>';
const team=t=>t==="1"?"Solo":t==="T"?"Team (size to be announced)":t==="5"?"Team of 5":/–/.test(t)?t.replace("–"," to ")+" members":"Team of up to "+t;
const ci=k=>CATS.findIndex(c=>c[0]===k);
const regBtn=e=>{const live=window.EVENT_FLAGS?.[e[0]],isOpen=live?live.is_open:e[4]!==null,disabled=!isOpen||!open_(),reason=!open_()?"Registration closed":"Registration not open";return `<button class="btn sm" data-reg="${e[0]}"${disabled?` disabled title="${reason}" aria-label="Register · ${reason}"`:""}>${disabled?reason:"Register"}</button>`};
const logoLinks=()=>LOGOS.map(l=>{const img=`<img src="${l.src}" alt="${l.alt}" width="44" height="44" loading="lazy" onerror="this.remove()">`;return l.href?`<a href="${l.href}" target="_blank" rel="noopener noreferrer" aria-label="${l.label}" title="${l.label}">${img}</a>`:`<span aria-label="${l.label}" title="${l.label}">${img}</span>`}).join("");
const logoBadges=()=>LOGOS.map(l=>{const content=`<img src="${l.src}" alt="${l.alt}" width="80" height="80" loading="lazy" onerror="this.remove()"><span><b>${l.label}</b></span>`;return l.href?`<a class="host" href="${l.href}" target="_blank" rel="noopener noreferrer">${content}</a>`:`<span class="host">${content}</span>`}).join("");
const heart=e=>`<button class="heart-pop glass-action" type="button" data-favorite="${e[0]}" aria-label="Save ${e[1]}" aria-pressed="false"><span aria-hidden="true">♡</span></button>`;
const hero=(img,h,p,x="")=>`<div class="hero"><img class="hbg" src="${IMG[img][0]}" alt=""><div><h1>${h}</h1>${p?`<p>${p}</p>`:""}${x}</div></div>`;
function card(e){const k=ci(e[2]);return `<article class="card event-card s${k}" id="c-${e[0]}" data-event-card data-category="${e[2]}"><img class="bg" src="${IMG[e[6]][0]}" alt="" width="800" height="500" loading="lazy"><div class="gl event-gl"><span class="ct"><img src="${CIC[k]}" alt="${CATS[k][1]}" width="36" height="36" loading="lazy"></span><h3>${e[1]}</h3><div class="event-actions">${regBtn(e)}<a class="btn o sm" href="#ev-${e[0]}">Learn more</a></div></div></article>`}
const STRIP=()=>`<div class="strip">${CATS.map((c,i)=>`<button data-cat="${c[0]}" title="${c[1]}" aria-label="${c[1]}"><img src="${CIC[i]}" alt="" width="40" height="40"></button>`).join("")}<span class="tip" aria-hidden="true"></span></div>`;
const FAQ_DEFAULT=[["Who can take part?","Secondary and higher secondary students from schools and colleges across Bangladesh. Each event page lists its own groups."],["When and where is the Carnival?","4 to 6 February 2027 at Savar Cantonment Public School and College (SCPSC), Savar, Dhaka."],["When does registration open?","Registration is open now! Create your account, upload your photo, and register for your events online."],["What does it cost?","Fees depend on the event. Project Display, Wall Magazine, Speed Typing and several submission events are free. Every event page shows its fee."],["What do participants get?","An official welcome kit, refreshments and sponsor vouchers. Top performers receive crests, medals, certificates, event t-shirts and category prizes."]],faqHtml=()=>FAQ_DEFAULT.map(f=>`<details><summary>${f[0]}</summary><p>${f[1]}</p></details>`).join("");
const P={};
P.home=()=>`<div class="banner"><span class="banner-grid" aria-hidden="true"></span><span class="banner-orb" aria-hidden="true"></span><h1 class="sr-only">SCPSC NATIONAL TECH CARNIVAL 1.0</h1><img class="hero-title" src="public/images/hero-title.webp" alt="" width="874" height="353"><i class="cue" aria-hidden="true"></i><div class="row"><a class="btn neon" href="#events">See all events</a><a class="btn o" href="#about">Learn more</a></div></div>`+
`<section class="sec cd-bg"><div class="wrap"><h2>Where the future connects</h2><p class="cdmsg" id="cdm"></p><div class="tiles" id="tiles"></div></div></section>
<section class="sec"><div class="wrap"><h2>How to participate</h2><div class="steps">${[["Create your account","Sign up on the portal and receive your personal 6-digit Participant ID."],["Choose your segments","Pick solo or team competitions across all 8 tracks and lock your roster."],["Confirm registration","Complete payment or free entry and track approval live from your profile."],["Check in on campus","Bring your student ID and scan your pass at SCPSC Savar on 4–6 Feb 2027."]].map((s,i)=>`<div class="card flat spot"><small class="idx">0${i+1}</small><h3>${s[0]}</h3><p>${s[1]}</p></div>`).join("")}</div></div></section>
<section class="sec"><div class="wrap"><h2>Be part of the carnival</h2><div class="steps two">${[["Volunteer","Help run the carnival on campus: operations, media, tech and hospitality.",(window.SITE_CONFIG||{}).volunteer_apps_open],["Campus Ambassador","Represent your school or college, get your referral code and climb the leaderboard.",(window.SITE_CONFIG||{}).ca_apps_open]].map(c=>`<div class="card flat spot"><small class="idx">${c[2]?"APPLICATIONS OPEN":"OPENING SOON"}</small><h3>${c[0]}</h3><p>${c[1]}</p><button type="button" class="btn neon" data-account>Open account to apply</button></div>`).join("")}</div></div></section>
<section class="sec"><div class="wrap"><h2>Partners and sponsors</h2><div id="public-sponsors" class="sponsor-grid"></div></div></section>
<section class="sec" style="padding-top:0"><div class="wrap"><h2>Video teaser</h2><div class="teaser-stage" data-teaser-stage><img class="teaser-poster" src="public/images/teaser-poster.svg" alt="SCPSC NATIONAL TECH CARNIVAL 1.0 teaser preview" width="1280" height="720" loading="lazy"><button class="btn teaser-play" type="button" data-video-play aria-label="Play event teaser"><span aria-hidden="true">▶</span> Play teaser</button><div class="teaser-player" data-teaser-player hidden></div><a class="teaser-fallback" href="https://www.facebook.com/share/r/1CWLD845Nu/" target="_blank" rel="noopener noreferrer" data-teaser-fallback>Open on Facebook</a></div></div></section>
<section class="sec" style="padding-top:0"><div class="wrap"><h2>Our segments</h2><div class="bseg">${CATS.map((c,i)=>{const n=EV.filter(e=>e[2]===c[0]).length;return `<a class="card flat spot s${i}" href="#events" data-go="cat-${c[0]}"><small class="idx">0${i+1}</small><span class="ct"><img src="${CIC[i]}" alt="" width="34" height="34" loading="lazy"></span><span class="category-count">${n} ${n===1?"event":"events"}</span><h3>${c[1]}</h3><p class="muted" style="margin:0">${c[2]}</p></a>`}).join("")}</div><div class="row" style="margin-top:28px"><a class="btn" href="#events">See all events</a></div></div></section>
<section class="sec" style="padding-top:0"><div class="wrap"><h2>Notices &amp; downloads</h2><div id="public-notices" class="notice-list"></div></div></section>
<section class="sec" style="padding-top:0"><div class="wrap"><h2>FAQ</h2><div class="faq" id="public-faqs">${faqHtml()}</div></div></section>
<section class="sec home-map"><div class="wrap map-wrap">${MAPBOX}</div></section>`;
P.about=()=>`<div class="hero bl"><img class="hbg" src="public/images/about-team-bg.jpg" alt=""><div><h1>ABOUT US</h1></div></div><div class="wrap ab"><p class="lead2">SCPSC NATIONAL TECH CARNIVAL 1.0 is a national inter-institutional science and technology festival hosted by Savar Cantonment Public School and College. It brings secondary and higher secondary students from across Bangladesh onto one platform.</p>
<div class="stats">${[["3","days"],["8","segments"],[EV.length,"events"],["4–6 Feb","2027"]].map(x=>`<div class="st"><b>${x[0]}</b><span>${x[1]}</span></div>`).join("")}</div>
<div class="cols2"><section class="sx"><h3>Why it exists</h3><p>Classrooms alone cannot cover everything students want to build, test and explore. Over three days on the SCPSC campus, young programmers, builders, designers, speakers and gamers step outside textbooks to solve real problems, compete fairly and learn from peers across the country.</p></section>
<section class="sx"><h3>What you take home</h3><ul><li>An official welcome kit</li><li>Refreshments and sponsor vouchers</li><li>Crests, medals and certificates for top performers</li><li>Event t-shirts and category prizes</li></ul></section></div>
<section class="sx"><h3>Hosted by</h3><div class="hosts">${logoBadges()}</div><dl><dt>Dates</dt><dd id="public-about-dates"></dd><dt>Venue</dt><dd id="public-about-venue"></dd></dl><div id="public-about-team"></div></section>
<h2 class="rh">Fest protocols</h2><ol class="handbook">${PROT.map((x,i)=>`<li class="spot"><small>${String(i+1).padStart(2,"0")}</small><b>${["Reporting time","Guardians","ID & dress code","Zero tolerance","Campus safety","Conduct","Organizer compliance","Personal belongings","Enforcement"][i]}</b>${x}</li>`).join("")}</ol></div>`;
P.events=()=>hero("wm","Events","Pick a segment, find your event and get ready to compete.").replace('class="hero"','class="hero ev-hero"')+
`<div class="wrap events-page">${STRIP()}${CATS.map(c=>{const l=EV.filter(e=>e[2]===c[0]);return `<section class="cat" id="cat-${c[0]}" data-event-section="${c[0]}"><h2><span class="ct"><img src="${CIC[ci(c[0])]}" alt=""></span>${c[1]}</h2><p class="muted category-description">${c[2]}</p><div class="grid">${l.map(card).join("")}</div></section>`}).join("")}</div>`;
const ic=d=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${d}"/></svg>`;
P.detail=s=>{const e=EV.find(x=>x[0]===s);if(!e)return P.events();const d=e[7]||{},k=e[2],src=PHOTO[s]?`public/images/events/${PHOTO[s]}.jpg`:IMG[e[6]][0];
const dd={...XTRA[s],...d},money=k==="pass"?"Included with Cyber Pass":d.Fee||(e[4]===0?"Free":e[4]===null?"To be announced":"৳"+e[4]);
const size=e[3]==="1"?"Solo":e[3]==="5"?"Team of 5":e[3]==="1–3"?"Team of 1 to 3":team(e[3]);
const slots=SCH.flatMap(([day,,items])=>items.filter(x=>x[3]===s).map(x=>`${day}, ${x[0]}–${x[1]}`));
const meta=Object.entries(dd).filter(x=>x[0]!=="Fee").concat(slots.length?[["Schedule",slots.join("; ")]]:[]);
const online=k==="subm",rules=[...(dd.Rounds?["Format: "+dd.Rounds+"."]:[]),...DET[s][1].split("|"),...(online?["Submit through the portal before the deadline announced there; late or incomplete entries may not be judged.","The judges' decision is final.",PROT[5],PROT[8]]:["The judges' and organizers' decision is final.",PROT[0],PROT[2],PROT[6],PROT[8]])];
const results=window.SITE_CONFIG?.results_public&&window.EVENT_FLAGS?.[s]?.results_public;
return `<div class="evh"><img class="evh-bg" src="${src}" alt=""><div class="evh-in"><img class="evh-cover" src="${src}" alt="${e[1]}"><div><a class="back" href="#events">← Back</a><h1>${e[1]}</h1><p class="evh-meta"><span class="bd">${ic("M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z")}${e[5]||"Mode TBA"}</span><span>${ic("M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0")}${size}</span></p><p class="evh-fee"><small>FEE</small> ${money}</p><div class="evh-btns">${regBtn(e).replace('class="btn sm"','class="btn neon"').replace(">Register</button>",">REGISTER →</button>")}<button type="button" class="btn o" data-rules>RULES ↓</button></div></div></div></div>
<section class="evs about-ev" id="public-segment-details" data-segment="${s}"><h2>ABOUT EVENT</h2><div class="ae"><div><p class="ae-lead" id="ev-desc">${DET[s][0]}</p><p class="ae-who"><b>Who can join</b>${dd.Groups||"Any registered participant"} · ${size} · ${e[5]||"Mode to be announced"} · ${money}</p></div><ul id="ev-meta">${meta.map(([a,b])=>`<li data-k="${a}"><b>${a}:</b> ${b}</li>`).join("")}</ul></div></section>
<section class="evs line" id="event-rules"><h2>RULES AND REGULATIONS</h2><ol>${rules.map(r=>`<li>${r}</li>`).join("")}</ol><div id="ev-book"></div>${results?'<div id="public-results"></div>':''}</section>`};
P.gallery=()=>`<div class="wrap pg"><h1>Our tech journey</h1><p class="lead">Moments from SCPSC IT Club events.</p><div class="gal">${GAL.map((g,i)=>`<figure class="gi sk" aria-busy="true"><img src="${g[0]}" alt="${g[1]}" width="1200" height="800" loading="lazy"></figure>`).join("")}</div></div>`;
const SCH=[
 ["Day 1","Thursday, 4 Feb 2027",[["8:30","","Reporting",""],["9:00","10:00","Opening Ceremony",""],["10:00","4:00","Project Display Setup","project-display"],["10:10","10:40","IT Olympiad","it-olympiad"],["10:50","11:20","Marvel/DC Quiz","quiz-marvel-dc"],["11:30","12:00","Speed Typing","speed-typing"],["12:10","1:00","Clash Royale","clash-royale"],["1:00","2:00","Break",""],["2:00","3:00","MLBB Final","mlbb"],["2:00","3:00","Prompt Challenge","prompt-challenge"],["3:10","3:40","Gaming Quiz","quiz-gaming"],["3:40","4:00","Rubik’s Cube","rubiks-cube"],["4:00","5:00","Workshop / Stage",""]]],
 ["Day 2","Friday, 5 Feb 2027",[["8:30","","Reporting",""],["9:00","9:50","Code Debugging","code-debugging"],["10:00","4:00","Project Display (Silent Judging)","project-display"],["10:00","12:00","Competitive Programming","cp"],["10:00","12:00","Line Follower Robot (LFR)","lfr"],["10:00","11:00","Wall Magazine Setup","wall-magazine"],["11:00","12:00","Wall Magazine Judging","wall-magazine"],["12:30","2:00","Break",""],["2:00","3:00","E-Football Final","e-football"],["3:10","4:00","Anime Quiz","quiz-anime"],["4:00","5:00","Workshop / Stage",""]]],
 ["Day 3","Saturday, 6 Feb 2027",[["8:30","","Reporting",""],["10:00","12:00","Startup Pitch","startup-pitch"],["10:00","12:00","Project Display Judging","project-display"],["1:00","2:00","Break",""],["2:05","3:00","Workshop / Stage",""],["3:10","4:20","Speech, Performance",""],["4:30","5:30","Prize Giving",""],["5:30","6:00","Break",""],["6:00","8:00","Concert",""]]]
];
P.schedule=()=>`<div class="wrap pg"><h1>Event schedule</h1><p class="lead">Three days of competitions, stage sessions, and live updates. Filter by day or search for your segment.</p><div class="sch" id="public-schedule"></div></div>`;
P["typing-exam"]=()=>`<div class="wrap pg typing-page"><h1>Fast Typing Exam</h1><p class="lead">The online Speed Typing test. Anyone can preview the exam below — log in to take the timed test. You get one attempt, the timer starts when you press Start, and your report goes straight to the exam admins.</p><div id="typing-exam-root"><div class="tp-sk-card" aria-busy="true"><div class="sk sk-line" style="width:45%;height:22px"></div><div class="sk sk-line" style="width:85%"></div><div class="sk sk-line" style="width:70%"></div><div class="sk" style="height:120px"></div></div></div></div>`;
P.contact=()=>`<div class="wrap pg ct2"><h1>Contact</h1><p class="lead">Questions about registration, payments, sponsorships, or segments? Reach the organizing team directly.</p><div class="c2"><div id="public-contact-details"></div><form id="public-support-form" class="support-form"><h2>Send a message</h2><label>Name<input name="name" required maxlength="100" autocomplete="name"></label><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label><label>Subject<input name="subject" required maxlength="160"></label><label>Message<textarea name="message" required minlength="5" maxlength="4000" rows="5"></textarea></label><button class="btn" type="submit">Send message</button><p role="status" aria-live="polite"></p></form></div><section class="contact-organizers"><h2>Core Members</h2><div id="public-team" class="organizer-grid"></div></section></div>`;
P.developers=()=>`<div class="wrap pg"><h1>Developers</h1><p class="lead">The people who built this site.</p><div class="days">${[["Rayeed Ashrafee","Full stack development"],["Samin Yasir Sami","Frontend"]].map(d=>`<div class="box"><h3 style="font-size:18px">${d[0]}</h3><p class="muted" style="margin:6px 0 0">${d[1]}</p></div>`).join("")}</div></div>`;
P.privacy=()=>`<div class="wrap pg pre">${PRIV}</div>`;
const NAV=[["home","Home"],["events","Events"],["schedule","Schedule"],["gallery","Gallery"],["contact","Contact"],["about","About"]];
const MORE=[["Certificate verification","/verify/"],["Developers","#developers"],["Privacy policy","#privacy"],["Fast Typing Exam","#typing-exam"]];
const IC={cal:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',pin:'<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>'};
const ico=n=>`<svg class="ft-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const PARTNERS=[["HOST","SCPSC"],["POWERED BY","Ex-Cap"],["ORGANISED BY","SCPSC IT Club"],["ORGANISED BY","Cyber Hub"]];
$("#foot").innerHTML=`<div class="wrap ft"><div class="ft-partners">${LOGOS.map((l,i)=>{const inner=`<img src="${l.src}" alt="${l.alt}" width="40" height="40" loading="lazy" onerror="this.remove()"><span><small>${PARTNERS[i][0]}</small><b>${l.label}</b></span>`;return l.href?`<a class="ft-pcard${i===1?" pw":""}" href="${l.href}" target="_blank" rel="noopener noreferrer" aria-label="${l.label}">${inner}</a>`:`<span class="ft-pcard" aria-label="${l.label}">${inner}</span>`}).join("")}</div><hr class="ft-rule"><div class="ft-grid"><div class="ft-about"><img class="ft-wordmark" src="public/images/hero-title.webp" alt="SCPSC NATIONAL TECH CARNIVAL 1.0" width="874" height="353" loading="lazy"><p>A national inter-institutional science and technology festival for school and college students.</p><ul class="ft-info"><li>${ico("cal")}<span>4-6 February 2027</span></li><li>${ico("pin")}<span>Savar Cantonment Public School and College, Savar, Dhaka 1344</span></li></ul></div><nav class="ft-col ft-explore" aria-label="Explore"><h3>EXPLORE</h3>${NAV.map(n=>`<a href="#${n[0]}">${n[1]}</a>`).join("")}</nav><nav class="ft-col ft-people" aria-label="Participants"><h3>PARTICIPANTS</h3><a href="#register">Register</a><a href="#login">Log in</a><a href="#my">Profile</a><a href="${MORE[0][1]}">${MORE[0][0]}</a><a href="${MORE[2][1]}">${MORE[2][0]}</a><a href="${MORE[1][1]}">${MORE[1][0]}</a></nav><div class="ft-col ft-contact"><h3>CONTACT US</h3><a class="ft-line" href="mailto:${MAIL}">${ico("mail")}<span>${MAIL}</span></a><div class="ft-emerg"><small>EMERGENCY CONTACT</small><b>Sajid Hossain</b><a class="ft-line" href="tel:+8801711988862">${ico("phone")}<span>01711-988862</span></a><a class="ft-line" href="mailto:contact@scpscntc.com">${ico("mail")}<span>contact@scpscntc.com</span></a></div></div></div><hr class="ft-rule"><div class="ft-bottom"><p>&copy; 2026 SCPSC National Tech Carnival 1.0</p><p>Organised by SCPSC IT Club &amp; SCPSC Cyber Hub &middot; Powered by Ex-Cap</p></div></div>`;

function renderPublicCMS(){const cms=window.PUBLIC_CMS||{},site=cms.site_content||{},mk=(tag,props={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==="dataset"&&v){Object.entries(v).forEach(([a,b])=>n.dataset[a]=b)}else if(k==="role"||k.startsWith("aria-")||k.startsWith("data-")){n.setAttribute(k,String(v))}else n[k]=v}n.append(...kids.filter(x=>x!==null&&x!==undefined));return n},safe=url=>/^https:\/\//i.test(url||"")?url:"",organizers=Array.isArray(site.organizers)&&site.organizers.length?site.organizers:ORG.map(name=>({name,role:"Core Member"}));
 const sponsors=document.getElementById("public-sponsors");if(sponsors)sponsors.replaceChildren(...(cms.sponsors||[]).map(s=>{const logo=s.logo_url&&safe(s.logo_url)?(()=>{const w=mk("div",{className:"sponsor-logo-wrap sk","aria-busy":"true"}),im=mk("img",{src:safe(s.logo_url),alt:s.name,width:140,height:76,loading:"lazy"});const done=()=>{w.classList.remove("sk");w.removeAttribute("aria-busy")};im.onload=done;im.onerror=done;w.append(im);if(im.complete)done();return w})():null;const card=mk("article",{className:"sponsor-card"},mk("p",{className:"eyebrow",textContent:s.tier}),logo,mk("h3",{textContent:s.name}));if(s.website_url&&safe(s.website_url))card.append(mk("a",{href:safe(s.website_url),target:"_blank",rel:"noopener noreferrer",textContent:"Visit partner"}));return card}));
 const faq=document.getElementById("public-faqs");if(faq&&(cms.faqs||[]).length)faq.replaceChildren(...(cms.faqs||[]).map(f=>mk("details",{},mk("summary",{textContent:f.question}),mk("p",{textContent:f.answer}))));
 const notices=document.getElementById("public-notices");if(notices)notices.replaceChildren(...(cms.notices||[]).map(n=>{const card=mk("article",{className:"notice-card"},mk("p",{className:"eyebrow",textContent:n.pinned?"Pinned notice":"Notice"}),mk("h3",{textContent:n.title}),mk("p",{textContent:n.summary}),mk("time",{dateTime:n.publish_at,textContent:new Date(n.publish_at).toLocaleDateString()})),file=safe(n.file_url);if(file)card.append(mk("a",{href:file,target:"_blank",rel:"noopener noreferrer",textContent:"Open rulebook or file"}));return card}));
 for(const [host,list] of [[sponsors,cms.sponsors],[notices,cms.notices],[faq,cms.faqs]])host?.closest("section").classList.toggle("none",!list?.length);
 const schedule=document.getElementById("public-schedule");if(schedule){
  const parseMin=(t,after=null)=>{if(!t)return null;const m=String(t).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i);if(!m)return null;let h=+m[1],min=+m[2],ap=(m[3]||"").toLowerCase();if(ap==="pm"&&h<12)h+=12;else if(ap==="am"&&h===12)h=0;else if(!ap){if(h>=1&&h<=7)h+=12;if(after!==null&&h*60+min<=after&&h<12)h+=12}return h*60+min};
  const fmtTime=(t,after=null)=>{if(!t)return"";const s=String(t).trim();if(/[ap]m/i.test(s))return s.toUpperCase();const mins=parseMin(s,after);if(mins===null)return s;const h24=Math.floor(mins/60),m=mins%60,ap=h24>=12?"PM":"AM",h12=h24%12||12;return `${h12}:${String(m).padStart(2,"0")} ${ap}`};
  const fmtDur=(sa,sb)=>{if(sa===null||sb===null||sb<=sa)return"";const d=sb-sa,h=Math.floor(d/60),m=d%60;return h&&m?`${h}h ${m}m`:h?`${h}h`:`${m}m`};
  const shortDay=d=>{const parts=String(d||"").split("·").map(s=>s.trim());if(parts.length<2)return d;const dt=parts[1].replace(/,\s*20\d{2}$/,"");return `${parts[0]} · ${dt}`};
  const evMap=new Map(EV.map(e=>[e[0],e])),catMap=new Map(CATS.map(c=>[c[0],c[1]]));
  const rawRows=(cms.schedule||[]).length?cms.schedule.filter(x=>x.visible!==false):SCH.flatMap(([day,date,items])=>items.map(([starts_at,ends_at,title,event_slug],i)=>({id:`${day}-${i}`,day:`${day} · ${date}`,starts_at,ends_at,title,event_slug,status:"upcoming",room:"",visible:true})));
  const rows=rawRows.map(x=>{
   const ev=x.event_slug?evMap.get(x.event_slug):null,cat=ev?catMap.get(ev[2]):"",isBreak=/\bbreak\b/i.test(x.title||""),kind=isBreak?"break":x.event_slug?"comp":"stage";
   const sa=parseMin(x.starts_at),sb=parseMin(x.ends_at,sa),durMin=(sa!==null&&sb!==null&&sb>sa)?sb-sa:0;
   return {...x,ev,cat,kind,isBreak,durMin,durLabel:fmtDur(sa,sb),startFmt:fmtTime(x.starts_at),endFmt:fmtTime(x.ends_at,sa)}
  });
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
    });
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
  function draw(){drawControls();drawList()}
  draw();schedule.replaceChildren(controls,body);
 }
 const detail=document.getElementById("public-segment-details");if(detail){const d=(cms.segments||[]).find(x=>x.slug===detail.dataset.segment);if(d){if(d.description)document.getElementById("ev-desc").textContent=d.description;const slot=(cms.schedule||[]).find(x=>x.id===d.schedule_slot_id),list=document.getElementById("ev-meta");for(const [k,v] of [["Prize breakdown",d.prize_breakdown],["Room",d.room_number],["Schedule",slot&&[slot.day,slot.starts_at,slot.title,slot.room].filter(Boolean).join(" · ")]]){if(!v)continue;list.querySelector(`[data-k="${k}"]`)?.remove();list.append(mk("li",{"data-k":k},mk("b",{textContent:k+": "}),v))}const rule=safe(d.rulebook_url);if(rule)document.getElementById("ev-book").replaceChildren(mk("a",{className:"btn o",href:rule,target:"_blank",rel:"noopener noreferrer",textContent:"Download rulebook"}))}}
 document.querySelectorAll("#public-team,#public-about-team").forEach(host=>host.replaceChildren(...organizers.map((o,i)=>mk("article",{className:"organizer-card spot"},mk("i",{className:"mono",textContent:String(o.name).split(/\s+/).filter(w=>w&&!/^akm$/i.test(w)).filter((w,j,a)=>j===0||j===a.length-1).map(w=>w[0].toUpperCase()).join("")}),mk("b",{textContent:o.name}),mk("span",{textContent:/^organi[sz]ers?$/i.test(o.role||"")?"Core Member":(o.role||"Core Member")})))));
 const venueName=site.venue_name||"Savar Cantonment Public School and College",venueAddress=site.venue_address||"Savar Cantonment Public School and College, Savar, Dhaka",email=site.contact_email||MAIL,date=document.getElementById("public-about-dates"),venue=document.getElementById("public-about-venue");if(date)date.textContent=window.SITE_CONFIG?.event_start?new Date(window.SITE_CONFIG.event_start).toLocaleDateString():"4–6 February 2027";if(venue)venue.textContent=[venueName,venueAddress].filter(Boolean).join(" · ");
 const contact=document.getElementById("public-contact-details");
 if(contact){
  const meta=mk("div",{className:"contact-meta"});
  meta.append(mk("p",{className:"copy-row"},mk("a",{href:"mailto:"+email,textContent:email}),mk("button",{type:"button",className:"btn o sm copy-button","data-copy":email,textContent:"Copy"})));
  meta.firstChild?.insertAdjacentHTML("afterbegin",ic("M4 6h16v12H4zM4 7l8 6 8-6"));const row=(d,...n)=>{const p=mk("p",{className:"venue-copy"},...n);p.insertAdjacentHTML("afterbegin",ic(d));return p};meta.append(row("M5 4h4l2 5-2 1a11 11 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",mk("a",{href:"tel:+8801xxxxxxxxx",textContent:"+8801xxxxxxxxx"})),row("M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z",document.createTextNode("Savar Cantonment, Savar, Dhaka 1344")));
  const logos=mk("div",{className:"contact-logos"});
  LOGOS.forEach(l=>{const img=mk("img",{src:l.src,alt:l.alt,width:44,height:44,loading:"lazy"});img.onerror=()=>img.remove();logos.append(l.href?mk("a",{href:l.href,target:"_blank",rel:"noopener noreferrer",title:l.label,"aria-label":l.label},img):mk("span",{title:l.label,"aria-label":l.label},img))});
  meta.append(logos);const map=mk("div",{className:"contact-map"});map.innerHTML=MAPBOX;contact.replaceChildren(meta,map);
 }
 const aboutTeam=document.getElementById("public-about-team");if(aboutTeam)aboutTeam.prepend(mk("h4",{textContent:"Core Members"}));
}
