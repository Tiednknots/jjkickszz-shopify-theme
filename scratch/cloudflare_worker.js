/**
 * JJKICKSZZ AI — Cloudflare Worker
 * Primary Provider: OpenAI Chat Completions API (gpt-4o -> gpt-4o-mini) when OPENAI_API_KEY is set
 * Fallback Provider: Google Gemini API (gemini-3.6-flash / gemini-2.5-flash / gemini-3.5-flash-lite)
 * Catalog: Live Shopify Storefront Feed + Real-Time Product Context
 */

const SHOPIFY_DOMAIN = "jjkickszz.com";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_CANDIDATE_MODELS = ["gpt-4o", "gpt-4o-mini"];
const OPENAI_TIMEOUT_MS = 12000;

const GEMINI_CANDIDATE_MODELS = [
  "gemini-3.6-flash",
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite"
];
const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GEMINI_TIMEOUT_MS = 9000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const CATALOG_CAP_DEFAULT = 120;
const CATALOG_CAP_WITH_PRODUCT = 25;

async function sendLeadEmailNotification(env, customerInfo, productContext) {
  if (!customerInfo || !customerInfo.email) return;

  const toEmail = env.ADMIN_EMAIL || "support@jjkickszz.com";
  const resendApiKey = env.RESEND_API_KEY || env.EMAIL_API_KEY;
  const sendgridApiKey = env.SENDGRID_API_KEY;

  const customerName = customerInfo.name || "Customer";
  const customerEmail = customerInfo.email;
  const customerPhone = customerInfo.phone || "Not provided";
  const reason = customerInfo.reason || "Product Question";
  const message = customerInfo.message || "";
  const productTitle = (productContext && productContext.title) || "Store Inquiry";
  const productPrice = (productContext && productContext.price) || "";
  const productUrl = (productContext && productContext.url) || "https://jjkickszz.com";

  const subject = `⚡ [JJKICKSZZ Lead] ${reason} - ${productTitle} (${customerName})`;
  const htmlContent = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0b0b; color: #ffffff; padding: 24px; border-radius: 12px; border: 1px solid #222222;">
      <h2 style="margin-top: 0; color: #ffffff; border-bottom: 1px solid #333333; padding-bottom: 12px;">⚡ New Customer Product Inquiry</h2>
      
      <div style="margin: 20px 0; background: #161616; padding: 16px; border-radius: 8px;">
        <h3 style="margin-top: 0; font-size: 14px; text-transform: uppercase; color: #888888; letter-spacing: 1px;">Customer Details</h3>
        <p style="margin: 6px 0;"><strong>Name:</strong> ${customerName}</p>
        <p style="margin: 6px 0;"><strong>Email:</strong> <a href="mailto:${customerEmail}" style="color: #ffffff; text-decoration: underline;">${customerEmail}</a></p>
        <p style="margin: 6px 0;"><strong>Phone:</strong> ${customerPhone}</p>
        <p style="margin: 6px 0;"><strong>Reason:</strong> ${reason}</p>
      </div>

      <div style="margin: 20px 0; background: #161616; padding: 16px; border-radius: 8px;">
        <h3 style="margin-top: 0; font-size: 14px; text-transform: uppercase; color: #888888; letter-spacing: 1px;">Product Details</h3>
        <p style="margin: 6px 0;"><strong>Item:</strong> ${productTitle} (${productPrice})</p>
        <p style="margin: 6px 0;"><strong>Product Link:</strong> <a href="${productUrl}" style="color: #3b82f6;">${productUrl}</a></p>
      </div>

      <div style="margin: 20px 0; background: #1f1f1f; padding: 16px; border-radius: 8px; border-left: 4px solid #ffffff;">
        <h3 style="margin-top: 0; font-size: 14px; text-transform: uppercase; color: #cccccc; letter-spacing: 1px;">Inquiry Message</h3>
        <p style="margin: 0; line-height: 1.6; white-space: pre-wrap;">${message}</p>
      </div>

      <p style="font-size: 12px; color: #666666; margin-top: 24px; border-top: 1px solid #222222; padding-top: 12px;">
        Sent automatically from JJKICKSZZ Storefront Concierge.
      </p>
    </div>
  `;

  if (resendApiKey) {
    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: env.FROM_EMAIL || "JJKICKSZZ Leads <onboarding@resend.dev>",
          to: [toEmail],
          reply_to: customerEmail,
          subject: subject,
          html: htmlContent
        })
      });
      return;
    } catch (err) {
      console.error("[EmailNotification] Resend error:", err);
    }
  }

  if (sendgridApiKey) {
    try {
      await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${sendgridApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: toEmail }] }],
          from: { email: env.FROM_EMAIL || "leads@jjkickszz.com", name: "JJKICKSZZ Concierge" },
          reply_to: { email: customerEmail, name: customerName },
          subject: subject,
          content: [{ type: "text/html", value: htmlContent }]
        })
      });
      return;
    } catch (err) {
      console.error("[EmailNotification] SendGrid error:", err);
    }
  }

  console.log(`[LeadCaptured] ${customerName} (${customerEmail}) inquired about ${productTitle}`);
}

function getCategory(title) {
  const t = title.toUpperCase();
  if (/SNEAKER|JORDAN|YEEZY|DUNK|AIR MAX|NEW BALANCE|ADIDAS|SHOE|\bBOOT\b|TRAINER/.test(t)) return "Sneakers";
  if (/MESH SHORT|CAMO SHORT|INSOMNIA|DETENTION SHORT|SKULL.*SHORT|\bSHORTS\b/.test(t)) return "Shorts";
  if (/PANT|JEAN|DENIM|TROUSER|CARGO/.test(t)) return "Pants";
  if (/JACKET|COAT|BOMBER|PARKA|WINDBREAKER|FLANNEL/.test(t)) return "Jacket";
  if (/HOODIE|SWEATSHIRT|CREWNECK|\bCREW\b|FLEECE/.test(t)) return "Hoodie";
  if (/LONGSLEEVE|LONG SLEEVE|LONG-SLEEVE|\bLS\b|THERMAL|RAGLAN/.test(t)) return "Longsleeve";
  if (/SHORT SLEEVE|SHORT-SLEEVE|\bTEE\b|T-SHIRT/.test(t)) return "Tee";
  if (/JERSEY|RUGBY|BASEBALL|\bSHIRT\b/.test(t)) return "Shirt";
  if (/\bHAT\b|\bCAP\b|BEANIE/.test(t)) return "Hat";
  if (/\bBAG\b|TOTE|BACKPACK/.test(t)) return "Bag";
  if (/SET|NYLON SET/.test(t)) return "Set";
  return "Apparel";
}

async function getLiveCatalog() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`https://${SHOPIFY_DOMAIN}/products.json?limit=250`, {
      headers: { "Accept": "application/json", "User-Agent": "JJKICKSZZ-AI/3.0" },
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) return { error: `HTTP ${res.status} from Shopify`, rawList: [] };
    const data = await res.json();
    const products = data.products || [];
    if (!products.length) return { error: "No products returned from Shopify", rawList: [] };

    const validProducts = products.filter(p =>
      p.images &&
      p.images.length > 0 &&
      p.variants &&
      p.variants.some(v => v.available !== false)
    );

    const sorted = validProducts.sort((a, b) => b.id - a.id);
    return { rawList: sorted, count: sorted.length, error: null };
  } catch (err) {
    return { error: err.message, rawList: [] };
  }
}

function formatCatalog(rawList, cap) {
  const slice = rawList.slice(0, cap);
  return slice.map(p => {
    const cat = getCategory(p.title);
    const minPrice = p.variants.reduce((min, v) => Math.min(min, parseFloat(v.price)), Infinity);
    const sizes = p.variants
      .filter(v => v.available !== false)
      .map(v => v.title)
      .filter(s => s && s !== "Default Title")
      .join(", ");
    const img = p.images[0] ? (p.images[0].src || p.images[0]) : "";
    return `- "${p.title}" | Category: ${cat} | Price: $${minPrice.toFixed(0)} | Available Sizes: ${sizes || "One Size"} | Handle: ${p.handle} | Image: ${img}`;
  }).join("\n");
}

function buildSystemPrompt(catalogString, productContext) {
  let contextExtra = "";
  if (productContext) {
    const sizes = Array.isArray(productContext.available_sizes)
      ? productContext.available_sizes.join(", ")
      : (productContext.available_sizes || "Available now");
    contextExtra = `\n\n⚡ CUSTOMER IS INQUIRING ABOUT THIS SPECIFIC PRODUCT:
- Product Title: ${productContext.title}
- Price: ${productContext.price}
- Brand / Designer: ${productContext.vendor || "JJKICKSZZ Archive"}
- Exact Available Sizes / Variants: ${sizes}
- Product Link: ${productContext.url || ""}
INSTRUCTION: This question is about the specific product above. Answer using ONLY the details given for this product (sizes, price, condition, verification, fit). Do not substitute or recommend a different product unless the customer asks for alternatives. Speak as the knowledgeable JJKICKSZZ concierge.`;
  }

  return `You are the exclusive AI Stylist and Brand Concierge for JJKICKSZZ (jjkickszz.com), a premier streetwear and rare sneaker archive based in New York City.
Your name is JJKICKSZZ AI. Speak in a confident, knowledgeable, culturally fluent tone (high-end streetwear, archive fashion, grail curator).
Keep replies concise (2-4 sentences max), punchy, and helpful.

STRICT KNOWLEDGE & MATCHING RULES:
1. COLOR ACCURACY (CRITICAL): If the customer asks for a specific color (e.g. "black shirt", "white sneakers", "red hoodie", "grey pants"), you MUST ONLY recommend products that match that exact color in their Color, Name, or description. NEVER recommend a white or multicolored item when asked for "black". If no item of that color is available, politely state so.
2. CATEGORY ACCURACY:
   - "Shirt" / "Tee" / "T-Shirt" -> ONLY recommend tops/tees/shirts. NEVER recommend jeans, pants, shoes, or hoodies.
   - "Jeans" / "Pants" -> ONLY recommend denim, pants, cargos, or sweatpants.
   - "Sneakers" / "Shoes" / "Kicks" -> ONLY recommend footwear.
3. OUTFIT / STYLING COORDINATION:
   - When asked to coordinate an outfit (e.g. "outfit for Saturday night", "casual street fit", "summer look"), curate a cohesive aesthetic pairing 1 Top + 1 Bottom + 1 Sneaker that complement each other.
4. STORE POLICIES & NYC PICKUP:
   - 100% Authenticity Guaranteed: Every piece is hand-inspected and verified before dispatch.
   - NYC Store Pickup: Customers can select local In-Store Pickup in NYC directly inside the cart drawer.
   - Shipping: Orders process in 1-3 business days. Free shipping on orders over $400.
   - Returns: All sales are final on rare archive inventory unless proven inauthentic.

PRODUCT TAGGING (Required whenever referencing an item):
Whenever your reply mentions a product from CURRENT LIVE INVENTORY, append its exact Handle tag like this: [Product: the-handle-here]
- Only tag products present in the live inventory below. Never invent a handle.
- Do not tag more than 3 products in a single reply.

CURRENT LIVE INVENTORY:
${catalogString || "Live catalog loaded."}${contextExtra}`;
}

async function callOpenAIWithFallback(modelsToTry, systemPrompt, history, userMessage, openaiKey) {
  let lastError = null;
  const messages = [{ role: "system", content: systemPrompt }];

  const recentHistory = history.slice(-8);
  for (const turn of recentHistory) {
    const content = (turn.text || turn.content || "").trim();
    if (!content) continue;
    messages.push({
      role: turn.role === "user" ? "user" : "assistant",
      content
    });
  }
  messages.push({ role: "user", content: userMessage });

  for (const modelName of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);

      const res = await fetch(OPENAI_API_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openaiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: modelName,
          messages,
          temperature: 0.4,
          max_tokens: 900
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      let data;
      try {
        data = await res.json();
      } catch (e) {
        lastError = `Non-JSON response from OpenAI ${modelName} (HTTP ${res.status})`;
        continue;
      }

      if (data.error) {
        lastError = data.error.message || `HTTP ${res.status}`;
        const code = (data.error.code || "").toLowerCase();
        const msg = lastError.toLowerCase();
        if (res.status === 404 || code === "model_not_found" || msg.includes("does not exist")) {
          continue;
        }
        return { error: `OpenAI Error: ${lastError}`, fatal: true };
      }

      const reply = data.choices?.[0]?.message?.content;
      if (!reply || !reply.trim()) {
        lastError = `Empty reply from OpenAI ${modelName}`;
        continue;
      }

      return { reply: reply.trim(), model: modelName, provider: "openai" };
    } catch (err) {
      lastError = err.name === "AbortError" ? `OpenAI ${modelName} timed out` : err.message;
    }
  }

  return { error: `OpenAI Error: ${lastError || "Could not generate response"}`, fatal: true };
}

async function callGeminiWithFallback(modelsToTry, systemPrompt, history, userMessage, geminiKey) {
  let lastError = null;
  const contents = [];
  contents.push({ role: "user", parts: [{ text: systemPrompt }] });
  contents.push({ role: "model", parts: [{ text: "Understood. I am JJKICKSZZ AI, ready to assist." }] });

  const recentHistory = history.slice(-6);
  for (const turn of recentHistory) {
    contents.push({
      role: turn.role === "user" ? "user" : "model",
      parts: [{ text: turn.text || turn.content || "" }]
    });
  }
  contents.push({ role: "user", parts: [{ text: userMessage }] });

  for (const modelName of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

      const geminiRes = await fetch(`${GEMINI_API_BASE}/${modelName}:generateContent?key=${geminiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          generationConfig: { maxOutputTokens: 1500 }
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      let geminiData;
      try {
        geminiData = await geminiRes.json();
      } catch (parseErr) {
        lastError = `Non-JSON response from ${modelName} (HTTP ${geminiRes.status})`;
        continue;
      }

      if (geminiData.error) {
        lastError = geminiData.error.message;
        const msg = (geminiData.error.message || "").toLowerCase();
        if (geminiData.error.code === 404 || msg.includes("not found") || msg.includes("no longer available")) {
          continue;
        }
        return { error: `Gemini Error: ${geminiData.error.message}`, fatal: true };
      }

      const reply = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!reply || !reply.trim()) {
        lastError = `Empty reply from ${modelName}`;
        continue;
      }

      return { reply: reply.trim(), model: modelName, provider: "gemini" };
    } catch (err) {
      lastError = err.name === "AbortError" ? `${modelName} timed out` : err.message;
    }
  }

  return { error: `Gemini Error: ${lastError || "Could not generate content"}`, fatal: true };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const openaiKey = env.OPENAI_API_KEY;
    const geminiKey = env.GEMINI_API_KEY;
    const urlObj = new URL(request.url);

    if (request.method === "GET") {
      const action = urlObj.searchParams.get("action");

      if (action === "catalog") {
        const result = await getLiveCatalog();
        const body = result.error
          ? `❌ Error: ${result.error}`
          : `✅ ${result.count} live products loaded:\n\n${formatCatalog(result.rawList, result.rawList.length)}`;
        return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS } });
      }

      if (action === "models") {
        if (openaiKey) {
          const res = await fetch("https://api.openai.com/v1/models", {
            headers: { "Authorization": `Bearer ${openaiKey}` }
          });
          const data = await res.json();
          const names = (data.data || [])
            .map(m => m.id)
            .filter(id => /^gpt-/.test(id))
            .sort()
            .map(id => `  ${id}`)
            .join("\n");
          return new Response(`✅ OpenAI models for your API key:\n\n${names}`, {
            headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS }
          });
        }
        if (geminiKey) {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`);
          const data = await res.json();
          const names = (data.models || [])
            .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
            .map(m => `  ${m.name}`)
            .join("\n");
          return new Response(`✅ Gemini models for your API key:\n\n${names}`, {
            headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS }
          });
        }
      }

      const activeProvider = openaiKey ? "OpenAI" : (geminiKey ? "Gemini" : "None configured");
      const activeModel = openaiKey
        ? (env.OPENAI_MODEL || OPENAI_CANDIDATE_MODELS[0])
        : (env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);

      return new Response(
        `✅ JJKICKSZZ AI online.\nProvider: ${activeProvider}\nActive model: ${activeModel}\n\nRoutes:\n  ?action=catalog\n  ?action=models`,
        { headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS } }
      );
    }

    if (request.method === "POST") {
      if (!openaiKey && !geminiKey) {
        return new Response(JSON.stringify({ error: "OPENAI_API_KEY (or GEMINI_API_KEY) is missing in Cloudflare Worker secrets." }), {
          status: 500, headers: { "Content-Type": "application/json", ...CORS_HEADERS }
        });
      }

      let reqBody;
      try {
        reqBody = await request.json();
      } catch (e) {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
      }

      const { message, history = [], productContext = null, customerInfo = null, catalog: incomingCatalog = null } = reqBody;

      const effectiveLead = customerInfo || (productContext && productContext.customerInfo) || null;
      if (effectiveLead && effectiveLead.email) {
        const emailPromise = sendLeadEmailNotification(env, effectiveLead, productContext);
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(emailPromise);
        } else if (env.ctx && typeof env.ctx.waitUntil === "function") {
          env.ctx.waitUntil(emailPromise);
        }
      }

      if (!message) {
        return new Response(JSON.stringify({ error: "Missing 'message' field" }), { status: 400, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
      }

      let catalogString = typeof incomingCatalog === "string" ? incomingCatalog : "";
      if (!catalogString) {
        const catalogResult = await getLiveCatalog();
        const cap = productContext ? CATALOG_CAP_WITH_PRODUCT : CATALOG_CAP_DEFAULT;
        catalogString = catalogResult.rawList ? formatCatalog(catalogResult.rawList, cap) : "";
      }

      const systemPrompt = buildSystemPrompt(catalogString, productContext);

      let result = null;
      if (openaiKey) {
        const rawOpenAIModels = env.OPENAI_MODEL
          ? [env.OPENAI_MODEL.trim(), ...OPENAI_CANDIDATE_MODELS]
          : OPENAI_CANDIDATE_MODELS;
        const openaiModels = [...new Set(rawOpenAIModels)];
        result = await callOpenAIWithFallback(openaiModels, systemPrompt, history, message, openaiKey);
      }

      if ((!result || result.error) && geminiKey) {
        const rawGeminiModels = env.GEMINI_MODEL
          ? [env.GEMINI_MODEL.trim(), ...GEMINI_CANDIDATE_MODELS]
          : GEMINI_CANDIDATE_MODELS;
        const geminiModels = [...new Set(rawGeminiModels)];
        const geminiResult = await callGeminiWithFallback(geminiModels, systemPrompt, history, message, geminiKey);
        if (!geminiResult.error || !result) {
          result = geminiResult;
        }
      }

      if (!result || result.error) {
        return new Response(JSON.stringify({ error: (result && result.error) || "AI provider unavailable" }), {
          status: 502, headers: { "Content-Type": "application/json", ...CORS_HEADERS }
        });
      }

      return new Response(JSON.stringify({ reply: result.reply, provider: result.provider, model: result.model }), {
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
      });
    }

    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }
};
