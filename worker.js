// KK Studio - Cloudflare Worker
// Pehle agnes-video-2.5-flash, queue full ho to agnes-video-v2.0, phir dobara try.
// Secret needed: AGNES_API_KEY

const BASE = "https://apihub.agnes-ai.com";
const ALLOWED_RATIOS = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

// code = video_id ke aage lagta hai taaki status check sahi model se ho
const MODELS = [
  { id: "agnes-video-2.5-flash", code: "f", full: true },
  { id: "agnes-video-v2.0", code: "v", full: false },
];
// Users ko sirf ye friendly messages dikhenge. Asli error Cloudflare logs mein jata hai.
const MSG_BUSY = "Our video servers are very busy right now. Please try again in a few minutes.";
const MSG_FAIL = "Sorry, we couldn't create your video this time. Please try again or use a different prompt.";
const MSG_DOWN = "Video generation is temporarily unavailable. Please try again later.";

const ROUNDS = 2;        // kitni baar poori list try hogi (kam rakha taaki limit na lage)
const WAIT_MS = 30000;   // har round ke beech 30 second ruk (free limit ~2 requests/min)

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readAgnes(response) {
  const raw = await response.text();
  try {
    return { ok: response.ok, status: response.status, data: JSON.parse(raw) };
  } catch (e) {
    return {
      ok: false,
      status: response.status,
      data: { error: `Agnes ne JSON nahi bheja (status ${response.status}): ${raw.slice(0, 300)}` },
    };
  }
}

function pick(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) if (obj[k]) return obj[k];
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const r = pick(v, keys);
      if (r) return r;
    }
  }
  return null;
}

function errText(data) {
  const e = data && (data.error || data.message || data.detail);
  if (!e) return JSON.stringify(data).slice(0, 300);
  return typeof e === "string" ? e : JSON.stringify(e).slice(0, 300);
}

// Ye error thodi der baad theek ho sakta hai?
function isTransient(status, text) {
  return (
    status === 429 ||
    status >= 500 ||
    status === 0 ||
    /queue|busy|overload|retry|capacity|too many|rate/i.test(text)
  );
}

// Ek model par ek baar koshish
async function tryModel(model, prompt, seconds, aspect, key) {
  const body = model.full
    ? {
        model: model.id,
        prompt,
        mode: "text",
        seconds: String(seconds),
        size: "720P",
        aspect_ratio: aspect,
        n: 1,
      }
    : { model: model.id, prompt };

  try {
    const response = await fetch(`${BASE}/v1/videos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const r = await readAgnes(response);

    if (r.ok) {
      const videoUrl = pick(r.data, ["video_url"]);
      const id = pick(r.data, ["video_id", "task_id", "id"]);
      if (videoUrl) return { success: true, data: { status: "completed", video_url: videoUrl } };
      if (id) {
        return { success: true, data: { status: "processing", video_id: `${model.code}:${id}`, model: model.id } };
      }
    }
    const text = errText(r.data);
    return { success: false, status: r.status, text, transient: isTransient(r.status, text) };
  } catch (e) {
    return { success: false, status: 0, text: e.message || "Network error", transient: true };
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
  if (!prompt || prompt.length > 2000) {
    return json({ error: "Please enter a prompt (maximum 2000 characters)." }, 400);
  }
  const seconds = Math.min(12, Math.max(4, Number(body.seconds) || 5));
  const aspect = ALLOWED_RATIOS.includes(body.aspect_ratio) ? body.aspect_ratio : "16:9";

  let last = null;
  let rateLimited = false;

  for (let round = 0; round < ROUNDS && !rateLimited; round++) {
    let anyTransient = false;

    for (const model of MODELS) {
      const res = await tryModel(model, prompt, seconds, aspect, env.AGNES_API_KEY);
      if (res.success) return json(res.data);
      last = res;
      if (res.transient) anyTransient = true;
      // 429 / error 1015 = rate limit. Aur requests bhejne se block lamba ho jata hai, isliye turant ruk jao.
      if (res.status === 429) {
        rateLimited = true;
        break;
      }
    }

    // Koi bhi error "baad mein theek ho sakta hai" jaisa nahi hai to ruk ke koi fayda nahi
    if (!anyTransient) break;
    if (round < ROUNDS - 1) await sleep(WAIT_MS);
  }

  console.error("Create failed:", last ? `${last.status} ${last.text}` : "unknown");
  if (last && last.transient) return json({ error: MSG_BUSY }, 503);
  return json({ error: MSG_FAIL }, 502);
}

async function checkVideo(url, env) {
  const raw = url.searchParams.get("video_id");
  if (!raw) return json({ error: "Invalid request." }, 400);

  // "f:abc123" ya "v:abc123". Bina code wala id flash maana jayega.
  let code = "f";
  let id = raw;
  const i = raw.indexOf(":");
  if (i > 0 && i <= 2) {
    code = raw.slice(0, i);
    id = raw.slice(i + 1);
  }
  const model = MODELS.find((m) => m.code === code) || MODELS[0];

  let target = `${BASE}/agnesapi?video_id=${encodeURIComponent(id)}`;
  if (model.full) target += `&model_name=${model.id}`;

  const response = await fetch(target, {
    headers: { Authorization: `Bearer ${env.AGNES_API_KEY}` },
  });
  const r = await readAgnes(response);

  // Temporary problem (limit / server busy): page khud dobara check karega
  if (!r.ok && isTransient(r.status, errText(r.data))) {
    console.error("Status busy:", r.status, errText(r.data));
    return json({ error: MSG_BUSY }, 429);
  }
  // Permanent problem
  if (!r.ok) {
    console.error("Status failed:", r.status, errText(r.data));
    return json({ status: "failed", error: MSG_FAIL });
  }
  const state = String(pick(r.data, ["status", "state"]) || "").toLowerCase();
  if (["failed", "error", "cancelled"].includes(state)) {
    console.error("Video failed:", JSON.stringify(r.data).slice(0, 300));
    return json({ status: "failed", error: MSG_FAIL });
  }
  return json(r.data, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname === "/api/generate" || url.pathname === "/api/status";

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (!isApi) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "Route not found" }, 404);
    }

    if (!env.AGNES_API_KEY) {
      console.error("AGNES_API_KEY is not configured");
      return json({ error: MSG_DOWN }, 500);
    }

    try {
      if (request.method === "POST" && url.pathname === "/api/generate") {
        return await createVideo(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/status") {
        return await checkVideo(url, env);
      }
      return json({ error: "Route not found" }, 404);
    } catch (error) {
      console.error("Server error:", error && error.message);
      return json({ error: MSG_DOWN }, 500);
    }
  },
};
