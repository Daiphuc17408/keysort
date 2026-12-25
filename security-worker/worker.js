/**
 * KeySort Security Relay & Vietnam VietQR Auto-Checkout (Cloudflare Worker)
 *
 * Handles:
 *   1. GET  /geo            -> Detects visitor country via Cloudflare CF-IPCountry (VN vs International)
 *   2. POST /vn-order       -> Creates a 100,000 VND MB Bank VietQR order with unique transfer code KS-XXXXXX
 *   3. GET  /vn-order?code= -> Polls order status; returns KS-VN-XXXX-XXXX-XXXX once paid
 *   4. POST /webhook/sepay  -> Auto-approves SePay/Casso MB Bank transfer webhooks & issues key in KV
 *   5. POST /verify         -> Verifies KS-VN-* keys from KV (max 3 devices) OR relays Gumroad keys
 *   6. GET  /action         -> One-click signed Approve / Revoke links from security alert emails
 *
 * Required Wrangler Secrets:
 *   - GUMROAD_PRODUCT_ID    (e.g. R4vA7qx_VM5y6OVsXb0gBA==)
 *   - SIGNING_SECRET        (random 32+ char string for HMAC links)
 *   - SEPAY_WEBHOOK_SECRET  (optional; matches SePay Authorization Apikey header)
 *   - RESEND_API_KEY        (optional; from resend.com free tier)
 *   - ALERT_FROM_EMAIL      (optional; e.g. security@yourdomain.com)
 *
 * Required KV Namespace Binding:
 *   - KEYSORT_KV
 */

const GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
const MAX_DEVICES = 3;

// Vietnam VietQR MB Bank settings
const VN_BANK_CODE = "MB";
const VN_ACCOUNT_NUMBER = "89718092006";
const VN_ACCOUNT_NAME = "NGUYEN DAI PHUC";
const VN_PRICE_VND = 100000;
const ORDER_TTL_SECONDS = 60 * 60 * 24; // 24 hours

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function randomAlphabet(len) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O/1/I
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[buf[i] % chars.length];
  }
  return out;
}

function generateOrderCode() {
  return `KS${randomAlphabet(6)}`;
}

function generateVnLicenseKey() {
  return `KS-VN-${randomAlphabet(4)}-${randomAlphabet(4)}-${randomAlphabet(4)}`;
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendEmail(env, to, subject, html) {
  if (!env.RESEND_API_KEY || !env.ALERT_FROM_EMAIL || !to) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.ALERT_FROM_EMAIL,
        to: [to],
        subject,
        html,
      }),
    });
  } catch {
    // Email failure must never block payment/license verification
  }
}

async function sendSecurityEmail(env, to, reason, deviceName, country, ip, approveUrl, revokeUrl) {
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f1219;color:#e4e4e7;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#fbbf24;">KeySort Security Alert</h2>
      <p style="font-size:14px;line-height:1.5;color:#d4d4d8;">
        Unusual login detected on your KeySort Pro license key: <strong>${escapeHtml(reason)}</strong>
      </p>
      <ul style="font-size:13px;line-height:1.7;background:#181c26;padding:12px 28px;border-radius:8px;list-style:disc;">
        <li><strong>Device:</strong> ${escapeHtml(deviceName)}</li>
        <li><strong>Location:</strong> ${escapeHtml(country || "Unknown")} (${escapeHtml(ip || "Unknown")})</li>
        <li><strong>Time (UTC):</strong> ${new Date().toISOString()}</li>
      </ul>
      <p style="font-size:14px;color:#d4d4d8;">Was this you?</p>
      <div style="display:flex;gap:12px;margin-top:16px;">
        <a href="${approveUrl}" style="background:#10b981;color:#052e16;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px;font-size:13px;">Yes, it was me</a>
        <a href="${revokeUrl}" style="background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px;font-size:13px;">No — Revoke this device</a>
      </div>
    </div>`;
  await sendEmail(env, to, `KeySort Security Alert: ${reason}`, html);
}

async function sendVnKeyEmail(env, to, orderCode, licenseKey) {
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f1219;color:#e4e4e7;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#fbbf24;">Cảm ơn bạn đã mua KeySort Pro!</h2>
      <p style="font-size:14px;line-height:1.6;color:#d4d4d8;">
        Thanh toán cho đơn <strong>${escapeHtml(orderCode)}</strong> (100.000đ) đã được xác nhận tự động.
      </p>
      <div style="background:#181c26;border:1px solid #f59e0b55;padding:16px;border-radius:10px;text-align:center;margin:16px 0;">
        <div style="font-size:11px;color:#a1a1aa;margin-bottom:6px;">LICENSE KEY (TỐI ĐA 3 THIẾT BỊ • TRỌN ĐỜI)</div>
        <div style="font-family:monospace;font-size:20px;font-weight:700;color:#fbbf24;letter-spacing:1px;">${escapeHtml(licenseKey)}</div>
      </div>
      <p style="font-size:13px;color:#a1a1aa;">
        Mở KeySort → nhấn nút <strong>Dùng thử / Nâng cấp</strong> ở góc trên → dán key vào ô kích hoạt.
      </p>
    </div>`;
  await sendEmail(env, to, `KeySort Pro License Key — ${orderCode}`, html);
}

function buildVietQrUrl(amount, addInfo) {
  const params = new URLSearchParams({
    amount: String(amount),
    addInfo,
    accountName: VN_ACCOUNT_NAME,
  });
  return `https://img.vietqr.io/image/${VN_BANK_CODE}-${VN_ACCOUNT_NUMBER}-compact2.png?${params.toString()}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 1. Geo detection for dynamic pricing (VN = 100,000 VND VietQR, else = $19 Gumroad)
    if (request.method === "GET" && url.pathname === "/geo") {
      const country = (request.cf?.country || request.headers.get("CF-IPCountry") || "US").toUpperCase();
      const isVn = country === "VN";
      return jsonResponse({
        country,
        is_vn: isVn,
        mode: isVn ? "vietqr_mb" : "gumroad_usd",
        price_display: isVn ? "100.000đ" : "$19",
      });
    }

    // 2. Create a pending Vietnam VietQR MB Bank order
    if (request.method === "POST" && url.pathname === "/vn-order") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        body = {};
      }
      const email = String(body.email || "").trim().slice(0, 160) || null;
      const code = generateOrderCode();
      const order = {
        code,
        amount: VN_PRICE_VND,
        email,
        status: "pending",
        license_key: null,
        created_at: new Date().toISOString(),
        paid_at: null,
      };
      await env.KEYSORT_KV.put(`order:${code}`, JSON.stringify(order), {
        expirationTtl: ORDER_TTL_SECONDS,
      });
      return jsonResponse({
        code,
        amount: VN_PRICE_VND,
        bank_code: VN_BANK_CODE,
        account_number: VN_ACCOUNT_NUMBER,
        account_name: VN_ACCOUNT_NAME,
        qr_url: buildVietQrUrl(VN_PRICE_VND, code),
        status: "pending",
      });
    }

    // 3. Poll Vietnam order status (landing page checks every 3s)
    if (request.method === "GET" && url.pathname === "/vn-order") {
      const code = (url.searchParams.get("code") || "").trim().toUpperCase();
      if (!/^KS[A-Z0-9]{6}$/.test(code)) {
        return jsonResponse({ error: "Invalid order code." }, 400);
      }
      const order = await env.KEYSORT_KV.get(`order:${code}`, "json");
      if (!order) {
        return jsonResponse({ error: "Order not found or expired." }, 404);
      }
      return jsonResponse({
        code: order.code,
        status: order.status,
        amount: order.amount,
        license_key: order.status === "paid" ? order.license_key : null,
        paid_at: order.paid_at,
        max_devices: MAX_DEVICES,
      });
    }

    // 4. Auto-approve webhook for SePay / Casso (MB Bank transfer notifications)
    if (request.method === "POST" && url.pathname === "/webhook/sepay") {
      if (env.SEPAY_WEBHOOK_SECRET) {
        const auth = request.headers.get("Authorization") || "";
        const expectedAuth = `Apikey ${env.SEPAY_WEBHOOK_SECRET}`;
        if (auth !== expectedAuth && auth !== env.SEPAY_WEBHOOK_SECRET) {
          return jsonResponse({ success: false, message: "Unauthorized webhook." }, 401);
        }
      }

      let payload;
      try {
        payload = await request.json();
      } catch {
        return jsonResponse({ success: false, message: "Invalid JSON payload." }, 400);
      }

      // Normalize both SePay (single object) and Casso ({ data: [...] }) payloads
      const transactions = Array.isArray(payload?.data) ? payload.data : [payload];
      const issued = [];

      for (const tx of transactions) {
        const amount = Number(tx?.transferAmount ?? tx?.amount ?? 0);
        const rawText = String(tx?.content ?? tx?.description ?? tx?.code ?? "").toUpperCase();
        const match = rawText.match(/KS[A-Z0-9]{6}/);
        if (!match || amount < VN_PRICE_VND) continue;

        const code = match[0];
        const orderKey = `order:${code}`;
        const order = await env.KEYSORT_KV.get(orderKey, "json");
        if (!order || order.status === "paid") continue;

        const licenseKey = generateVnLicenseKey();
        const paidAt = new Date().toISOString();
        order.status = "paid";
        order.license_key = licenseKey;
        order.paid_at = paidAt;
        order.tx_id = tx?.id ?? tx?.referenceCode ?? null;
        order.tx_amount = amount;

        // Keep paid order record for 30 days so buyer can reload and copy key
        await env.KEYSORT_KV.put(orderKey, JSON.stringify(order), {
          expirationTtl: 60 * 60 * 24 * 30,
        });

        // Store permanent license record for desktop verification
        const licRecord = {
          key: licenseKey,
          order_code: code,
          email: order.email,
          source: "vietqr_mb",
          amount_vnd: amount,
          paid_at: paidAt,
          max_devices: MAX_DEVICES,
          revoked_global: false,
          devices: {},
          revoked: {},
        };
        await env.KEYSORT_KV.put(`vnkey:${licenseKey}`, JSON.stringify(licRecord));

        if (order.email) {
          await sendVnKeyEmail(env, order.email, code, licenseKey);
        }
        issued.push({ code, license_key: licenseKey });
      }

      return jsonResponse({ success: true, issued });
    }

    // 5. One-click email action: approve or revoke a device
    if (request.method === "GET" && url.pathname === "/action") {
      const keyHash = url.searchParams.get("k") || "";
      const deviceId = url.searchParams.get("d") || "";
      const decision = url.searchParams.get("a") || "";
      const sig = url.searchParams.get("s") || "";
      const isVn = url.searchParams.get("v") === "1";
      const expected = await hmacHex(env.SIGNING_SECRET, `${keyHash}:${deviceId}:${decision}`);

      if (!sig || sig !== expected || !["approve", "revoke"].includes(decision)) {
        return new Response("Invalid or expired security link.", { status: 403 });
      }

      const recordKey = isVn ? `vnkey:${keyHash}` : `lic:${keyHash}`;
      const record = (await env.KEYSORT_KV.get(recordKey, "json")) || { devices: {}, revoked: {} };

      if (decision === "revoke") {
        record.revoked[deviceId] = new Date().toISOString();
        delete record.devices[deviceId];
      } else {
        record.devices[deviceId] = { ...(record.devices[deviceId] || {}), trusted: true };
      }

      await env.KEYSORT_KV.put(recordKey, JSON.stringify(record));
      const title = decision === "revoke" ? "Device Disabled" : "Device Confirmed";
      const body =
        decision === "revoke"
          ? "That device has been revoked and will be signed out on its next verification check."
          : "Thanks for confirming. That device is now marked as trusted.";
      return new Response(
        `<html><body style="font-family:system-ui,sans-serif;background:#0f1219;color:#e4e4e7;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><div style="max-width:420px;text-align:center;padding:32px;background:#181c26;border-radius:16px;"><h2>${title}</h2><p style="color:#a1a1aa;">${body}</p></div></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    // 6. License verification relay called by KeySort desktop (supports BOTH KS-VN-* and Gumroad keys)
    if (request.method === "POST" && url.pathname === "/verify") {
      const form = await request.formData();
      const licenseKey = String(form.get("license_key") || "").trim();
      const increment = String(form.get("increment_uses_count") || "false");
      const deviceId = String(form.get("device_id") || "unknown");
      const deviceName = String(form.get("device_name") || "Unknown device");

      if (licenseKey.length < 8) {
        return jsonResponse({ success: false, message: "Invalid license key." }, 400);
      }

      const country = request.headers.get("CF-IPCountry") || "Unknown";
      const ip = request.headers.get("CF-Connecting-IP") || "Unknown";

      // 6a. Vietnam VietQR-issued keys (KS-VN-XXXX-XXXX-XXXX)
      if (licenseKey.toUpperCase().startsWith("KS-VN-")) {
        const normalizedKey = licenseKey.toUpperCase();
        const recordKey = `vnkey:${normalizedKey}`;
        const record = await env.KEYSORT_KV.get(recordKey, "json");

        if (!record) {
          return jsonResponse({ success: false, message: "License key not found." }, 404);
        }
        if (record.revoked_global || record.revoked?.[deviceId]) {
          return jsonResponse({
            success: false,
            revoked: true,
            message: "This license or device was disabled by the owner.",
          });
        }

        const existingDevices = Object.keys(record.devices || {});
        const prevDevice = record.devices?.[deviceId] || null;
        const isNewDevice = !prevDevice;
        const maxDev = record.max_devices || MAX_DEVICES;

        if (isNewDevice && existingDevices.length >= maxDev) {
          return jsonResponse({
            success: false,
            uses: existingDevices.length,
            message: `Activation limit reached (${maxDev} devices).`,
          });
        }

        const countryChanged = Boolean(prevDevice && prevDevice.country && prevDevice.country !== country);
        const ipChanged = Boolean(prevDevice && prevDevice.ip && prevDevice.ip !== ip);

        let alertReason = null;
        let suspiciousAlert = null;
        if (isNewDevice && existingDevices.length >= 1) {
          alertReason = "New device login";
          suspiciousAlert = `New device "${deviceName}" (${country} • ${ip}) activated this license.`;
        } else if (countryChanged) {
          alertReason = `Country changed (${prevDevice.country} → ${country})`;
          suspiciousAlert = `Login location changed from ${prevDevice.country} to ${country} (${ip}) on "${deviceName}".`;
        } else if (ipChanged) {
          alertReason = "IP address changed";
          suspiciousAlert = `IP address changed from ${prevDevice.ip} to ${ip} (${country}) on "${deviceName}".`;
        }

        if (increment === "true" || !isNewDevice) {
          record.devices = record.devices || {};
          record.devices[deviceId] = {
            deviceName,
            country,
            ip,
            lastSeen: new Date().toISOString(),
            trusted: prevDevice?.trusted || existingDevices.length === 0,
          };
          await env.KEYSORT_KV.put(recordKey, JSON.stringify(record));
        }

        if (alertReason && record.email) {
          const approveSig = await hmacHex(env.SIGNING_SECRET, `${normalizedKey}:${deviceId}:approve`);
          const revokeSig = await hmacHex(env.SIGNING_SECRET, `${normalizedKey}:${deviceId}:revoke`);
          const approveUrl = `${url.origin}/action?v=1&k=${encodeURIComponent(normalizedKey)}&d=${encodeURIComponent(deviceId)}&a=approve&s=${approveSig}`;
          const revokeUrl = `${url.origin}/action?v=1&k=${encodeURIComponent(normalizedKey)}&d=${encodeURIComponent(deviceId)}&a=revoke&s=${revokeSig}`;
          await sendSecurityEmail(env, record.email, alertReason, deviceName, country, ip, approveUrl, revokeUrl);
        }

        return jsonResponse({
          success: true,
          uses: Object.keys(record.devices || {}).length,
          purchase: {
            email: record.email || null,
            refunded: false,
            disputed: false,
            chargebacked: false,
          },
          last_location: country,
          last_ip: ip,
          suspicious_alert: suspiciousAlert,
        });
      }

      // 6b. International Gumroad keys
      const keyHash = (await hmacHex(env.SIGNING_SECRET, licenseKey)).slice(0, 24);
      const recordKey = `lic:${keyHash}`;
      const record = (await env.KEYSORT_KV.get(recordKey, "json")) || { devices: {}, revoked: {} };

      if (record.revoked[deviceId]) {
        return jsonResponse({
          success: false,
          revoked: true,
          message: "This device was disabled by the license owner.",
        });
      }

      const gumroadBody = new URLSearchParams({
        product_id: env.GUMROAD_PRODUCT_ID,
        license_key: licenseKey,
        increment_uses_count: increment,
      });

      const upstream = await fetch(GUMROAD_VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: gumroadBody.toString(),
      });
      const data = await upstream.json();

      if (!data.success) {
        return jsonResponse(data, upstream.status);
      }

      const existingDevices = Object.keys(record.devices);
      const prevDevice = record.devices[deviceId] || null;
      const isNewDevice = !prevDevice;
      const countryChanged = Boolean(prevDevice && prevDevice.country && prevDevice.country !== country);
      const ipChanged = Boolean(prevDevice && prevDevice.ip && prevDevice.ip !== ip);

      let alertReason = null;
      let suspiciousAlert = null;
      if (isNewDevice && existingDevices.length >= 1) {
        alertReason = "New device login";
        suspiciousAlert = `New device "${deviceName}" (${country} • ${ip}) activated this license.`;
      } else if (countryChanged) {
        alertReason = `Country changed (${prevDevice.country} → ${country})`;
        suspiciousAlert = `Login location changed from ${prevDevice.country} to ${country} (${ip}) on "${deviceName}".`;
      } else if (ipChanged) {
        alertReason = "IP address changed";
        suspiciousAlert = `IP address changed from ${prevDevice.ip} to ${ip} (${country}) on "${deviceName}".`;
      }

      record.devices[deviceId] = {
        deviceName,
        country,
        ip,
        lastSeen: new Date().toISOString(),
        trusted: prevDevice?.trusted || existingDevices.length === 0,
      };
      await env.KEYSORT_KV.put(recordKey, JSON.stringify(record));

      if (alertReason) {
        const approveSig = await hmacHex(env.SIGNING_SECRET, `${keyHash}:${deviceId}:approve`);
        const revokeSig = await hmacHex(env.SIGNING_SECRET, `${keyHash}:${deviceId}:revoke`);
        const approveUrl = `${url.origin}/action?k=${keyHash}&d=${encodeURIComponent(deviceId)}&a=approve&s=${approveSig}`;
        const revokeUrl = `${url.origin}/action?k=${keyHash}&d=${encodeURIComponent(deviceId)}&a=revoke&s=${revokeSig}`;
        await sendSecurityEmail(
          env,
          data.purchase?.email,
          alertReason,
          deviceName,
          country,
          ip,
          approveUrl,
          revokeUrl,
        );
      }

      return jsonResponse({
        ...data,
        last_location: country,
        last_ip: ip,
        suspicious_alert: suspiciousAlert,
      });
    }

    return new Response("KeySort Relay & VietQR Checkout OK", { status: 200, headers: CORS_HEADERS });
  },
};
