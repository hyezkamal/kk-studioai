const SESSION_SECONDS = 60 * 60 * 24 * 7;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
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

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(salt),
      iterations: 210000,
      hash: "SHA-256"
    },
    material,
    256
  );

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
      ).bind(userId, email, hash, Math.floor(Date.now() / 1000)).run();
    } catch {
      return json({ error: "This email may already be registered." }, 409);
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
  ).bind(await digest(token), userId, now + SESSION_SECONDS, now).run();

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

    await env.DB.prepare(
      "INSERT INTO feedback(id,message,created_at) VALUES(?,?,?)"
    ).bind(random(16), message, Math.floor(Date.now() / 1000)).run();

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
    } catch {
      return json({ error: "Server error. Please try again later." }, 500);
    }
  }
};
                
