import test from "node:test";
import assert from "node:assert/strict";
import { setupTestDatabase, resetTestDatabase, closeTestDatabase, testDatabaseEnabled } from "../test-support/db-helper.js";
import { generateKeyPairSync, sign } from "node:crypto";
await setupTestDatabase();
process.env.GOOGLE_CLIENT_ID = "qa-id";
process.env.GOOGLE_CLIENT_SECRET = "qa-test";
process.env.GEMINI_API_KEY = "qa";
const { projects } = await import("../services/projects.js");
const { github } = await import("../services/github.js");
const { documentation } = await import("../services/gemini.js");
const { startGoogleAuth, completeGoogleAuth, exchangeGoogleCode } =
  await import("../services/google-auth.js");
test.after(async () => { await closeTestDatabase(); });
const user = { email: "owner@example.com" };
const project = {
  files: { "index.html": "Hello" },
  active: "index.html",
  tabs: ["index.html"],
  folders: [],
  overrides: {},
  reviews: [],
  pulls: [],
  team: [],
  comments: [],
  commits: [],
};
test("project ownership, revision conflicts and deletion", { skip: !testDatabaseEnabled }, async () => {
  await resetTestDatabase();
  await assert.rejects(projects(null, { action: "list" }), /Sign in/);
  const a = await projects(user, { action: "create", name: "demo", project });
  const other = { email: "different@example.com" };
  assert.equal((await projects(other, { action: "list" })).items.length, 0);
  await assert.rejects(projects(other, { ...a, action: "open" }), /not found/);
  const b = await projects(user, {
    ...a,
    action: "save",
    project: { ...project, files: { "index.html": "Edited" } },
  });
  await assert.rejects(
    projects(user, { ...a, action: "save", project }),
    /changed elsewhere/,
  );
  assert.equal(
    (await projects(user, { ...a, action: "open" })).project.files[
      "index.html"
    ],
    "Edited",
  );
  await projects(user, { ...b, action: "delete" });
  assert.equal((await projects(user, { action: "list" })).items.length, 0);
});
test("reject unsafe and credential file paths", { skip: !testDatabaseEnabled }, async () => {
  await resetTestDatabase();
  for (const path of ["../o", ".env", "a/.git/config", "private.pem"])
    await assert.rejects(
      projects(user, {
        action: "create",
        name: "test",
        project: { ...project, files: { ...project.files, [path]: "x" } },
      }),
      /sensitive/,
    );
});
test("Google signed callback and single-use exchange against a simulated provider", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  let headers;
  const res = {
    writeHead(status, h) {
      headers = h;
    },
    end() {},
  };
  startGoogleAuth({}, res, new URL("http://localhost/start"));
  const q = new URL(headers.Location).searchParams;
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const content =
    enc({ alg: "RS256", kid: "1" }) +
    "." +
    enc({
      iss: "https://accounts.google.com",
      aud: "qa-id",
      exp: Date.now() / 1000 + 120,
      sub: "sample",
      email: user.email,
      email_verified: true,
      nonce: q.get("nonce"),
    });
  const token =
    content +
    "." +
    sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url");
  t.mock.method(globalThis, "fetch", async (url) =>
    Response.json(
      url.endsWith("/token")
        ? { id_token: token }
        : { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "1" }] },
    ),
  );
  await completeGoogleAuth(
    { headers: { cookie: headers["Set-Cookie"].split(";")[0] } },
    res,
    new URL("http://localhost/callback?state=" + q.get("state") + "&code=demo"),
  );
  const code = new URL(headers.Location).searchParams.get("google_code");
  assert.equal(exchangeGoogleCode({ code }).user.email, user.email);
  assert.throws(() => exchangeGoogleCode({ code }), /expired/);
});
test("GitHub commit flow uses checked head and non-force push (mock)", async (t) => {
  const results = [
    { object: { sha: "base" } },
    { tree: { sha: "old" } },
    { sha: "nexttree" },
    { sha: "new" },
    {},
  ];
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([url, opts]);
    return Response.json(results.shift());
  });
  const args = {
    token: "qa",
    repo: "demo/demo",
    branch: "main",
    action: "push",
    message: "test",
    files: project.files,
    sha: "base",
  };
  assert.equal((await github(user, args)).sha, "new");
  assert.equal(calls[4][1].method, "PATCH");
  assert.equal(JSON.parse(calls[4][1].body).force, false);
  await assert.rejects(github(null, args), /Sign in/);
});
test("documentation response and secret guard (mock)", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      candidates: [{ content: { parts: [{ text: "# Example" }] } }],
    }),
  );
  assert.equal((await documentation("print(1)")).markdown, "# Example");
  await assert.rejects(documentation('password="secret123"'), /credentials/);
});
