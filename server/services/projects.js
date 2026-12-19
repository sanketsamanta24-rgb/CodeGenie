import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { openBranch, saveBranch } from "./team-changes.js";
import { CollaborationWorkspace, Project } from "../models/mongo.js";
import {
  projectAccess,
  recordProjectOwnerUpdate,
  sharedProjectsFor,
} from "./collaboration.js";

export function fail(message, status = 400) {
  throw Object.assign(Error(message), { status });
}
export const safeFile = (p) =>
  typeof p === "string" &&
  p.length < 180 &&
  /^[\w.-]+(?:\/[\w.-]+)*$/.test(p) &&
  !p
    .split("/")
    .some((x) =>
      /^(?:\.|\.\.|__proto__|constructor|prototype|\.git|node_modules|\.env.*|\.npmrc|\.netrc|\.ssh|.*\.(pem|key|p12|pfx))$/i.test(
        x,
      ),
    );
function validate(p) {
  if (
    !p?.files ||
    typeof p.files !== "object" ||
    Array.isArray(p.files) ||
    !Array.isArray(p.folders) ||
    !Array.isArray(p.tabs) ||
    !p.overrides ||
    typeof p.overrides !== "object" ||
    !["commits", "reviews", "pulls", "comments", "team"].every((k) =>
      Array.isArray(p[k]),
    )
  )
    fail("Invalid project format.");
  const paths = Object.keys(p.files);
  if (
    paths.length + p.folders.length > 300 ||
    Buffer.byteLength(JSON.stringify(p)) > 5000000
  )
    fail("Maximum 300 entries and 5 MB including history.");
  for (const path of [...paths, ...p.folders]) {
    if (
      !safeFile(path) ||
      path
        .split("/")
        .slice(0, -1)
        .some((_, i) =>
          Object.hasOwn(
            p.files,
            path
              .split("/")
              .slice(0, i + 1)
              .join("/"),
          ),
        )
    )
      fail(
        "Unsupported or sensitive file path. Remove secrets and check folder names.",
      );
  }
  if (
    paths.some((f) => typeof p.files[f] !== "string") ||
    p.folders.some((f) => Object.hasOwn(p.files, f)) ||
    p.tabs.some((f) => !paths.includes(f)) ||
    (p.active !== "" && !paths.includes(p.active))
  )
    fail("Invalid file, tab or folder.");
}
const summary = ({ id, name, revision, updated, project }) => ({
  id,
  name,
  revision,
  updated,
  paths: Object.keys(project.files),
});

export async function projects(user, body) {
  if (!user?.email) fail("Sign in first.", 401);
  const email = user.email.toLowerCase();
  if (body.action === "list") {
    const owned = await Project.find({ ownerEmail: email })
      .sort({ updated: -1 })
      .lean();
    const sharedItems = [];
    for (const access of await sharedProjectsFor(user)) {
      const shared = await Project.findOne({
        id: access.projectId,
        ownerEmail: access.ownerEmail,
      }).lean();
      if (shared)
        sharedItems.push({
          ...summary(shared),
          workspaceId: access.workspaceId,
          workspaceName: access.workspaceName,
          permission: access.permission,
          accessRole: access.accessRole,
          ownerEmail: access.ownerEmail,
        });
    }
    return {
      items: owned.map(summary),
      sharedItems: sharedItems.sort((a, b) => b.updated - a.updated),
    };
  }
  const create = body.action === "create";
  const id = create ? randomUUID() : body.id;
  if (typeof id !== "string" || !/^[-a-f0-9]{36}$/.test(id))
    fail("Invalid project ID.");
  let item = create ? null : await Project.findOne({ id, ownerEmail: email });
  let sharedAccess = null,
    isShared = false;
  if (!create && !item) {
    sharedAccess = await projectAccess(user, id, body.workspaceId || "");
    if (!sharedAccess) fail("Project not found.", 404);
    isShared = true;
    item = await Project.findOne({ id, ownerEmail: sharedAccess.ownerEmail });
    if (!item) fail("Shared project is no longer available.", 404);
  }
  if (isShared) {
    if (body.action === "open") return openBranch(item, sharedAccess, email);
    if (body.action !== "save" || sharedAccess.permission !== "edit")
      fail("You cannot change this shared project.", 403);
    validate(body.project);
    return mongoose.connection.transaction(async () => {
      const access = await projectAccess(user, id, sharedAccess.workspaceId);
      if (
        !access ||
        access.permission !== "edit" ||
        access.ownerEmail !== item.ownerEmail
      )
        fail("Access changed.", 403);
      await CollaborationWorkspace.updateOne(
        { id: access.workspaceId },
        { $inc: { __v: 1 } },
      );
      return saveBranch(item, access, email, body);
    });
  }
  if (!create && body.action === "open") return item.toObject();
  if (!create && item.revision !== body.revision)
    fail(
      "Project changed elsewhere. Reload the latest version before saving.",
      409,
    );
  if (!create && body.action === "delete") {
    if (await CollaborationWorkspace.exists({ "sharedProjects.projectId": id }))
      fail("Stop sharing this project before deleting it.", 409);
    const removed = await Project.deleteOne({
      id,
      ownerEmail: email,
      revision: body.revision,
    });
    if (!removed.deletedCount)
      fail(
        "Project changed elsewhere. Reload the latest version before deleting.",
        409,
      );
    return { ok: true };
  }
  if (create || body.action === "rename") {
    if (
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.length > 80 ||
      /[\\/]/.test(body.name)
    )
      fail("Choose a project name without slashes (1–80 characters).");
  }
  if (create || body.action === "save") validate(body.project);
  else if (body.action !== "rename") fail("Unknown action.");
  const next = {
    id,
    ownerEmail: email,
    name: create || body.action === "rename" ? body.name.trim() : item.name,
    revision: (item?.revision || 0) + 1,
    updated: Date.now(),
    project: create || body.action === "save" ? body.project : item.project,
  };
  if (create) {
    await Project.create(next);
  } else {
    const updated = await Project.findOneAndUpdate(
      { id, ownerEmail: next.ownerEmail, revision: body.revision },
      {
        $set: {
          name: next.name,
          project: next.project,
          revision: next.revision,
          updated: next.updated,
        },
      },
      { new: true },
    );
    if (!updated)
      fail(
        "Project changed elsewhere. Reload the latest version before saving.",
        409,
      );
  }
  if (!create) await recordProjectOwnerUpdate(user, id, next.name);
  return summary(next);
}