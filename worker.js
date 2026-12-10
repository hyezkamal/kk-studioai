const SESSION_SECONDS = 60 * 60 * 24 * 7;
const PASSWORD_ITERATIONS = 100000;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });

const enc = new TextEncoder();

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
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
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
  const match = cookies.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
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

async function adminRoute(request, env, path, method) {
  if (!path.startsWith("/api/admin/")) return null;

  if (!env.DB) {
    return json({ error: "Database is not configured." }, 503);
  }

  const auth = await requireAdmin(request, env);
  if (auth.error) return auth.error;

  if (path === "/api/admin/me" && method === "GET") {
    return json({
      ok: true,
      admin: { email: auth.user.email }
    });
  }

  if (path === "/api/admin/stats" && method === "GET") {
    const users = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM users"
    ).first();

    const feedback = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM feedback"
    ).first();

    const sessions = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM sessions WHERE expires_at > ?"
    ).bind(Math.floor(Date.now() / 1000)).first();

    return json({
      users: users?.total || 0,
      feedback: feedback?.total || 0,
      activeSessions: sessions?.total || 0
    });
  }

  if (path === "/api/admin/users" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, email, created_at
      FROM users
      ORDER BY created_at DESC
      LIMIT 500
    `).all();

    return json({ users: result.results || [] });
  }

  if (path === "/api/admin/feedback" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT id, email, message, created_at
      FROM feedback
      ORDER BY created_at DESC
      LIMIT 500
    `).all();

    return json({ feedback: result.results || [] });
  }

  if (path === "/api/admin/feedback/delete" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!/^[a-f0-9]{32}$/i.test(id)) {
      return json({ error: "Invalid feedback ID." }, 400);
    }

    await env.DB.prepare(
      "DELETE FROM feedback WHERE id = ?"
    ).bind(id).run();

    return json({ ok: true });
  }

  if (path === "/api/admin/users/delete" && method === "POST") {
    const data = await body(request);
    const id = String(data.id || "");

    if (!/^[a-f0-9]{32}$/i.test(id)) {
      return json({ error: "Invalid user ID." }, 400);
    }

    if (id === auth.user.id) {
      return json({
        error: "You cannot delete your own admin account."
      }, 400);
    }

    const target = await env.DB.prepare(
      "SELECT id FROM users WHERE id = ?"
    ).bind(id).first();

    if (!target) {
      return json({ error: "User not found." }, 404);
    }

    await env.DB.prepare(
      "DELETE FROM sessions WHERE user_id = ?"
    ).bind(id).run();

    await env.DB.prepare(
      "DELETE FROM users WHERE id = ?"
    ).bind(id).run();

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
      await env.DB.prepare(
        "INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)"
      ).bind(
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
      "SELECT id,password_hash FROM users WHERE email = ?"
    ).bind(email).first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return json({ error: "Email or password is incorrect." }, 401);
    }

    userId = user.id;
  }

  const token = random(32);
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(
    "INSERT INTO sessions(id_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)"
  ).bind(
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
    const email = user
      ? user.email
      : String(data.email || "").trim().toLowerCase();

    if (!validEmail(email)) {
      return json({ error: "Enter a valid email address." }, 400);
    }

    await env.DB.prepare(
      "INSERT INTO feedback(id,message,email,created_at) VALUES(?,?,?,?)"
    ).bind(
      random(16),
      message,
      email,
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
  async fetch(request, env) {
    try {
      const response = await route(request, env);
      if (response) return response;
      return env.ASSETS.fetch(request);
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
