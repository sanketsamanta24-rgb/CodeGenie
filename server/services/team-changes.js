import { Branch, Project, CollaborationWorkspace } from "../models/mongo.js";

function check(ok, message, status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
const keyFor = (workspaceId, projectId, author) => ({
  workspaceId,
  projectId,
  author,
});
const codeOnly = ({ files, folders, active, tabs, overrides }) => ({
  files,
  folders,
  active,
  tabs,
  overrides,
});
export function teamCopy(project) {
  return {
    ...codeOnly(project),
    autoSave: true,
    commits: [],
    comments: [],
    reviews: [],
    pulls: [],
    team: [],
  };
}
export async function openBranch(item, access, author) {
  const key = keyFor(access.workspaceId, item.id, author);
  const branch =
    access.permission === "edit" ? await Branch.findOne(key).lean() : null;
  return {
    id: item.id,
    name: item.name,
    revision: branch?.revision ?? item.revision,
    branchId: branch?._id.toString() || "",
    base: branch?.base ?? item.revision,
    project: branch?.project ?? teamCopy(item.project),
    shared: true,
    workspaceId: access.workspaceId,
    workspaceName: access.workspaceName,
    ownerEmail: item.ownerEmail,
    permission: access.permission,
    branchState: branch?.state || "main",
    feedback: branch?.feedback,
  };
}
export async function saveBranch(item, access, author, body) {
  const key = keyFor(access.workspaceId, item.id, author);
  const old = await Branch.findOne(key);
  check(
    !old || old.state === "draft",
    "Withdraw the pending pull request before editing.",
    409,
  );
  check(
    old
      ? old.id === body.branchId && old.revision === body.revision
      : !body.branchId && body.revision === item.revision,
    "Branch changed. Reopen the project.",
    409,
  );
  const next = { project: body.project, revision: body.revision + 1 };
  let saved;
  if (old)
    saved = await Branch.findOneAndUpdate(
      { ...key, _id: old._id, state: "draft", revision: old.revision },
      { $set: next },
      { new: true },
    );
  else {
    try {
      saved = await Branch.create({ ...key, ...next, base: item.revision });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  check(saved, "Branch changed. Reload your project.", 409);
  return {
    id: item.id,
    revision: saved.revision,
    branchId: saved.id,
    shared: true,
  };
}
export async function changes(data, current, body, log) {
  const { action, projectId } = body;
  const share = data.sharedProjects.find(
    (p) => p.projectId === projectId && p.ownerEmail === data.ownerEmail,
  );
  check(share, "This project is not assigned to the workspace.");
  const main = await Project.findOne({
    id: projectId,
    ownerEmail: data.ownerEmail,
  });
  check(main, "Project unavailable.", 404);
  const key = { workspaceId: data.id, projectId };
  const manager = ["Owner", "Admin"].includes(current.role);
  const editable = current.role !== "Viewer" && share.permission === "edit";
  if (action === "branches") {
    if (!editable && !manager) return {entries: [], main:main.revision};
    const entries = await Branch.find({
      ...key,
      $or: [
        ...(manager ? [{ state: "pending" }] : []),
        ...(editable ? [{ author: current.email }] : []),
      ],
    })
      .select("-project")
      .lean();
    return { entries, main: main.revision };
  }
  check(
    typeof body.branchId === "string" && /^[0-9a-f]{24}$/.test(body.branchId),
    "Invalid change ID.",
    400,
  );
  const b = await Branch.findOne({ ...key, _id: body.branchId });
  check(
    b && b.revision === body.revision,
    "Change is out of date. Refresh the team.",
    409,
  );
  const mine = current.email === b.author;
  if (action === "discard") {
    check(mine, "Only the author can discard a branch.");
    await b.deleteOne();
    return { ok: true };
  }
  if (action === "submit" || action === "withdraw") {
    check(mine && editable, "Only the author can submit or withdraw.");
    check(
      b.state === (action === "submit" ? "draft" : "pending"),
      "Refresh your branch.",
      409,
    );
    if (action === "submit") {
      check(
        main.revision === b.base,
        "Main changed. Save a copy of your work, discard the draft and reapply changes.",
        409,
      );
      check(
        typeof body.title === "string" &&
          body.title.trim() &&
          body.title.length <= 120,
        "Enter a short title.",
        400,
      );
      b.title = body.title.trim();
      b.feedback = "";
      b.state = "pending";
    } else b.state = "draft";
    await b.save();
    log(
      data,
      current.name +
        " " +
        (action === "submit" ? "submitted" : "withdrew") +
        " a pull request",
      current.email,
    );
    return { ok: true };
  }
  check(manager && b.state === "pending", "Owner or Admin review required.");
  if (action === "compare")
    return {
      before: codeOnly(main.project),
      after: codeOnly(b.project),
      base: b.base,
      revision: main.revision,
    };
  check(!mine, "Another manager must review your pull request.");
  if (action === "reject-change") {
    b.feedback = String(body.feedback || "Changes requested").slice(0, 500);
    b.state = "draft";
    await b.save();
  } else {
    check(action === "merge", "Unknown review action.", 400);
    check(
      share.permission === "edit" &&
        ["Admin", "Editor"].includes(
          data.members.find((m) => m.email === b.author)?.role,
        ),
      "Author no longer has access.",
    );
    check(
      main.revision === b.base,
      "Main has changed. Request changes before merging.",
      409,
    );
    main.project = { ...main.project, ...codeOnly(b.project) };
    main.revision++;
    main.updated = Date.now();
    await main.save();
    await b.deleteOne();
  }
  log(
    data,
    current.name +
      (action === "merge" ? " merged " : " requested changes on ") +
      b.title,
    current.email,
  );
  return { ok: true };
}

export async function ownerAction(data, current, body, log) {
  check(
    current.role === "Owner" && data.ownerEmail === current.email,
    "Only the Owner can do this.",
  );
  check(body.confirm === data.name, "Type the workspace name to confirm.", 400);
  if (body.action === "delete-workspace") {
    await Branch.deleteMany({ workspaceId: data.id });
    await data.deleteOne();
    return { deleted: true };
  }
  const target = data.members.find((m) => m.email === body.email);
  check(
    target && target.role !== "Owner",
    "Choose another current member.",
    400,
  );
  check(
    data.sharedProjects.length <= 1,
    "Keep one assigned project before transferring.",
    409,
  );
  const share = data.sharedProjects[0];
  if (share) {
    check(
      share.ownerEmail === current.email,
      "Remove legacy shares first.",
      409,
    );
    check(
      !(await CollaborationWorkspace.exists({
        id: { $ne: data.id },
        "sharedProjects.projectId": share.projectId,
      })),
      "Unshare this project from other teams first.",
      409,
    );
    const result = await Project.updateOne(
      { id: share.projectId, ownerEmail: current.email },
      { $set: { ownerEmail: target.email }, $inc: { revision: 1 } },
    );
    check(result.modifiedCount, "Project unavailable.", 409);
    share.ownerEmail = target.email;
    share.sharedBy = target.email;
  }
  check(
    !(await Branch.exists({ workspaceId: data.id })),
    "Resolve or discard all branches before transferring ownership.",
    409,
  );
  data.ownerEmail = target.email;
  target.role = "Owner";
  current.role = "Editor";
  data.invitations = [];
  data.requests = [];
  log(data, "Ownership transferred to " + target.name, current.email);
}