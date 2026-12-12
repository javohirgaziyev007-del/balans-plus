const MAX_NAME_LEN = 100;
const MAX_PHONE_LEN = 25;
const MAX_SERVICE_LEN = 120;
const MAX_COMMENT_LEN = 1000;
const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body);
  }

  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", () => reject(new Error("READ_ERROR")));
  });
}

function isValidPhone(phone) {
  if (!/^\+?[\d\s\-()]{7,25}$/.test(phone)) {
    return false;
  }
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Faqat POST so‘rovi qabul qilinadi." });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const status = err.message === "BODY_TOO_LARGE" ? 413 : 400;
    return sendJson(res, status, { ok: false, error: "Ma’lumot formati noto‘g‘ri." });
  }

  // Ko'rinmas tuzoq (honeypot) maydoni: botlar to'ldirsa, Telegram'ga yubormasdan to'xtatamiz
  const honeypot = typeof body.website === "string" ? body.website.trim() : "";
  if (honeypot.length > 0) {
    return sendJson(res, 200, { ok: true });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const serviceType = typeof body.serviceType === "string" ? body.serviceType.trim() : "";
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";

  if (fullName.length < 2 || fullName.length > MAX_NAME_LEN) {
    return sendJson(res, 400, {
      ok: false,
      error: `Ism 2 dan ${MAX_NAME_LEN} belgigacha bo‘lishi kerak.`
    });
  }

  if (phone.length > MAX_PHONE_LEN || !isValidPhone(phone)) {
    return sendJson(res, 400, {
      ok: false,
      error: "Telefon raqamini to‘g‘ri formatda kiriting (masalan: +998 90 123 45 67)."
    });
  }

  if (serviceType.length < 2 || serviceType.length > MAX_SERVICE_LEN) {
    return sendJson(res, 400, {
      ok: false,
      error: "Xizmat turini tanlang."
    });
  }

  if (comment.length > MAX_COMMENT_LEN) {
    return sendJson(res, 400, {
      ok: false,
      error: `Izoh ${MAX_COMMENT_LEN} belgidan oshmasligi kerak.`
    });
  }

  const botToken = process.env.BOT_TOKEN;
  const chatId = process.env.CHAT_ID;

  if (!botToken || !chatId) {
    return sendJson(res, 500, {
      ok: false,
      error: "Server sozlamalari to‘liq emas (.env da BOT_TOKEN va CHAT_ID kerak)."
    });
  }

  const text = [
    "Yangi ariza",
    "",
    `Ism: ${fullName}`,
    `Telefon: ${phone}`,
    `Xizmat: ${serviceType}`,
    `Izoh: ${comment || "Ko‘rsatilmagan"}`
  ].join("\n");

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text
      })
    });

    if (!tgRes.ok) {
      return sendJson(res, 502, {
        ok: false,
        error: "Telegramga yuborishda xatolik yuz berdi."
      });
    }

    return sendJson(res, 200, { ok: true });
  } catch {
    return sendJson(res, 502, {
      ok: false,
      error: "Telegram serveri bilan bog‘lanib bo‘lmadi."
    });
  }
}
