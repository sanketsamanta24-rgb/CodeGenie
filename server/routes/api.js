import { projects } from "../services/projects.js";
import { collaboration,projectAccess } from "../services/collaboration.js";
import { github } from "../services/github.js";
import { sendCode, resetPassword, auth, getSession, logout, updateName } from "../services/auth.js";
import {
  completeGoogleAuth,
  exchangeGoogleCode,
  startGoogleAuth,
} from "../services/google-auth.js";
import { reviewWithGemini, documentation } from "../services/gemini.js";
import { previewCode } from "../services/preview.js";
import { runCode } from "../services/runner.js";
import { readBody, send } from "../middleware/http.js";
import { workspace } from "../services/workspace-activity.js";
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} from "../config/env.js";
const limits = new Map();
export async function api(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  if (req.method === "GET" && path === "/api/auth/google/config")
    return send(res, 200, {
      ready: Boolean(
        GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI,
      ),
      start: new URL("/api/auth/google/start", GOOGLE_REDIRECT_URI).href,
    });
  if (req.method === "GET" && path === "/api/health")
    return send(res, 200, { ok: true });
  if (req.method === "GET" && path === "/api/auth/me") {
    const user = await getSession(req);
    return send(
      res,
      user ? 200 : 401,
      user ? { user } : { error: "Login required." },
    );
  }
  const key = req.socket.remoteAddress + ":" + path;
  const now = Date.now();
  let limit = limits.get(key);
  if (!limit || limit.until < now) {
    limit = { count: 0, until: now + 60000 };
    limits.set(key, limit);
  }
  if (++limit.count > (path.includes("/auth/") ? 20 : 90))
    return send(res, 429, {
      error: "Too many requests. Try again in a minute.",
    });
  if (req.method === "GET" && path === "/api/auth/google/start")
    return startGoogleAuth(req, res, new URL(req.url, "http://localhost"));
  if (req.method === "GET" && path === "/api/auth/google/callback")
    return completeGoogleAuth(req, res, new URL(req.url, "http://localhost"));
  if (req.method !== "POST") return send(res, 404, { error: "Not found." });
  if (path === "/api/auth/logout") {
    await logout(req);
    return send(res, 200, { ok: true });
  }
  if (path === "/api/run" && !(await getSession(req)))
    return send(res, 401, { error: "Login required to run code." });
  const large = ["/api/projects", "/api/github"].includes(path);
  if (large && !(await getSession(req)))
    return send(res, 401, { error: "Sign in first." });
  const body = await readBody(req, large ? 5500000 : 550000);
  if(body?.teamScope && ["/api/run","/api/docs","/api/review"].includes(path)){
    const {projectId,workspaceId}=body.teamScope;
    const user=await getSession(req);
    const access=user && typeof projectId==="string" && typeof workspaceId==="string" && workspaceId && await projectAccess(user,projectId,workspaceId);
    if(access?.permission!=="edit")return send(res,403,{error:"Team editing access required. Reopen the workspace."});
  }
  if (path === "/api/auth/send-code") return send(res,200,await sendCode(body));
  if (path === "/api/auth/reset-password") return send(res,200,await resetPassword(body));
  if (path === "/api/auth/profile")
    return send(res, 200, await updateName(req, body));
  if (path === "/api/docs")
    return await getSession(req)
      ? send(res, 200, await documentation(body.code))
      : send(res, 401, { error: "Login required." });
  if (path === "/api/projects")
    return send(res, 200, await projects(await getSession(req), body));
  if (path === "/api/collaboration")
    return send(res, 200, await collaboration(await getSession(req), body));
  if (path === "/api/github")
    return send(res, 200, await github(await getSession(req), body));
  if (path === "/api/workspace")
    return send(res, 200, await workspace(await getSession(req), body));
  if (path === "/api/auth/login" || path === "/api/auth/register")
    return send(res, 200, await auth(body, path.endsWith("/register")));
  if (path === "/api/auth/google/exchange")
    return send(res, 200, exchangeGoogleCode(body));
  if (path === "/api/review") {
    if (
      typeof body.code !== "string" ||
      !body.code.trim() ||
      body.code.length > 200000
    ) {
      return send(res, 400, {
        error: "Enter code (maximum 200,000 characters).",
      });
    }

    const result = await reviewWithGemini(body.code, body.language);

    const reviewer = await getSession(req);
    if (reviewer && body.workspace && result.engine === "Gemini AI") {
      try {
        await workspace(reviewer, { workspace: body.workspace }, true);
      } catch {
        result.activityWarning =
          "Review succeeded but the workspace count could not be saved.";
      }
    }
    return send(res, 200, result);
  }
  if (path === "/api/preview") {
    const guest = !(await getSession(req));
    if (guest && !["HTML", "CSS", "JavaScript"].includes(body.language))
      return send(res, 401, { error: "Login required to run this language." });
    return send(res, 200, await previewCode(body, { guest }));
  }
  if (path === "/api/run") {
    const controller = new AbortController();
    const cancel = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", cancel);
    try {
      const result = await runCode(body, { signal: controller.signal });
      if (!res.destroyed && !controller.signal.aborted)
        return send(res, 200, result);
    } finally {
      res.removeListener("close", cancel);
    }
    return;
  }
  return send(res, 404, { error: "Not found." });
}