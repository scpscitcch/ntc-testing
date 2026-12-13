// Shared QR + Pass PNG generator used by both public (#my) and /admin2k7q (Person View)
(function (root) {
  "use strict";

  let qrLoadPromise = null;

  function classLabel(cls) {
    const n = Number(cls);
    if (n === 13) return "University";
    return cls ? "Class " + cls : "—";
  }

  function ensureQrCode() {
    if (typeof root.qrcode === "function") return Promise.resolve();
    if (qrLoadPromise) return qrLoadPromise;
    qrLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/src/js/vendor/qrcode.min.js";
      s.onload = () =>
        typeof root.qrcode === "function"
          ? resolve()
          : reject(new Error("QR library unavailable"));
      s.onerror = () => {
        qrLoadPromise = null;
        reject(new Error("Could not load QR generator"));
      };
      document.head.append(s);
    });
    return qrLoadPromise;
  }

  function buildQrCanvas(text, targetPx = 200, quietModules = 3) {
    if (typeof root.qrcode !== "function") return null;
    const qr = root.qrcode(0, "M");
    qr.addData(String(text || ""));
    qr.make();
    const count = qr.getModuleCount();
    const totalModules = count + quietModules * 2;
    const cell = Math.max(3, Math.floor(targetPx / totalModules));
    const size = totalModules * cell;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect((c + quietModules) * cell, (r + quietModules) * cell, cell, cell);
        }
      }
    }
    return canvas;
  }

  function triggerDownload(canvas, filename) {
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function renderParticipantPassCanvas(pass) {
    if (!pass?.gate_pass_code) throw new Error("Gate pass code missing");
    await ensureQrCode();
    const qrCanvas = buildQrCanvas(pass.gate_pass_code, 340, 3);
    if (!qrCanvas) throw new Error("Could not render QR code");

    const W = 680;
    const H = 900;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#070c08";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(46,216,84,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    ctx.fillStyle = "#2ed854";
    ctx.font = "700 18px Sora, Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 2027", W / 2, 66);

    ctx.fillStyle = "#f2f5f3";
    ctx.font = "700 32px Sora, Inter, sans-serif";
    ctx.fillText("PERSONAL GATE PASS", W / 2, 108);

    const segs = Array.isArray(pass.segments) ? pass.segments : [];
    const segText = segs.length
      ? segs.map((s) => s.event_name || s.event_slug).join(" · ")
      : String(pass.event_name || pass.event_slug || "Participant Pass");

    ctx.fillStyle = "rgba(46,216,84,0.12)";
    ctx.fillRect(48, 134, W - 96, 108);

    ctx.fillStyle = "#f2f5f3";
    ctx.font = "700 22px Sora, Inter, sans-serif";
    const subLine = [
      pass.participant_name || pass.full_name || "Participant",
      pass.exam_code ? "ID " + pass.exam_code : "",
    ]
      .filter(Boolean)
      .join(" · ");
    ctx.fillText(subLine.slice(0, 48), W / 2, 168);

    ctx.fillStyle = "#a9b8ad";
    ctx.font = "500 15px Inter, sans-serif";
    ctx.fillText(segText.slice(0, 64), W / 2, 200);
    if (segText.length > 64) {
      ctx.fillText(segText.slice(64, 126) + (segText.length > 126 ? "…" : ""), W / 2, 224);
    }

    const qrSize = 340;
    const qx = (W - qrSize) / 2;
    const qy = 272;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx - 18, qy - 18, qrSize + 36, qrSize + 36);
    ctx.drawImage(qrCanvas, qx, qy, qrSize, qrSize);

    ctx.fillStyle = "#2ed854";
    ctx.font = "700 28px monospace";
    ctx.fillText(pass.gate_pass_code, W / 2, qy + qrSize + 66);

    ctx.fillStyle = "#c7d2cb";
    ctx.font = "500 16px Inter, sans-serif";
    ctx.fillText(
      [pass.school, classLabel(pass.class)].filter(Boolean).join(" · ").slice(0, 54),
      W / 2,
      qy + qrSize + 102
    );

    ctx.fillStyle = "#2ed854";
    ctx.font = "700 16px Inter, sans-serif";
    ctx.fillText("PERSONAL DAILY PASS · MAX 1 SCAN PER DAY", W / 2, H - 54);

    return c;
  }

  async function downloadParticipantPassPng(pass, notifyFn) {
    if (!pass?.gate_pass_code) return false;
    try {
      const c = await renderParticipantPassCanvas(pass);
      triggerDownload(c, `gate-pass-${pass.exam_code || "participant"}-${pass.gate_pass_code}.png`);
      return true;
    } catch (x) {
      const msg = x?.message || "Could not load QR generator. Try again.";
      if (typeof notifyFn === "function") notifyFn(msg);
      else root.GlassUI?.toast?.(msg);
      return false;
    }
  }

  async function renderVolunteerPassCanvas(pass, logos) {
    if (!pass?.pass_id) throw new Error("Volunteer pass ID missing");
    await ensureQrCode();
    const qrCanvas = buildQrCanvas(pass.pass_id, 340, 3);
    if (!qrCanvas) throw new Error("Could not render QR code");

    const logoList = Array.isArray(logos)
      ? logos
      : [
          { src: "/public/icons/mark-transparent.webp" },
          { src: "/public/images/logos/scpsc-logo.webp" },
        ];
    const loadLogo = (l) =>
      new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = typeof l === "string" ? l : l.src;
      });
    const logoImgs = (await Promise.all(logoList.map(loadLogo))).filter(Boolean);

    const W = 760;
    const H = 1020;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#070c08";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(46,216,84,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    const logoH = 56;
    const logoGap = 18;
    const logoWs = logoImgs.map((im) => Math.min((im.width / im.height) * logoH, 150));
    const totalLogoW = logoWs.reduce((a, b) => a + b, 0) + logoGap * (logoImgs.length - 1 || 0);
    let lx = (W - totalLogoW) / 2;
    logoImgs.forEach((im, i) => {
      ctx.drawImage(im, lx, 34, logoWs[i], logoH);
      lx += logoWs[i] + logoGap;
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "#2ed854";
    ctx.font = "700 18px Sora, Inter, sans-serif";
    ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 2027", W / 2, 132);

    ctx.fillStyle = "#f2f5f3";
    ctx.font = "700 34px Sora, Inter, sans-serif";
    ctx.fillText("VOLUNTEER GATE PASS", W / 2, 176);

    const lines = [
      ["Full name", pass.full_name],
      ["School ID", pass.school_id],
      ["T-shirt size", pass.tshirt_size],
      ["Contact number", pass.contact_number],
      ["Department", pass.assigned_department],
      ["Shift", pass.assigned_shift],
    ].filter((x) => x[1]);

    ctx.font = "500 19px Inter, sans-serif";
    ctx.textAlign = "left";
    lines.forEach(([k, v], i) => {
      ctx.fillStyle = "#a9b8ad";
      ctx.fillText(k + ":", 70, 232 + i * 30);
      ctx.fillStyle = "#f2f5f3";
      ctx.fillText(String(v), 250, 232 + i * 30);
    });

    ctx.textAlign = "center";
    const qrSize = 300;
    const qx = (W - qrSize) / 2;
    const qy = 232 + lines.length * 30 + 24;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx - 18, qy - 18, qrSize + 36, qrSize + 36);
    ctx.drawImage(qrCanvas, qx, qy, qrSize, qrSize);

    ctx.fillStyle = "#2ed854";
    ctx.font = "700 27px monospace";
    ctx.fillText(pass.pass_id, W / 2, qy + qrSize + 64);

    ctx.fillStyle = "#c7d2cb";
    ctx.font = "500 16px Inter, sans-serif";
    ctx.fillText("Savar Cantonment Public School and College, Savar, Dhaka", W / 2, H - 72);

    ctx.fillStyle = "#2ed854";
    ctx.font = "700 16px Inter, sans-serif";
    ctx.fillText("4–6 FEB 2027 · VOLUNTEER (MAX 3 SCANS)", W / 2, H - 44);

    return c;
  }

  async function downloadVolunteerPassPng(pass, logos, notifyFn) {
    if (!pass?.pass_id) return false;
    try {
      const c = await renderVolunteerPassCanvas(pass, logos);
      triggerDownload(c, `volunteer-gate-pass-${pass.pass_id}.png`);
      return true;
    } catch (x) {
      const msg = x?.message || "Could not load QR generator. Try again.";
      if (typeof notifyFn === "function") notifyFn(msg);
      else root.GlassUI?.toast?.(msg);
      return false;
    }
  }

  root.PassCard = {
    classLabel,
    ensureQrCode,
    buildQrCanvas,
    renderParticipantPassCanvas,
    downloadParticipantPassPng,
    renderVolunteerPassCanvas,
    downloadVolunteerPassPng,
  };
})(window);
