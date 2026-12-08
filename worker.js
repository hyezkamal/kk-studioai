// KK Studio - Cloudflare Worker (Agnes Video 2.5 Flash)
// Secret needed: AGNES_API_KEY (Workers -> Settings -> Variables and Secrets)

const MODEL = "agnes-video-2.5-flash";
const BASE = "https://apihub.agnes-ai.com";
const ALLOWED_RATIOS = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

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

// Agnes ka jawab safely padhta hai. JSON na ho to bhi crash nahi hota.
async function readAgnes(response) {
  const raw = await response.text();
  try {
    return { ok: response.ok, status: response.status, data: JSON.parse(raw) };
  } catch (e) {
    return {
      ok: false,
      status: response.status,
      data: {
        error: `Agnes ne JSON nahi bheja (status ${response.status}): ${raw.slice(0, 300)}`,
      },
    };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname === "/api/generate" || url.pathname === "/api/status";

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    // Jo API route nahi hai (jaise home page), use website files se serve karo
    if (!isApi) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "Route not found" }, 404);
    }

    if (!env.AGNES_API_KEY) {
      return json({ error: "API key is not configured" }, 500);
    }

    try {
      // ---------- Create video ----------
      if (request.method === "POST" && url.pathname === "/api/generate") {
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

        const response = await fetch(`${BASE}/v1/videos`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.AGNES_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: MODEL,
            prompt,
            mode: "text",
            seconds: String(seconds),
            size: "720P",
            aspect_ratio: aspect,
            n: 1,
          }),
        });

        const r = await readAgnes(response);
        return json(r.data, r.status);
      }

      // ---------- Check status ----------
      if (request.method === "GET" && url.pathname === "/api/status") {
        const videoId = url.searchParams.get("video_id");
        if (!videoId) {
          return json({ error: "video_id is required" }, 400);
        }

        const response = await fetch(
          `${BASE}/agnesapi?video_id=${encodeURIComponent(videoId)}&model_name=${MODEL}`,
          { headers: { Authorization: `Bearer ${env.AGNES_API_KEY}` } }
        );

        const r = await readAgnes(response);
        return json(r.data, r.status);
      }

      return json({ error: "Route not found" }, 404);
    } catch (error) {
      return json({ error: error.message || "Server error" }, 500);
    }
  },
};
