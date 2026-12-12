// support-send: sends an admin's reply to a support message by email (Brevo) or SMS (SMSQ).
// Called from Admin → Support inbox. The admin session token is checked by the database
// (admin_support_recipient / admin_support_reply_log), so only signed-in admins can send.
//
// Secrets (all set on 12 Dec 2026; optional SITE_URL = public site address used in emails):
//   supabase secrets set --project-ref irdffoyzzjhhbbgbyoqn \
//     BREVO_API_KEY=... BREVO_SENDER_EMAIL=... BREVO_SENDER_NAME="NTC 1.0" [BREVO_REPLY_TO=...]
//   supabase secrets set --project-ref irdffoyzzjhhbbgbyoqn SMSQ_API_KEY=... SMSQ_CLIENT_ID=... [SMSQ_SENDER_ID=...]
//   (SMSQ API: https://api.smsq.global/swagger — POST /api/v2/SendSMS with apiKey + clientId)
// Until a service is set up, the function answers { configured:false } and the admin panel
// offers to open the admin's own email / SMS app instead.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { renderEmail, type EmailInput } from "./email.ts";

const ORIGINS = [
  "https://scpscntc.com",
  "https://www.scpscntc.com",
  ...(Deno.env.get("EXTRA_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean),
];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && (ORIGINS.includes(origin) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ? origin : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

const brevoReady = () => !!(Deno.env.get("BREVO_API_KEY") && Deno.env.get("BREVO_SENDER_EMAIL"));
const smsReady = () => !!(Deno.env.get("SMSQ_API_KEY") && Deno.env.get("SMSQ_CLIENT_ID"));

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function sendEmail(rec: EmailInput & { email: string }, subject: string, message: string) {
  const mail = renderEmail({ ...rec, subject, message });
  const body: Record<string, unknown> = {
    sender: { email: Deno.env.get("BREVO_SENDER_EMAIL"), name: Deno.env.get("BREVO_SENDER_NAME") || "NTC 1.0" },
    to: [{ email: rec.email, name: rec.name || rec.email }],
    subject,
    textContent: mail.text,
    htmlContent: mail.html,
    tags: ["support-reply", `topic-${mail.topic.toLowerCase().replace(/\s+/g, "-")}`],
    headers: { "X-Entity-Ref-ID": `ntc-${mail.ref}-${Date.now()}` },
  };
  const replyTo = Deno.env.get("BREVO_REPLY_TO");
  if (replyTo) body.replyTo = { email: replyTo, name: "NTC 1.0 team" };
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY")!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Brevo: ${r.status} ${(await r.text()).slice(0, 300)}`);
}

// SMSQ (https://api.smsq.global/swagger): POST /api/v2/SendSMS, JSON body, errorCode 0 = accepted.
async function sendSms(to: string, text: string) {
  const digits = to.replace(/\D/g, "");
  const number = /^01\d{9}$/.test(digits) ? "88" + digits : digits; // 01XXXXXXXXX -> 8801XXXXXXXXX
  const unicode = /[^\x00-\x7F]/.test(text);
  const body: Record<string, unknown> = {
    apiKey: Deno.env.get("SMSQ_API_KEY"),
    clientId: Deno.env.get("SMSQ_CLIENT_ID"),
    mobileNumbers: number,
    message: text,
    is_Unicode: unicode,
    is_Flash: false,
  };
  const sender = Deno.env.get("SMSQ_SENDER_ID");
  if (sender) body.senderId = sender;
  const r = await fetch("https://api.smsq.global/api/v2/SendSMS", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await r.text();
  let d: Record<string, unknown> = {};
  try { d = JSON.parse(raw); } catch { /* not JSON */ }
  // SMSQ answers in PascalCase (ErrorCode / ErrorDescription); accept camelCase too.
  const code = Number(d.ErrorCode ?? d.errorCode ?? -1);
  const desc = String(d.ErrorDescription ?? d.errorDescription ?? "");
  if (!r.ok || code !== 0) {
    throw new Error(`SMSQ: ${desc || raw.slice(0, 300) || r.status}`);
  }
  const m = Array.isArray(d.Data) ? (d.Data[0] as Record<string, unknown>) : null;
  if (m && Number(m.MessageErrorCode ?? 0) !== 0) {
    throw new Error(`SMSQ: ${String(m.MessageErrorDescription || "message not accepted")}`);
  }
}

Deno.serve(async (req) => {
  const h = { ...cors(req.headers.get("origin")), "content-type": "application/json" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: h });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  let p: Record<string, unknown>;
  try { p = await req.json(); } catch { return reply(400, { error: "Bad request" }); }

  if (p.action === "status") return reply(200, { email: brevoReady(), sms: smsReady() });

  // Admin preview of the reply email (nothing is sent or saved).
  if (p.action === "preview") {
    const sb0 = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const r0 = await sb0.rpc("admin_support_recipient", { t: String(p.token || ""), p_id: String(p.ticket_id || "") });
    if (r0.error) return reply(403, { error: r0.error.message });
    const d0 = r0.data as Record<string, string>;
    const m0 = renderEmail({ ...d0, question: d0.message, asked_at: d0.created_at, ticket_id: d0.id, subject: String(p.subject || ""), message: String(p.message || "") } as EmailInput);
    return reply(200, { html: m0.html, topic: m0.topic, ref: m0.ref });
  }

  const token = String(p.token || ""), id = String(p.ticket_id || ""), channel = String(p.channel || "");
  const subject = String(p.subject || "").slice(0, 200), message = String(p.message || "").trim().slice(0, 5000);
  if (!token || !id || !["email", "sms"].includes(channel)) return reply(400, { error: "Missing details" });
  if (!message) return reply(400, { error: "Write a reply first." });
  if (channel === "email" && !brevoReady()) return reply(200, { ok: false, configured: false });
  if (channel === "sms" && !smsReady()) return reply(200, { ok: false, configured: false });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const rec = await sb.rpc("admin_support_recipient", { t: token, p_id: id });
  if (rec.error) return reply(403, { error: rec.error.message });
  const to = rec.data as Record<string, string>;

  const log = (status: string, error = "") =>
    sb.rpc("admin_support_reply_log", { t: token, p_id: id, p_channel: channel, p_subject: subject, p_body: message, p_status: status, p_error: error });

  try {
    if (channel === "email") {
      if (!to.email) throw new Error("This message has no email address.");
      await sendEmail({ ...to, question: to.message, asked_at: to.created_at, ticket_id: to.id } as EmailInput & { email: string },
        subject || "Reply from the NTC 1.0 team", message);
    } else {
      if (!to.phone) throw new Error("This message has no phone number.");
      await sendSms(to.phone, message);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log("failed", msg);
    return reply(200, { ok: false, configured: true, error: msg });
  }
  const saved = await log("sent");
  return reply(200, { ok: true, configured: true, reply: saved.data });
});
