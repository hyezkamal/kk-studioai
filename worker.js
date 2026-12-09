// KK Studio - Cloudflare Worker (Bytez Model API, multi-model backup)
//
// Secret (zaroori):   BYTEZ_API_KEY
// Text variable:      BYTEZ_MODELS  = "model1,model2,model3"  (pehla model pehle try hoga, fail ho to agla)
//
// Models ki list dekhne ke liye browser me kholo:  /api/models

const DEFAULT_MODELS = ["ali-vilab/text-to-video-ms-1.7b"];
const API = "https://api.bytez.com/models/v2/";
const TOTAL_TIMEOUT_MS = 100000; // sab models milake max 100 second

// Users ko sirf ye friendly messages dikhenge. Asli error Cloudflare logs mein jata hai.
const MSG_BUSY = "Our video servers are very busy right now. Please try again in a few minutes.";
const MSG_FAIL = "Sorry, we couldn't create your video this time. Please try again or use a different prompt.";
const MSG_DOWN = "Video generation is temporarily unavailable. Please try again later.";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

function getModels(env) {
  const list = (env.BYTEZ_MODELS || env.BYTEZ_MODEL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
}

function isTransient(status, text) {
  return (
    status === 429 ||
    status >= 500 ||
    /rate limit|queue|busy|overload|capacity|too many|timeout|loading/i.test(text || "")
  );
}

// Bytez ke alag docs me alag auth format hai ("key" ya "Key key"), isliye dono try karta hai
async function bytezFetch(url, init, key, timeoutMs) {
  const formats = [key, `Key ${key}`];
  let last = null;
  for (let i = 0; i < formats.length; i++) {
    const res = await fetch(url, {
      ...init,
      headers: { ...(init.headers || {}), Authorization: formats[i] },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const raw = await res.text();
    last = { res, raw, authFormat: i === 0 ? "plain" : "Key-prefix" };
    if (res.ok) return last;
    if (![400, 401, 403, 404, 422].includes(res.status)) return last; // doosre errors me dobara try bekaar
  }
  return last;
}

// Ek model par ek koshish
async function runModel(model, prompt, key, timeoutMs) {
  try {
    const { res, raw, authFormat } = await bytezFetch(
      API + model,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: prompt }),
      },
      key,
      timeoutMs
    );
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (e) {}

    const output = data && data.output;
    if (res.ok && typeof output === "string" && output.startsWith("http")) {
      return { success: true, url: output, authFormat };
    }
    const text = String((data && data.error) || raw.slice(0, 200));
    return { success: false, status: res.status, text, authFormat };
  } catch (e) {
    return { success: false, status: 0, text: (e && e.message) || "network error" };
  }
}

async function createVideo(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: "Invalid request." }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 1000) {
    return json({ error: "Please enter a prompt (maximum 1000 characters)." }, 400);
  }

  const models = getModels(env);
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;
  let last = null;
  let authProblem = false;

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 8000) break; // itna time nahi bacha

    const r = await runModel(model, prompt, env.BYTEZ_API_KEY, remaining);
    if (r.success) return json({ status: "completed", video_url: r.url, model });

    console.error(`Model failed [${model}]:`, r.status, r.text.slice(0, 300));
    last = r;
    if (r.status === 401 || r.status === 403) {
      authProblem = true;
      break; // key hi galat hai, dusre model se bhi nahi chalega
    }
  }

  if (authProblem) return json({ error: MSG_DOWN }, 500);
  if (last && isTransient(last.status, last.text)) return json({ error: MSG_BUSY }, 503);
  return json({ error: MSG_FAIL }, 502);
}

// TEMPORARY: har model ko ek baar chala ke asli error dikhata hai (kaam ho jaye to hata dena)
async function debugModels(env) {
  const models = getModels(env);
  const results = [];
  for (const model of models) {
    const r = await runModel(model, "a cat dancing", env.BYTEZ_API_KEY, 60000);
    results.push({
      model,
      ok: !!r.success,
      status: r.status || 200,
      auth: r.authFormat || "-",
      result: r.success ? r.url : String(r.text || "").slice(0, 300),
    });
    if (r.success) break; // ek chal gaya to aur test nahi
  }
  return json({ key_set: !!env.BYTEZ_API_KEY, models_tried: results });
}

// Text-to-video models ki list (naam copy karne ke liye)
async function listModels(env) {
  try {
    const { res, raw, authFormat } = await bytezFetch(
      API + "list/models?task=text-to-video",
      { method: "GET" },
      env.BYTEZ_API_KEY,
      30000
    );
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (e) {}
    if (!res.ok || !data || data.error) {
      return json({ error: String((data && data.error) || raw.slice(0, 300)), status: res.status, auth: authFormat }, 502);
    }

    const models = (data.output || data.models || [])
      .map((m) => ({
        model: m.modelId,
        params_billion: m.params,
        gpu_ram_gb: m.ramRequired,
        price_per_sec: m.meterPrice,
        meter: m.meter,
        likely_free_plan: Number(m.params) <= 7.3,
      }))
      .sort((a, b) => a.params_billion - b.params_billion);

    return json({ count: models.length, auth: authFormat, models });
  } catch (e) {
    return json({ error: (e && e.message) || "failed" }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = ["/api/generate", "/api/status", "/api/models", "/api/debug"].includes(url.pathname);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (!isApi) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "Route not found" }, 404);
    }

    if (!env.BYTEZ_API_KEY) {
      console.error("BYTEZ_API_KEY is not configured");
      return json({ error: MSG_DOWN }, 500);
    }

    try {
      if (request.method === "POST" && url.pathname === "/api/generate") {
        return await createVideo(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/models") {
        return await listModels(env);
      }
      if (request.method === "GET" && url.pathname === "/api/debug") {
        return await debugModels(env);
      }
      // Bytez seedha video deta hai, alag status check ki zarurat nahi
      if (url.pathname === "/api/status") {
        return json({ status: "failed", error: MSG_FAIL });
      }
      return json({ error: "Route not found" }, 404);
    } catch (error) {
      console.error("Server error:", error && error.message);
      return json({ error: MSG_DOWN }, 500);
    }
  },
};
