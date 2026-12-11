// KK Studio voice server (Cloudflare Worker). Paste this whole file in the Worker editor.
const TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

export default {
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const u = new URL(req.url);
    const text = (u.searchParams.get("text") || "").slice(0, 3000);
    const voice = u.searchParams.get("voice") || "hi-IN-SwaraNeural";
    const rate = clean(u.searchParams.get("rate"), /^[+-]\d{1,3}%$/, "+0%");
    const pitch = clean(u.searchParams.get("pitch"), /^[+-]\d{1,3}Hz$/, "+0Hz");
    if (!text.trim()) return new Response("Add ?text=hello", { status: 400, headers: CORS });
    if (!/^[a-z]{2,3}-[A-Za-z]{2,4}-[A-Za-z-]+$/.test(voice)) return new Response("Bad voice", { status: 400, headers: CORS });
    try {
      const audio = await synth(text, voice, rate, pitch);
      return new Response(audio, { headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
    } catch (e) {
      return new Response("Voice error: " + (e && e.message ? e.message : e), { status: 502, headers: CORS });
    }
  }
};

function clean(v, re, d) { return v && re.test(v) ? v : d; }
function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;"); }
function hex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase(); }

async function gec() {
  let t = Math.floor(Date.now() / 1000) + 11644473600;
  t -= t % 300;
  const ticks = BigInt(t) * 10000000n;
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticks.toString() + TOKEN)));
}

async function synth(text, voice, rate, pitch) {
  const id = crypto.randomUUID().replace(/-/g, "");
  const url = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
    "?TrustedClientToken=" + TOKEN + "&ConnectionId=" + id +
    "&Sec-MS-GEC=" + (await gec()) + "&Sec-MS-GEC-Version=1-143.0.3650.75";
  const resp = await fetch(url, {
    headers: {
      Upgrade: "websocket",
      Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
      Pragma: "no-cache",
      "Cache-Control": "no-cache",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error("could not connect (" + resp.status + ")");
  ws.accept();

  const m = voice.match(/^([a-z]{2,3}-[A-Za-z]{2,4})-(.+)$/);
  const longName = "Microsoft Server Speech Text to Speech Voice (" + m[1] + ", " + m[2] + ")";
  const ts = new Date().toUTCString();

  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0, done = false;
    const finish = () => {
      if (done) return; done = true;
      try { ws.close(); } catch (e) {}
      if (!size) return reject(new Error("no audio received"));
      const out = new Uint8Array(size); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      resolve(out);
    };
    ws.addEventListener("message", ev => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("Path:turn.end")) finish();
      } else {
        const buf = ev.data;
        const hl = new DataView(buf).getUint16(0);
        const head = new TextDecoder().decode(buf.slice(2, 2 + hl));
        if (head.includes("Path:audio")) { const a = new Uint8Array(buf.slice(2 + hl)); parts.push(a); size += a.length; }
      }
    });
    ws.addEventListener("error", () => { if (!done) { done = true; reject(new Error("connection error")); } });
    ws.addEventListener("close", () => finish());
    ws.send("X-Timestamp:" + ts + "\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
      '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n');
    ws.send("X-RequestId:" + id + "\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:" + ts + "Z\r\nPath:ssml\r\n\r\n" +
      "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + m[1] + "'>" +
      "<voice name='" + longName + "'><prosody pitch='" + pitch + "' rate='" + rate + "' volume='+0%'>" + esc(text) + "</prosody></voice></speak>");
  });
}
