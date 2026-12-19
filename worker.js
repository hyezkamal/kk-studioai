const SESSION_SECONDS = 60 * 60 * 24 * 7;
const PASSWORD_ITERATIONS = 100000;

const OLD_WORKER_HOST = "kk-studioai.toolsandupgrade.workers.dev";
const PAGES_HOST = "kk-studioai.pages.dev";
const NEW_DOMAIN = "https://kkstudioai.com";
const TRACKED_DOMAIN = "kkstudioai.com";
const PAGES_REDIRECT_PREFIX = "/__r/pages";

const TOOL_IDS = [
  "photo-enhancer", "video-enhancer", "audio-enhancer",
  "video-to-audio", "image-size-converter", "image-resizer",
  "image-to-base64", "audio-converter", "audio-cutter",
  "any-file-to-pdf", "text-to-speech", "ai-text-to-image",
  "resume-maker"
];

const NEW_TOOLS = [
  { id: "video-enhancer", name: "Video Enhancer" },
  { id: "ai-text-to-image", name: "AI Text to Image" },
  { id: "resume-maker", name: "Resume Maker" }
];

const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });

const hex = buffer =>
  [...new Uint8Array(buffer)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");

const random = n => {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return hex(bytes);
};

async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

async function passwordHash(password, salt) {
  const material = await crypto.subtle.importKey(
    "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: enc.encode(salt),
    iterations: PASSWORD_ITERATIONS,
    hash: "SHA-256"
  }, material, 256);

  return salt + ":" + hex(bits);
}

async function verifyPassword(password, stored) {
  const [salt, expected] = String(stored).split(":");
  if (!salt || !expected) return false;

  const actual = (await passwordHash(password, salt)).split(":")[1];
  return actual === expected;
}

function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function getCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const match = cookies.match(
    new RegExp("(?:^|; )" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)")
  );
  return match ? match[1] : null;
}

async function body(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function validEmail(email) {
  return typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    email.length <= 254;
}

function validId(id) {
  return /^[a-f0-9]{32}$/i.test(String(id || ""));
}

async function ensureNewTools(env) {
  for (const tool of NEW_TOOLS) {
    await env.DB.prepare(`
      INSERT OR IGNORE INTO site_tools
      (id, name, enabled, maintenance, updated_at)
      VALUES (?, ?, 1, 0, ?)
    `).bind(tool.id, tool.name, Math.floor(Date.now() / 1000)).run();
  }
}

async function currentUser(request, env) {
  if (!env.DB) return null;

  const token = getCookie(request, "kk_session");
  if (!token) return null;

  const hash = await digest(token);

  return await env.DB.prepare(`
    SELECT users.id, users.email
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.id_hash = ? AND sessions.expires_at > ?
  `).bind(hash, Math.floor(Date.now() / 1000)).first();
}

async function requireAdmin(request, env) {
  const user = await currentUser(request, env);

  if (!user) {
    return { error: json({ error: "Please log in first." }, 401) };
  }

  const adminEmail = String(env.ADMIN_EMAIL || "").trim().toLowerCase();

  if (!adminEmail || user.email.toLowerCase() !== adminEmail) {
    return { error: json({ error: "Admin access denied." }, 403) };
  }

  return { user };
}

async function logAdmin(env, action, details = "") {
  try {
    await env.DB.prepare(`
      INSERT INTO admin_logs (id, action, details, created_at)
      VALUES (?, ?, ?, ?)
    `).bind(
      random(16),
      String(action).slice(0, 100),
      String(details).slice(0, 1000),
      Math.floor(Date.now() / 1000)
    ).run();
  } catch (error) {
    console.error("Admin log error:", error);
  }
}

/* =========================================
   KK STUDIO AI - TRAFFIC ANALYTICS
   event_type = "pageview" (.com visits)
   event_type = "redirect" (old worker / pages.dev)
   ========================================= */

let analyticsTableReady = null;

async function ensureAnalyticsTable(env) {
  if (!analyticsTableReady) {
    analyticsTableReady = (async () => {
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS traffic_events (
          id TEXT PRIMARY KEY,
          visitor_id TEXT NOT NULL,
          hostname TEXT NOT NULL,
          path TEXT NOT NULL,
          event_type TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `).run();

      await env.DB.prepare(`
        CREATE INDEX IF NOT EXISTS idx_traffic_host_time
        ON traffic_events(hostname, created_at)
      `).run();

      await env.DB.prepare(`
        CREATE INDEX IF NOT EXISTS idx_traffic_visitor
        ON traffic_events(visitor_id, created_at)
      `).run();
    })().catch(error => {
      analyticsTableReady = null;
      throw error;
    });
  }

  await analyticsTableReady;
}

function cleanAnalyticsPath(path) {
  const safe = String(path || "/").split("?")[0].split("#")[0];
  return safe.slice(0, 250) || "/";
}

function isBot(request) {
  const ua = request.headers.get("User-Agent") || "";
  return !ua || /bot|crawl|spider|slurp|preview|monitor|headless|facebookexternalhit/i.test(ua);
}

// Anonymous visitor ID from IP + browser. Raw IP is never stored.
async function anonymousVisitorId(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = request.headers.get("User-Agent") || "";
  const salt = env.VISITOR_SALT || "kk-studio-visitor-salt";
  return (await digest(salt + "|" + ip + "|" + ua)).slice(0, 32);
}

async function recordEvent(env, visitorId, hostname, path, eventType) {
  try {
    await ensureAnalyticsTable(env);

    await env.DB.prepare(`
      INSERT INTO traffic_events
      (id, visitor_id, hostname, path, event_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      random(16),
      visitorId,
      hostname,
      cleanAnalyticsPath(path),
      eventType,
      Math.floor(Date.now() / 1000)
    ).run();
  } catch (error) {
    console.error("Analytics record error:", error?.stack || error);
  }
}

async function trackRedirect(request, env, ctx, hostname, path) {
  if (!env.DB || isBot(request)) return;
  const visitorId = await anonymousVisitorId(request, env);
  ctx.waitUntil(recordEvent(env, visitorId, hostname, path, "redirect"));
}

async function trackPageView(request, env, ctx, response, path) {
  const url = new URL(request.url);
  const lowerPath = path.toLowerCase();
  const contentType = response.headers.get("Content-Type") || "";

  if (
    url.hostname.toLowerCase() !== TRACKED_DOMAIN ||
    request.method !== "GET" ||
    !env.DB ||
    lowerPath.startsWith("/admin") ||
    lowerPath.startsWith("/auth") ||
    lowerPath.startsWith("/api/") ||
    lowerPath.startsWith("/__r/") ||
    !response.ok ||
    !contentType.toLowerCase().includes("text/html") ||
    isBot(request)
  ) {
    return response;
  }

  try {
    const existingVisitor = getCookie(request, "kk_com_visitor");
    const visitorId = existingVisitor || random(16);

    ctx.waitUntil(
      recordEvent(env, visitorId, TRACKED_DOMAIN, path, "pageview")
    );

    if (existingVisitor) return response;

    const headers = new Headers(response.headers);
    headers.append(
      "Set-Cookie",
      cookie("kk_com_visitor", visitorId, 31536000)
    );

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch (error) {
    console.error("Analytics tracking error:", error);
    return response;
  }
}

/* =========================================
   ADMIN API
   ========================================= */

async function adminRoute(request, env, path, method) {
  if (!path.startsWith("/api/admin/")) return null;

  if (!env.DB) {
    return json({ error: "Database is not configured." }, 503);
  }

  const auth = await requireAdmin(request, env);
  if (auth.error) return auth.error;

  const admin = auth.user;

  if (path === "/api/admin/me" && method === "GET") {
    return json({ ok: true, admin: { email: admin.email } });
  }

  if (path === "/api/admin/stats" && method === "GET") {
    await ensureAnalyticsTable(env);

    const now = Math.floor(Date.now() / 1000);
    const day1 = now - 86400;
    const day7 = now - 7 * 86400;
    const day30 = now - 30 * 86400;

    const users = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM users"
    ).first();

    const feedback = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM feedback"
    ).first();

    const sessions = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM sessions WHERE expires_at > ?"
    ).bind(now).first();

    const tools = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM site_tools"
    ).first();

    const announcements = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM announcements WHERE active = 1"
    ).first();

    const logs = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM admin_logs"
    ).first();

    const visits = async since =>
      env.DB.prepare(`
        SELECT
          COUNT(DISTINCT visitor_id) AS visitors,
          COUNT(*) AS views
        FROM traffic_events
        WHERE hostname = ? AND event_type = 'pageview' AND created_at >= ?
      `).bind(TRACKED_DOMAIN, since).first();

    const [d1, d7, d30, all] = await Promise.all([
      visits(day1), visits(day7), visits(day30), visits(0)
    ]);

    const topPages = await env.DB.prepare(`
      SELECT path, COUNT(*) AS views
      FROM traffic_events
      WHERE hostname = ? AND event_type = 'pageview' AND created_at >= ?
      GROUP BY path
      ORDER BY views DESC
      LIMIT 15
    `).bind(TRACKED_DOMAIN, day30).all();

    return json({
      users: users?.total || 0,
      feedback: feedback?.total || 0,
      activeSessions: sessions?.total || 0,
      tools: tools?.total || 0,
      announcements: announcements?.total || 0,
      activities: logs?.total || 0,

      visitors24h: d1?.visitors || 0,
      pageViews24h: d1?.views || 0,
      visitors7d: d7?.visitors || 0,
      pageViews7d: d7?.views || 0,
      visitors30d: d30?.visitors || 0,
      allViews: all?.views || 0,
      topPages: topPages.results || []
    });
  }

  /* TRAFFIC ANALYTICS (.com or old links) */
  if (path === "/api/admin/traffic" && method === "GET") {
    await ensureAnalyticsTable(env);

    const params = new URL(request.url).searchParams;
    const period = params.get("period") || "7";
    const domain = params.get("domain") || TRACKED_DOMAIN;

    const hosts = domain === "old-links"
      ? [OLD_WORKER_HOST, PAGES_HOST]
      : [TRACKED_DOMAIN];

    const now = Math.floor(Date.now() / 1000);
    const days = Math.min(Math.max(parseInt(period, 10) || 7, 1), 3650);
    const since = period === "all" ? 0 : now - days * 86400;

    const marks = hosts.map(() => "?").join(",");
    const binds = [...hosts, since];

    const summary = await env.DB.prepare(`
      SELECT
        COUNT(DISTINCT visitor_id) AS visitors,
        SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageViews,
        SUM(CASE WHEN event_type = 'redirect' THEN 1 ELSE 0 END) AS redirects,
        MAX(created_at) AS latest
      FROM traffic_events
      WHERE hostname IN (${marks}) AND created_at >= ?
    `).bind(...binds).first();

    const topPages = await env.DB.prepare(`
      SELECT hostname AS domain, path, event_type, COUNT(*) AS views
      FROM traffic_events
      WHERE hostname IN (${marks}) AND created_at >= ?
      GROUP BY hostname, path, event_type
      ORDER BY views DESC
      LIMIT 20
    `).bind(...binds).all();

    const records = await env.DB.prepare(`
      SELECT hostname AS domain, path, event_type, visitor_id, created_at
      FROM traffic_events
      WHERE hostname IN (${marks}) AND created_at >= ?
      ORDER BY created_at DESC
      LIMIT 200
    `).bind(...binds).all();

    return json({
      uniqueVisitors: summary?.visitors || 0,
      pageViews: summary?.pageViews || 0,
      redirects: summary?.redirects || 0,
      latestVisit: summary?.latest || null,
      topPages: topPages.results || [],
      records: records.results || []
    });
  }

  if (path === "/api/admin/users" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, email, created_at FROM users
      ORDER BY created_at DESC LIMIT 500
    `).all();

    return json({ users: result.results || [] });
  }

  if (path === "/api/admin/feedback" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, email, message, created_at FROM feedback
      ORDER BY created_at DESC LIMIT 500
    `).all();

    return json({ feedback: result.results || [] });
  }

  if (path === "/api/admin/users/delete" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!validId(id)) return json({ error: "Invalid user ID." }, 400);
    if (id === admin.id) {
      return json({ error: "You cannot delete your own admin account." }, 400);
    }

    const target = await env.DB.prepare(
      "SELECT email FROM users WHERE id = ?"
    ).bind(id).first();

    if (!target) return json({ error: "User not found." }, 404);

    await env.DB.prepare(
      "DELETE FROM sessions WHERE user_id = ?"
    ).bind(id).run();

    await env.DB.prepare(
      "DELETE FROM users WHERE id = ?"
    ).bind(id).run();

    await logAdmin(env, "User deleted", target.email);
    return json({ ok: true });
  }

  if (path === "/api/admin/feedback/delete" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!validId(id)) return json({ error: "Invalid feedback ID." }, 400);

    const result = await env.DB.prepare(
      "SELECT email FROM feedback WHERE id = ?"
    ).bind(id).first();

    if (!result) return json({ error: "Feedback not found." }, 404);

    await env.DB.prepare(
      "DELETE FROM feedback WHERE id = ?"
    ).bind(id).run();

    await logAdmin(env, "Feedback deleted", result.email || id);
    return json({ ok: true });
  }

  if (path === "/api/admin/tools" && method === "GET") {
    await ensureNewTools(env);

    const result = await env.DB.prepare(`
      SELECT id, name, enabled, maintenance, updated_at
      FROM site_tools ORDER BY name
    `).all();

    return json({ tools: result.results || [] });
  }

  if (path === "/api/admin/tools/update" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!TOOL_IDS.includes(id)) {
      return json({ error: "Unknown tool." }, 400);
    }

    const enabled = data.enabled === true ? 1 : 0;
    const maintenance = data.maintenance === true ? 1 : 0;

    await env.DB.prepare(`
      UPDATE site_tools
      SET enabled = ?, maintenance = ?, updated_at = ?
      WHERE id = ?
    `).bind(
      enabled,
      maintenance,
      Math.floor(Date.now() / 1000),
      id
    ).run();

    await logAdmin(
      env,
      "Tool settings updated",
      `${id}: enabled=${enabled}, maintenance=${maintenance}`
    );

    return json({ ok: true });
  }

  if (path === "/api/admin/announcements" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, title, message, active, created_at
      FROM announcements ORDER BY created_at DESC LIMIT 100
    `).all();

    return json({ announcements: result.results || [] });
  }

  if (path === "/api/admin/announcements/create" && method === "POST") {
    const data = await body(request);
    const title = String(data.title || "").trim();
    const message = String(data.message || "").trim();

    if (title.length < 2 || title.length > 100) {
      return json({ error: "Title must be 2 to 100 characters." }, 400);
    }

    if (message.length < 2 || message.length > 1000) {
      return json({ error: "Message must be 2 to 1000 characters." }, 400);
    }

    await env.DB.prepare(`
      INSERT INTO announcements (id, title, message, active, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      random(16), title, message, 1, Math.floor(Date.now() / 1000)
    ).run();

    await logAdmin(env, "Announcement created", title);
    return json({ ok: true });
  }

  if (path === "/api/admin/announcements/toggle" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");
    const active = data.active === true ? 1 : 0;

    if (!validId(id)) {
      return json({ error: "Invalid announcement ID." }, 400);
    }

    const result = await env.DB.prepare(
      "SELECT title FROM announcements WHERE id = ?"
    ).bind(id).first();

    if (!result) return json({ error: "Announcement not found." }, 404);

    await env.DB.prepare(
      "UPDATE announcements SET active = ? WHERE id = ?"
    ).bind(active, id).run();

    await logAdmin(env, "Announcement status changed", result.title);
    return json({ ok: true });
  }

  if (path === "/api/admin/announcements/delete" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!validId(id)) {
      return json({ error: "Invalid announcement ID." }, 400);
    }

    const result = await env.DB.prepare(
      "SELECT title FROM announcements WHERE id = ?"
    ).bind(id).first();

    if (!result) return json({ error: "Announcement not found." }, 404);

    await env.DB.prepare(
      "DELETE FROM announcements WHERE id = ?"
    ).bind(id).run();

    await logAdmin(env, "Announcement deleted", result.title);
    return json({ ok: true });
  }

  if (path === "/api/admin/logs" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, action, details, created_at
      FROM admin_logs ORDER BY created_at DESC LIMIT 200
    `).all();

    return json({ logs: result.results || [] });
  }

  if (path === "/api/admin/settings" && method === "GET") {
    const result = await env.DB.prepare(
      "SELECT key, value FROM site_settings"
    ).all();

    const settings = {};
    for (const item of result.results || []) {
      settings[item.key] = item.value;
    }

    return json({ settings });
  }

  if (path === "/api/admin/settings/update" && method === "POST") {
    const data = await body(request);
    const notice = String(data.site_notice || "").trim();

    if (notice.length > 500) {
      return json({ error: "Site notice must be under 500 characters." }, 400);
    }

    await env.DB.prepare(`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('site_notice', ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `).bind(notice, Math.floor(Date.now() / 1000)).run();

    await logAdmin(env, "Site notice updated", notice || "Notice cleared");
    return json({ ok: true });
  }

  return json({ error: "Admin API route not found." }, 404);
}

async function signupOrLogin(request, env, mode) {
  if (!env.DB) {
    return json({ error: "D1 database is not configured." }, 503);
  }

  const data = await body(request);
  const email = String(data.email || "").trim().toLowerCase();
  const password = String(data.password || "");

  if (!validEmail(email)) {
    return json({ error: "Enter a valid email address." }, 400);
  }

  if (password.length < 10 || password.length > 200) {
    return json({ error: "Password must be 10 to 200 characters." }, 400);
  }

  let userId;

  if (mode === "register") {
    userId = random(16);
    const hash = await passwordHash(password, random(16));

    try {
      await env.DB.prepare(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES (?, ?, ?, ?)
      `).bind(
        userId,
        email,
        hash,
        Math.floor(Date.now() / 1000)
      ).run();
    } catch (error) {
      console.error("Registration database error:", error?.stack || error);
      return json({ error: "Registration failed. Check database logs." }, 500);
    }
  } else {
    const user = await env.DB.prepare(
      "SELECT id, password_hash FROM users WHERE email = ?"
    ).bind(email).first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return json({ error: "Email or password is incorrect." }, 401);
    }

    userId = user.id;
  }

  const token = random(32);
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(`
    INSERT INTO sessions (id_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(
    await digest(token),
    userId,
    now + SESSION_SECONDS,
    now
  ).run();

  return json(
    { ok: true },
    200,
    { "Set-Cookie": cookie("kk_session", token, SESSION_SECONDS) }
  );
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  const adminResponse = await adminRoute(request, env, path, method);
  if (adminResponse) return adminResponse;

  if (path === "/api/tools" && method === "GET") {
    if (!env.DB) return json({ error: "Database unavailable." }, 503);

    await ensureNewTools(env);

    const tools = await env.DB.prepare(`
      SELECT id, name, enabled, maintenance
      FROM site_tools ORDER BY name
    `).all();

    const announcements = await env.DB.prepare(`
      SELECT id, title, message, created_at
      FROM announcements
      WHERE active = 1
      ORDER BY created_at DESC
      LIMIT 5
    `).all();

    const notice = await env.DB.prepare(
      "SELECT value FROM site_settings WHERE key = 'site_notice'"
    ).first();

    return json({
      tools: tools.results || [],
      announcements: announcements.results || [],
      siteNotice: notice?.value || ""
    });
  }

  if (path === "/api/register" && method === "POST") {
    return signupOrLogin(request, env, "register");
  }

  if (path === "/api/login" && method === "POST") {
    return signupOrLogin(request, env, "login");
  }

  if (path === "/api/me" && method === "GET") {
    const user = await currentUser(request, env);
    return json({ user: user ? { email: user.email } : null });
  }

  if (path === "/api/logout" && method === "POST") {
    const token = getCookie(request, "kk_session");

    if (token && env.DB) {
      await env.DB.prepare(
        "DELETE FROM sessions WHERE id_hash = ?"
      ).bind(await digest(token)).run();
    }

    return json(
      { ok: true },
      200,
      { "Set-Cookie": cookie("kk_session", "", 0) }
    );
  }

  if (path === "/api/delete-account" && method === "POST") {
    const user = await currentUser(request, env);

    if (!user) {
      return json({ error: "Please log in first." }, 401);
    }

    const data = await body(request);

    if (data.confirmation !== "DELETE") {
      return json({ error: "Type DELETE to confirm account deletion." }, 400);
    }

    await env.DB.prepare(
      "DELETE FROM sessions WHERE user_id = ?"
    ).bind(user.id).run();

    await env.DB.prepare(
      "DELETE FROM users WHERE id = ?"
    ).bind(user.id).run();

    return json(
      { ok: true },
      200,
      { "Set-Cookie": cookie("kk_session", "", 0) }
    );
  }

  if (path === "/api/feedback" && method === "POST") {
    if (!env.DB) {
      return json({ error: "Database is not configured." }, 503);
    }

    const data = await body(request);
    const message = String(data.message || "").trim();

    if (message.length < 3 || message.length > 2000) {
      return json({ error: "Feedback must be 3 to 2000 characters." }, 400);
    }

    const user = await currentUser(request, env);
    const submittedEmail = String(data.email || "").trim().toLowerCase();

    const emailMatch = message.match(/(?:^|\n)Email:\s*([^\r\n]*)/i);
    const embeddedEmail = emailMatch ? emailMatch[1].trim().toLowerCase() : "";

    const email = user
      ? user.email
      : submittedEmail || (
          embeddedEmail && embeddedEmail !== "not provided"
            ? embeddedEmail
            : ""
        );

    if (email && !validEmail(email)) {
      return json({ error: "Enter a valid email address." }, 400);
    }

    await env.DB.prepare(`
      INSERT INTO feedback (id, message, email, created_at)
      VALUES (?, ?, ?, ?)
    `).bind(
      random(16),
      message,
      email || "",
      Math.floor(Date.now() / 1000)
    ).run();

    return json({ ok: true });
  }

  if (path.startsWith("/api/")) {
    return json({ error: "API route not found." }, 404);
  }

  return null;
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const host = url.hostname.toLowerCase();
      const path = url.pathname;

      // 1) Old workers.dev URL -> redirect to .com (counted as redirect)
      if (host === OLD_WORKER_HOST) {
        if (request.method === "GET") {
          await trackRedirect(request, env, ctx, OLD_WORKER_HOST, path);
        }

        const destination = new URL(NEW_DOMAIN);
        destination.pathname = path;
        destination.search = url.search;

        return Response.redirect(destination.toString(), 301);
      }

      // 2) kk-studioai.pages.dev sends visitors here first (counted), then to the real page
      if (
        host === TRACKED_DOMAIN &&
        (path === PAGES_REDIRECT_PREFIX || path.startsWith(PAGES_REDIRECT_PREFIX + "/"))
      ) {
        let rest = path.slice(PAGES_REDIRECT_PREFIX.length) || "/";
        if (!rest.startsWith("/")) rest = "/" + rest;

        if (request.method === "GET") {
          await trackRedirect(request, env, ctx, PAGES_HOST, rest);
        }

        const destination = new URL(NEW_DOMAIN);
        destination.pathname = rest;
        destination.search = url.search;

        return Response.redirect(destination.toString(), 302);
      }

      const response = await route(request, env);
      if (response) return response;

      const assetResponse = await env.ASSETS.fetch(request);

      return await trackPageView(request, env, ctx, assetResponse, path);
    } catch (error) {
      console.error(
        "KK Worker Error:",
        error?.stack || error?.message || error
      );

      return json({
        error: "Server error. Please try again later."
      }, 500);
    }
  }
};
