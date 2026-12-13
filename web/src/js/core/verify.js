(() => {
 const init = async () => {
  const sb = supabase.createClient(CFG.url, CFG.key);
  const form = document.getElementById("verify-form");
  const code = document.getElementById("code");
  const out = document.getElementById("result");
  if (!form || !code || !out) return;
  const btn = form.querySelector('button[type="submit"]');
  const params = new URLSearchParams(location.search);
  code.value = params.get("code") || "";

  try {
   const config = await Loader.wrap(sb.rpc("get_public_config"), "Loading…");
   Loader.endFirstLoad();
   if (config.error || !config.data?.show_certificate_verification) {
    form.hidden = true;
    out.textContent = "Certificate verification is currently unavailable.";
    return;
   }
  } catch {
   Loader.endFirstLoad();
   form.hidden = true;
   out.textContent = "Verification is temporarily unavailable. Refresh to try again.";
   return;
  }

  form.onsubmit = async (e) => {
   e.preventDefault();
   if (!form.reportValidity()) {
    code.focus();
    return;
   }
   btn.disabled = true;
   out.textContent = "";
   try {
    const { data, error } = await Loader.wrap(
     sb.rpc("verify_certificate", { p_code: code.value.trim() }),
     "Verifying certificate…"
    );
    if (error) {
     out.textContent = "Verification is temporarily unavailable. Try again.";
     return;
    }
    if (data?.disabled) {
     form.hidden = true;
     out.textContent = "Certificate verification is currently unavailable.";
     return;
    }
    if (!data?.valid) {
     out.textContent = data?.revoked
      ? "This certificate has been revoked."
      : "No certificate matches that code.";
     return;
    }
    out.textContent = `Valid certificate · ${data.recipient_name} · ${data.recipient_type}${
     data.event ? " · " + data.event : ""
    } · Issued ${new Date(data.issued_at).toLocaleDateString()}`;
   } catch (x) {
    out.textContent = x?.message || "Verification failed. Try again.";
   } finally {
    btn.disabled = false;
   }
  };

  if (code.value) form.requestSubmit();
 };

 if (document.readyState === "loading") {
  addEventListener("DOMContentLoaded", init);
 } else {
  init();
 }
})();
