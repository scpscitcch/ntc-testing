// v2.17: NTC 1.0 reply email. One layout; the colour, icon, tips and buttons change with the message topic.
// Built for Gmail (web + Android + iOS, incl. non-Gmail accounts), Apple Mail, Outlook (desktop, web, phone),
// Yahoo and Samsung Mail: tables, inline styles, no scripts. Stacks on phones without media queries,
// and has light + dark colours (prefers-color-scheme, Outlook data-ogsc, and a .force-dark preview class).

export type EmailInput = {
  name: string; topic: string; subject: string; message: string;
  question?: string; asked_at?: string; ticket_id?: string;
  event_start?: string | null; event_end?: string | null; registration_deadline?: string | null;
};

const SITE = () => (globalThis as any).Deno?.env?.get?.("SITE_URL") || "https://ntc-v2.me-talhajubair.workers.dev";
const INBOX = () => (globalThis as any).Deno?.env?.get?.("BREVO_REPLY_TO") || "scpscntc@gmail.com";
const FONT = "'Inter','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const HEAD = "'Sora','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

type Topic = { label: string; icon: string; accent: string; soft: string; intro: string; tips: string[]; links: [string, string][] };
const TOPICS: Record<string, Topic> = {
  General: { label: "General question", icon: "💬", accent: "#16a34a", soft: "#e8f7ee", intro: "Thanks for writing to the NTC 1.0 team. Here is our answer.",
    tips: ["NTC 1.0 runs for 3 days with programming, robotics, quizzes, gaming, design, displays and more.", "Students from Class 5 to Class 12 can take part. Each event page shows its own class range."],
    links: [["Explore events", "#events"], ["See the schedule", "#schedule"], ["All FAQs", "#faq"]] },
  Registration: { label: "Registration help", icon: "📝", accent: "#0d9488", soft: "#e3f6f3", intro: "Here is the help you asked for with registration.",
    tips: ["Create one account, add your photo, then register for each event from its page.", "Team events: the leader registers the team and adds the members.", "Your registrations appear in Profile → Events."],
    links: [["Register for an event", "#events"], ["Open my profile", "#profile"], ["Registration FAQ", "#faq"]] },
  Payment: { label: "Payment help", icon: "💳", accent: "#d97706", soft: "#fdf3e1", intro: "Here is the update on your payment question.",
    tips: ["Pay by bKash, Nagad or Rocket with the details shown when you register.", "Enter the transaction ID and the number you paid from. An organiser checks it by hand.", "Keep your transaction ID until your registration shows Approved."],
    links: [["Check my payment", "#profile"], ["Fees and payment FAQ", "#faq"], ["Message the team", "#contact"]] },
  Competitions: { label: "Competitions", icon: "🏆", accent: "#7c3aed", soft: "#f0eafd", intro: "Here is the answer to your question about the competitions.",
    tips: ["Every event page lists its rules, team size, class range and fee.", "Check the Schedule so your events do not happen at the same time.", "Read the Fest protocols before the carnival days."],
    links: [["See all competitions", "#events"], ["Schedule", "#schedule"], ["Fest protocols", "#protocols"]] },
  "Cyber Pass": { label: "Cyber Pass", icon: "🛡️", accent: "#0284c7", soft: "#e2f2fb", intro: "Here is the answer to your Cyber Pass question.",
    tips: ["One Cyber Pass gives entry to all four quizzes: IT Olympiad, Marvel / DC Quiz, Anime Quiz and Gaming Quiz.", "Pay once and submit your transaction ID. The pass becomes active after an organiser approves it."],
    links: [["Get the Cyber Pass", "#cyberpass"], ["Open my profile", "#profile"], ["Cyber Pass FAQ", "#faq"]] },
  Sponsorship: { label: "Sponsorship", icon: "🤝", accent: "#e11d48", soft: "#fde8ec", intro: "Thank you for your interest in supporting NTC 1.0.",
    tips: ["NTC 1.0 is a national tech festival for school and college students across Bangladesh.", "It is organised by SCPSC IT Club and SCPSC Cyber Hub, powered by Ex-Cap."],
    links: [["About NTC 1.0", "#about"], ["See the events", "#events"], ["Contact the organisers", "#contact"]] },
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const linkify = (s: string) => s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" style="color:#15803d;text-decoration:underline" class="lk">$1</a>');
const paras = (t: string, style: string) => t.trim().split(/\n{2,}/).map((p) => `<p style="${style}">${linkify(esc(p)).replace(/\n/g, "<br>")}</p>`).join("");
const dhaka = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", ...o });

export function topicOf(t?: string) { return TOPICS[String(t || "").trim()] ? String(t).trim() : "General"; }

export function renderEmail(x: EmailInput) {
  const site = SITE(), inbox = INBOX(), tk = topicOf(x.topic), T = TOPICS[tk];
  const ref = String(x.ticket_id || "").replace(/-/g, "").slice(0, 6).toUpperCase() || "NTC";
  const first = String(x.name || "").trim().split(/\s+/)[0] || "there";
  const start = new Date(x.event_start || "2027-02-04T09:00:00+06:00"), end = new Date(x.event_end || "2027-02-06T20:00:00+06:00");
  const deadline = new Date(x.registration_deadline || "2027-01-25T23:59:59+06:00");
  const dates = `${dhaka(start, { day: "numeric" })}–${dhaka(end, { day: "numeric", month: "short", year: "numeric" })}`;
  const days = Math.ceil((start.getTime() - Date.now()) / 864e5);
  const countdown = Date.now() >= end.getTime() ? "NTC 1.0 has ended. Thank you!" : Date.now() >= start.getTime() ? "NTC 1.0 is happening now" : days <= 1 ? "NTC 1.0 starts tomorrow" : `${days} days to go`;
  const regLine = Date.now() < deadline.getTime() ? `Registration closes ${dhaka(deadline, { day: "numeric", month: "short", year: "numeric" })}` : "Registration is closed";
  const asked = x.asked_at ? dhaka(new Date(x.asked_at), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "";
  const q = String(x.question || "").trim(), qShort = q.length > 600 ? q.slice(0, 600).trimEnd() + "…" : q;
  // The big "Hi <name>" heading already greets, so drop a "Hi Rahim," first line the admin typed.
  const body = String(x.message || "").replace(/^\s*(hi|hello|dear|assalamu\s*alaikum)\b[^\n]{0,40}[,!]?\s*\n+/i, "").trim() || String(x.message || "").trim();
  const pre = body.replace(/\s+/g, " ").trim().slice(0, 110);
  const fb = (label: string, word: string) => `mailto:${inbox}?subject=${encodeURIComponent(`Ref ${ref}: ${word}`)}&body=${encodeURIComponent(`Ref ${ref} (${tk})\n\n`)}`;
  const btn = (label: string, href: string, primary: boolean) => `<td class="bt-td" style="padding:4px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${primary ? "#39ff14" : "#ffffff"}" class="${primary ? "bt-p" : "bt-s"}" style="border-radius:999px;${primary ? "" : "border:1.5px solid #cfe0d4;"}">
<a href="${href}" target="_blank" class="${primary ? "bt-pa" : "bt-sa"}" style="display:inline-block;padding:11px 20px;font:700 14px/18px ${HEAD};color:${primary ? "#04210c" : "#14532d"};text-decoration:none;border-radius:999px;white-space:nowrap">${esc(label)}</a></td></tr></table></td>`;
  const fact = (ic: string, k: string, v: string) => `<!--[if mso]><td width="176" valign="top"><![endif]--><div class="fact" style="display:inline-block;width:100%;max-width:176px;vertical-align:top">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="fact-in" style="background:#f3f8f4;border:1px solid #e1ece4;border-radius:14px"><tr><td style="padding:12px 14px">
<div style="font-size:20px;line-height:24px">${ic}</div><div class="mu" style="font:600 11px/16px ${FONT};color:#5d7264;letter-spacing:.06em;text-transform:uppercase;padding-top:6px">${k}</div><div class="tx" style="font:700 14px/20px ${HEAD};color:#10231a">${v}</div></td></tr></table></td></tr></table></div><!--[if mso]></td><![endif]-->`;

  const dark = `.bg{background:#050b07!important}.card{background:#0c1611!important;border-color:#1c2c22!important}.tx{color:#e8f3ea!important}.mu{color:#93a89a!important}
.fact-in,.quote,.tips{background:#111e16!important;border-color:#1f3326!important}.lk{color:#5cf07a!important}.bt-s{background:#0c1611!important;border-color:#2d4a37!important}.bt-sa{color:#d6f5dd!important}
.pill{background:#13231a!important}.div{border-color:#1c2c22!important}.foot a{color:#9fe8b0!important}`;
  // Separate <style> blocks: Gmail drops a whole block when it meets something it does not support.
  const cssBase = `body{margin:0!important;padding:0!important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
a{text-decoration:none}img{border:0;outline:none;-ms-interpolation-mode:bicubic}
.bt-pa:hover{background:#2be00b!important}.bt-sa:hover{background:#eef7f0!important}.lk:hover{opacity:.8}`;
  const cssMobile = `@media (max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:22px!important;line-height:28px!important}
.bt-row,.bt-tb,.bt-tr{display:block!important;width:100%!important}.bt-td{display:block!important;width:100%!important;box-sizing:border-box}.bt-td table,.bt-td td{width:100%!important}.bt-td a{display:block!important;text-align:center!important}.fb a{padding:9px 14px!important}
.fact{max-width:50%!important}}
@media (max-width:360px){.fact{max-width:100%!important}.fb-t,.fb-t tbody,.fb-tr{display:block!important;width:100%!important}.fb{display:block!important;width:100%!important;box-sizing:border-box;padding:4px 0!important;text-align:center!important}.fb a{display:block!important}}`;
  const cssDark = `:root{color-scheme:light dark}@media (prefers-color-scheme:dark){${dark}}`;
  const cssOutlook = `[data-ogsc] .tx{color:#e8f3ea!important}[data-ogsc] .mu{color:#93a89a!important}[data-ogsb] .bg{background:#050b07!important}[data-ogsb] .card{background:#0c1611!important}`;
  const cssForce = dark.replace(/(^|\})\s*([^{}]+)\{/g, (_m: string, b: string, sel: string) => `${b}${sel.split(",").map((s: string) => `.force-dark ${s.trim()}`).join(",")}{`);

  const html = `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<title>${esc(x.subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Sora:wght@600;700&display=swap" rel="stylesheet">
<style>${cssBase}</style><style>${cssMobile}</style><style>${cssDark}</style><style>${cssOutlook}</style><style>${cssForce}</style></head>
<body class="bg" style="margin:0;padding:0;background:#eef3ef;word-spacing:normal">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(pre)}${"&#8199;&#65279;&#847; ".repeat(30)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:#eef3ef"><tr><td align="center" style="padding:24px 10px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">

<tr><td style="padding:0 4px 10px" class="mu"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="mu" style="font:600 12px/16px ${FONT};color:#5d7264">SCPSC National Tech Carnival 1.0</td>
<td align="right" class="mu" style="font:600 12px/16px ${FONT};color:#5d7264">Ref ${ref}</td></tr></table></td></tr>

<tr><td class="card" style="background:#ffffff;border:1px solid #dde8e0;border-radius:22px;overflow:hidden">
<a href="${site}/#home" target="_blank" style="display:block"><img src="${site}/public/email/header.jpg" width="600" alt="SCPSC National Tech Carnival 1.0" style="display:block;width:100%;max-width:600px;height:auto;border-radius:22px 22px 0 0;background:#06140b;color:#5cf07a;font:700 22px ${HEAD}"></a>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="px" style="padding:26px 36px 0">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="pill" style="background:${T.soft};border-radius:999px;padding:6px 14px 6px 10px;font:700 12px/16px ${HEAD};color:${T.accent};letter-spacing:.04em;text-transform:uppercase">${T.icon}&nbsp; ${esc(T.label)}</td></tr></table>
<h1 class="h1 tx" style="margin:16px 0 6px;font:700 26px/32px ${HEAD};color:#10231a">Hi ${esc(first)}, we've replied 👋</h1>
<p class="mu" style="margin:0;font:400 15px/22px ${FONT};color:#5d7264">${esc(T.intro)}</p>
</td></tr>

<tr><td class="px" style="padding:22px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="4" style="background:${T.accent};border-radius:4px;font-size:0;line-height:0">&nbsp;</td>
<td class="tx" style="padding:2px 0 2px 18px;font:400 16px/26px ${FONT};color:#1d2f24">${paras(body, `margin:0 0 14px;font:400 16px/26px ${FONT};color:inherit`)}</td></tr></table></td></tr>

${qShort ? `<tr><td class="px" style="padding:12px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="quote" style="background:#f6f9f7;border:1px solid #e1ece4;border-radius:16px"><tr><td style="padding:16px 18px">
<div class="mu" style="font:600 11px/16px ${FONT};color:#5d7264;letter-spacing:.06em;text-transform:uppercase">Your question${asked ? ` · ${esc(asked)}` : ""}</div>
<div class="tx" style="padding-top:6px;font:italic 400 14px/22px ${FONT};color:#3b4f42">“${esc(qShort).replace(/\n/g, "<br>")}”</div></td></tr></table></td></tr>` : ""}

<tr><td class="px" style="padding:24px 32px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" class="bt-row"><tbody class="bt-tb"><tr class="bt-tr">
${T.links.map(([l, h], i) => btn(l, `${site}/${h}`, i === 0)).join("")}
</tr></tbody></table></td></tr>

<tr><td class="px" style="padding:24px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tips" style="background:${T.soft};border-radius:16px"><tr><td style="padding:16px 18px">
<div style="font:700 13px/18px ${HEAD};color:${T.accent}">${T.icon}&nbsp; Good to know</div>
${T.tips.map((t) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px"><tr><td valign="top" style="font:700 14px/22px ${FONT};color:${T.accent};padding-right:8px">•</td><td class="tx" style="font:400 14px/22px ${FONT};color:#2a3d31">${esc(t)}</td></tr></table>`).join("")}
</td></tr></table></td></tr>

<tr><td class="px" style="padding:24px 30px 0" align="center">
<div class="mu" style="font:700 12px/16px ${HEAD};color:#5d7264;letter-spacing:.08em;text-transform:uppercase;padding:0 6px 6px;text-align:left">⏳ ${esc(countdown)}</div>
<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><![endif]-->
${fact("📅", "Dates", esc(dates))}${fact("📍", "Venue", "SCPSC, Savar Cantonment")}${fact("⏰", "Deadline", esc(regLine.replace("Registration closes ", "")))}
<!--[if mso]></tr></table><![endif]-->
<div style="text-align:left;padding:8px 6px 0"><a href="https://www.google.com/maps/dir/?api=1&destination=23.907221,90.2668728" target="_blank" class="lk" style="font:600 13px/18px ${FONT};color:#15803d;text-decoration:underline">Get directions to the venue →</a></div>
</td></tr>

<tr><td class="px" style="padding:26px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="div" style="border-top:1px solid #e3ece6"><tr><td style="padding-top:20px" align="center">
<div class="tx" style="font:700 15px/22px ${HEAD};color:#10231a">Did this answer your question?</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="fb-t" style="margin-top:12px"><tr class="fb-tr">
<td class="fb" style="padding:0 4px"><a href="${fb("yes", "Yes, answered")}" class="bt-sa" style="display:inline-block;padding:9px 18px;border:1.5px solid #cfe0d4;border-radius:999px;font:700 14px/18px ${HEAD};color:#14532d;text-decoration:none;white-space:nowrap">👍 Yes, thanks</a></td>
<td class="fb" style="padding:0 4px"><a href="${fb("no", "I still need help")}" class="bt-sa" style="display:inline-block;padding:9px 18px;border:1.5px solid #cfe0d4;border-radius:999px;font:700 14px/18px ${HEAD};color:#14532d;text-decoration:none;white-space:nowrap">🙋 I need more help</a></td>
</tr></table>
<p class="mu" style="margin:12px 0 0;font:400 13px/20px ${FONT};color:#5d7264">Or simply reply to this email. Your answer reaches the organising team.</p>
</td></tr></table></td></tr>

<tr><td style="padding:26px 0 0"><div class="mu" style="font:600 11px/16px ${FONT};color:#5d7264;letter-spacing:.08em;text-transform:uppercase;text-align:center;padding-bottom:10px">Organised by</div>
<img src="${site}/public/email/partners.jpg" width="600" alt="Savar Cantonment Public School and College, Ex-Cap, SCPSC IT Club and SCPSC Cyber Hub" style="display:block;width:100%;max-width:600px;height:auto;border-radius:0 0 22px 22px;background:#06140b;color:#9fe8b0;font:600 13px ${FONT}"></td></tr>
</table></td></tr>

<tr><td class="foot" align="center" style="padding:22px 16px 8px;font:400 12px/20px ${FONT};color:#5d7264">
<a href="${site}/#home" style="color:#15803d;font-weight:600">Website</a> &nbsp;·&nbsp; <a href="${site}/#events" style="color:#15803d;font-weight:600">Events</a> &nbsp;·&nbsp; <a href="${site}/#faq" style="color:#15803d;font-weight:600">FAQ</a> &nbsp;·&nbsp; <a href="${site}/#contact" style="color:#15803d;font-weight:600">Contact</a> &nbsp;·&nbsp; <a href="https://www.facebook.com/excap.scpsc" style="color:#15803d;font-weight:600">Facebook</a>
<div class="mu" style="padding-top:10px;color:#5d7264">Savar Cantonment Public School and College, Savar Cantonment, Savar, Dhaka 1344<br>
Emergency help line: <a href="tel:+8801711988862" style="color:#15803d">01711-988862</a></div>
<div class="mu" style="padding-top:10px;color:#7d8f83;font-size:11px">You got this email because you sent a question on the NTC 1.0 website. Ref ${ref}.</div>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;

  const text = `${T.icon} ${T.label} · Ref ${ref}\n\nHi ${first},\n\n${String(x.message).trim()}\n\n${q ? `Your question${asked ? ` (${asked})` : ""}:\n"${qShort}"\n\n` : ""}Useful links:\n${T.links.map(([l, h]) => `- ${l}: ${site}/${h}`).join("\n")}\n\nGood to know:\n${T.tips.map((t) => `- ${t}`).join("\n")}\n\nNTC 1.0 · ${dates} · Savar Cantonment Public School and College, Savar, Dhaka\n${regLine}\nEmergency: 01711-988862\n\nReply to this email to answer the team.`;
  return { html, text, ref, topic: tk };
}
