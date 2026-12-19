import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import {
  setupTestDatabase,
  resetTestDatabase,
  closeTestDatabase,
  testDatabaseEnabled,
} from "../test-support/db-helper.js";
await setupTestDatabase();
await resetTestDatabase();
process.env.GEMINI_API_KEY = "";
const { app } = await import("../app.js");
const { RUNNER_MODE } = await import("../config/env.js");
test(
  "API restricts guest execution to browser HTML/CSS/JS and supports authentication and guest review",
  { skip: !testDatabaseEnabled },
  async (t) => {
    const server = createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve));
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const post = (path, body, token) =>
      fetch(base + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    assert.equal(
      (await post("/auth/google/exchange", { code: "invalid-one-time-code" }))
        .status,
      401,
    );
    const payload = {
      files: { "main.js": "console.log(42)" },
      activeFile: "main.js",
      language: "JavaScript",
      input: "",
    };
    assert.equal((await post("/run", payload)).status, 401);
    const webFiles = {
      "index.html": "<h1>Guest test</h1>",
      "style.css": "h1{color:red}",
      "script.js": "console.log(42)",
    };
    for (const [language, activeFile] of [
      ["HTML", "index.html"],
      ["CSS", "style.css"],
      ["JavaScript", "script.js"],
    ]) {
      const r = await post("/preview", {
        files: webFiles,
        activeFile,
        language,
      });
      assert.equal(r.status, 200);
      const { html } = await r.json();
      assert.match(html, /Guest test/);
      assert.match(html, /h1\{color:red\}/);
      assert.match(html, /console.log\(42\)/);
      assert.match(html, /Console output/);
      assert.match(html, /Content-Security-Policy/);
    }
    for (const language of [
      "React JSX",
      "Python",
      "Java",
      "C",
      "C++",
      "JSON",
      "Text",
    ]) {
      assert.equal(
        (await post("/preview", { ...payload, language })).status,
        401,
      );
      assert.equal((await post("/run", { ...payload, language })).status, 401);
    }
    assert.equal(
      (
        await post("/preview", {
          files: { ...webFiles, "main.py": "print(42)" },
          activeFile: "script.js",
          language: "JavaScript",
        })
      ).status,
      400,
    );
    assert.equal(
      (await post("/preview", { ...payload, language: "JavaScript" })).status,
      400,
    );
    const review = await post("/review", {
      code: "eval(userInput)",
      language: "JavaScript",
    });
    assert.equal(review.status, 200);
    assert.equal((await review.json()).findings[0].type, "security");
    const email = `test-${randomUUID()}@example.test`,
      password = "local-test-password";
    const mail = (await import("nodemailer")).default;
    process.env.GMAIL_USER = "tester@example.test";
    process.env.GMAIL_APP_PASSWORD = "fake-for-testing";
    let code;
    t.mock.method(mail, "createTransport", () => ({
      sendMail: async ({ text }) => {
        code = text.match(/\d{6}/)?.[0];
      },
    }));
    assert.equal(
      (await post("/auth/register", { name: "Test user", email, password }))
        .status,
      400,
    );
    assert.equal(
      (await post("/auth/send-code", { email, purpose: "signup" })).status,
      200,
    );
    assert.equal(
      (await post("/auth/send-code", { email, purpose: "signup" })).status,
      429,
    );
    assert.equal(
      (
        await post("/auth/register", {
          name: "Test user",
          email,
          password,
          code: "000000",
        })
      ).status,
      400,
    );
    const register = await post("/auth/register", {
      name: "Test user",
      email,
      password,
      code,
    });
    assert.equal(register.status, 200);
    const { token } = await register.json();
    assert.ok(token);
    assert.equal(
      (await post("/auth/login", { email, password: "incorrect" })).status,
      401,
    );
    const login = await post("/auth/login", { email, password });
    assert.equal(login.status, 200);
    const me = await fetch(base + "/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, email);
    const noTeamAuth = await post("/collaboration", {
      action: "create",
      name: "Unauthorized team",
    });
    assert.equal(noTeamAuth.status, 401);
    const teamCreate = await post(
      "/collaboration",
      { action: "create", name: "API team" },
      token,
    );
    assert.equal(teamCreate.status, 200);
    assert.equal((await teamCreate.json()).role, "Owner");
    if (RUNNER_MODE === "trusted-local") {
      const run = await post("/run", payload, token);
      assert.equal(run.status, 200);
      assert.equal((await run.json()).stdout.trim(), "42");
    }
    const preview = await post(
      "/preview",
      {
        files: { "index.html": "<p>test</p>" },
        activeFile: "index.html",
        language: "HTML",
      },
      token,
    );
    assert.equal(preview.status, 200);
    assert.equal((await post("/auth/logout", {}, token)).status, 200);
    assert.equal((await post("/run", payload, token)).status, 401);
    const old = (await login.json()).token;
    assert.equal(
      (await post("/auth/send-code", { email, purpose: "reset" })).status,
      200,
    );
    const reset = { email, code, password: "new-test-password" };
    assert.equal((await post("/auth/reset-password", reset)).status, 200);
    assert.equal((await post("/auth/reset-password", reset)).status, 400);
    assert.equal(
      (
        await fetch(base + "/auth/me", {
          headers: { Authorization: "Bearer " + old },
        })
      ).status,
      401,
    );
    assert.equal((await post("/auth/login", { email, password })).status, 401);
    assert.equal((await post("/auth/login", reset)).status, 200);
  },
);

test.after(async () => {
  await closeTestDatabase();
});
