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
const ROUNDS = 3;        // kitni baar poori list try hogi
const WAIT_MS = 15000;   // har round ke beech 15 second ruk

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
    return json({ error: "Invalid request body" }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 2000) {
    return json({ error: "Enter a prompt (maximum 2000 characters)" }, 400);
  }
  const seconds = Math.min(12, Math.max(4, Number(body.seconds) || 5));
  const aspect = ALLOWED_RATIOS.includes(body.aspect_ratio) ? body.aspect_ratio : "16:9";

  let last = null;

  for (let round = 0; round < ROUNDS; round++) {
    let anyTransient = false;

    for (const model of MODELS) {
      const res = await tryModel(model, prompt, seconds, aspect, env.AGNES_API_KEY);
      if (res.success) return json(res.data);
      last = res;
      if (res.transient) anyTransient = true;
    }

    // Koi bhi error "baad mein theek ho sakta hai" jaisa nahi hai to ruk ke koi fayda nahi
    if (!anyTransient) break;
    if (round < ROUNDS - 1) await sleep(WAIT_MS);
  }

  if (last && last.transient) {
    return json(
      { error: `Agnes ki queue abhi full hai. Kuch minute baad dobara try karo. (${last.text})` },
      503
    );
  }
  return json({ error: last ? last.text : "Video request fail ho gayi" }, last && last.status >= 400 ? last.status : 502);
}

async function checkVideo(url, env) {
  const raw = url.searchParams.get("video_id");
  if (!raw) return json({ error: "video_id is required" }, 400);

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
  return json(r.data, r.status);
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
      return json({ error: "API key is not configured" }, 500);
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
      return json({ error: error.message || "Server error" }, 500);
    }
  },
};
