import { createHash, randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { changes, ownerAction } from "./team-changes.js";
mongoose.set("transactionAsyncLocalStorage", true);
import { Branch, CollaborationWorkspace, Project } from "../models/mongo.js";

import nodemailer from "nodemailer";

async function deliverInvite(job) {
  const {recipient, token, mode, role, workspaceId, invitationId, name} = job;
  try {
    const transport = nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, "") },
      connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000,
    });
    const lines = [
      "Code Genie | Team invitation", "",
      "Workspace: " + name.replace(/[\r\n]/g, " "),
      "Your role: " + role,
      mode === "approval" ? "An Owner or Admin must approve your request." : "You can join directly.",
      "", "Sign in with this email address. Select Join a Workspace, paste this invitation code and click Continue.",
      "", token, "", "The code expires in 7 days. Do not forward it.",
      "If you did not expect this invitation, ignore this email.",
    ];
    await transport.sendMail({
      from: { name: "Code Genie", address: process.env.GMAIL_USER.trim() },
      to: {name:"", address:recipient},
      subject: "Code Genie team invitation",
      text: lines.join("\n"),
    });
    return {sent:true};
  } catch {
    await serial(async () => {
      const data = await CollaborationWorkspace.findOne({id:workspaceId});
      const invite = data?.invitations.find(i=>i.id===invitationId);
      if (invite && !invite.revoked) {
        invite.revoked = true;
        await save(data);
      }
    });
    fail("Email delivery failed. Check the sender settings and retry in a minute.", 503);
  }
}

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const emailOf = (user) =>
  String(user?.email || "")
    .trim()
    .toLowerCase();
const clean = (value, max = 100) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail("Enter a valid value.");
  return value.trim();
};
const hash = (value) => createHash("sha256").update(value).digest("hex");
function memberOf(data, email) {
  return data.members.find((m) => m.email === email);
}
function requireMember(data, email) {
  const member = memberOf(data, email);
  if (!member) fail("You are not a member of this workspace.", 403);
  return member;
}
function requireManager(data, email) {
  const member = requireMember(data, email);
  if (!["Owner", "Admin"].includes(member.role))
    fail("Only the workspace owner or an admin can do this.", 403);
  return member;
}
function log(data, text, email) {
  data.activity.unshift({
    id: randomUUID(),
    text,
    email,
    date: new Date().toISOString(),
  });
  data.activity = data.activity.slice(0, 100);
}
function view(data, email) {
  const manager = ["Owner", "Admin"].includes(memberOf(data, email)?.role);
  return {
    id: data.id,
    name: data.name,
    type: "Team",
    role: memberOf(data, email)?.role || "Member",
    removed: memberOf(data, email)?.role === "Owner" ? data.removed || [] : [],
    ownerEmail: data.ownerEmail,
    joinMode: data.joinMode,
    members: data.members,
    requests: manager ? data.requests : [],
    invitations: (manager ? data.invitations : [])
      .filter((i) => !i.revoked && i.expiresAt > Date.now())
      .map(({ tokenHash, ...i }) => i),
    sharedProjects:
      data.ownerEmail === email ||
      (data.sharedProjects.length === 1 &&
        data.sharedProjects[0].ownerEmail === data.ownerEmail)
        ? data.sharedProjects
        : [],
    activity: data.activity.slice(0, 30),
  };
}
let queue = Promise.resolve();
function serial(fn) {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}
async function save(data) {
  for (const field of [
    "members",
    "requests",
    "invitations",
    "sharedProjects",
    "activity",
  ])
    data.markModified(field);
  try {
    await data.save();
  } catch (error) {
    if (error?.name === "VersionError")
      fail("Workspace changed in another session. Refresh and try again.", 409);
    throw error;
  }
}
async function getWorkspace(id) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
    fail("Invalid workspace ID.");
  const data = await CollaborationWorkspace.findOne({ id });
  if (!data) fail("Workspace not found.", 404);
  return data;
}

export function collaboration(user, body = {}) {
  const perform = async () => {
    const email = emailOf(user);
    if (!email) fail("Sign in first.", 401);
    const action = body.action;
    if (action === "create") {
      const name = clean(body.name, 80);
      const id = randomUUID();
      const data = new CollaborationWorkspace({
        id,
        name,
        ownerEmail: email,
        joinMode: "both",
        members: [
          {
            email,
            name: user.name || email,
            role: "Owner",
            joinedAt: new Date().toISOString(),
          },
        ],
        requests: [],
        invitations: [],
        sharedProjects: [],
        activity: [],
      });
      if (body.projectId) {
        if (
          typeof body.projectId !== "string" ||
          !(await Project.exists({ id: body.projectId, ownerEmail: email }))
        )
          fail("Select your own project.", 403);
        data.sharedProjects.push({
          projectId: body.projectId,
          ownerEmail: email,
          sharedBy: email,
          permission: body.permission === "view" ? "view" : "edit",
          sharedAt: new Date().toISOString(),
        });
      }
      log(data, `${user.name || email} created the workspace`, email);
      await save(data);
      return view(data, email);
    }
    if (action === "join") {
      const tokenHash = hash(clean(body.token, 200));
      const data = await CollaborationWorkspace.findOne({
        "invitations.tokenHash": tokenHash,
      });
      const invite = data?.invitations.find(
        (i) =>
          i.tokenHash === tokenHash && !i.revoked && i.expiresAt > Date.now(),
      );
      // Continue after approval opens an existing membership without granting a new one.
      if (!invite && data && memberOf(data,email) && data.invitations.some(i =>
        i.tokenHash === tokenHash && i.recipient === email && i.approved && i.expiresAt > Date.now()
      )) return { status: "joined", workspace: view(data, email) };
      if (!data || !invite)
        fail("This invitation link is invalid, expired or revoked.", 404);
      if (invite.recipient && invite.recipient !== email)
        fail("Sign in with the email address that received this invitation.", 403);
      if (memberOf(data, email))
        return { status: "joined", workspace: view(data, email) };
      if (data.removed?.includes(email))
        fail("Ask the owner to restore access before joining.", 403);
      const pending = data.requests.find(
        (r) => r.email === email && r.status === "Pending",
      );
      if (invite.mode === "approval") {
        if (pending && invite.recipient && pending.emailInviteId !== invite.id)
          fail("You already have a pending request. Ask the manager to review it first.",409);
        if (!pending) {
          data.requests.unshift({
            id: randomUUID(),
            email,
            name: user.name || email,
            status: "Pending",
            ...(invite.recipient ? {emailInviteId:invite.id} : {}),
            role: invite.role === "Viewer" ? "Viewer" : "Editor",
            createdAt: new Date().toISOString(),
          });
          log(data, `${user.name || email} requested to join`, email);
          await save(data);
        }
        return { status: "pending", workspaceName: data.name };
      }
      if (invite.recipient) invite.revoked=true;
      data.members.push({
        email,
        name: user.name || email,
        role: invite.role === "Viewer" ? "Viewer" : "Editor",
        joinedAt: new Date().toISOString(),
      });
      data.requests = data.requests.filter((r) => r.email !== email);
      log(data, `${user.name || email} joined the workspace`, email);
      await save(data);
      return { status: "joined", workspace: view(data, email) };
    }
    if (action === "list") {
      const workspaces = await CollaborationWorkspace.find({
        "members.email": email,
      }).lean();
      return { workspaces: workspaces.map((w) => view(w, email)) };
    }
    const data = await getWorkspace(body.workspaceId);
    const current = requireMember(data, email);
    switch (action) {
      case "details":
        return view(data, email);
      case "email-invite":
      case "invite": {
        requireManager(data, email);
        let recipient;
        if (action === "email-invite") {
          recipient=clean(body.recipient,254).toLowerCase();
          if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(recipient))
            fail("Enter one valid email address.");
          if (!process.env.GMAIL_USER?.trim() || !process.env.GMAIL_APP_PASSWORD?.trim())
            fail("Configure Gmail on the server first.",503);
          if (data.sharedProjects.length !== 1) fail("Share one project first.");
          if (memberOf(data,recipient)) fail("This person is already a member.");
          if (data.removed?.includes(recipient)) fail("Restore access first.",403);
          if (data.requests.some(r=>r.email===recipient && r.status==="Pending"))
            fail("Review this person's pending request first.",409);
          const recent=data.invitations.filter(i=>i.recipient && i.createdAt>Date.now()-3600000);
          if(recent.length>=30 || recent.some(i=>i.recipient===recipient && i.createdAt>Date.now()-60000))
            fail("Invitation limit reached. Please wait before sending again.",429);
          if(data.invitations.some(i=>i.recipient===recipient && !i.revoked && i.expiresAt>Date.now()))
            fail("An active invite exists. Revoke it before sending a replacement.",409);
        }
        const mode = body.mode === "approval" ? "approval" : "direct";
        const token = randomBytes(32).toString("base64url");
        data.invitations.unshift({
          id: randomUUID(),
          tokenHash: hash(token),
          ...(recipient ? {recipient} : {}),
          role: body.role === "Viewer" ? "Viewer" : "Editor",
          mode,
          createdAt: Date.now(),
          expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
          revoked: false,
          createdBy: email,
        });
        log(
          data,
          `${current.name} created a ${mode === "approval" ? "approval-required" : "direct-join"} invitation`,
          email,
        );
        await save(data);
        if (recipient) return {recipient,token,mode,role:data.invitations[0].role,
          name:data.name,invitationId:data.invitations[0].id,workspaceId:data.id};
        return { token, mode, expiresAt: data.invitations[0].expiresAt };
      }
      case "revoke-invite": {
        requireManager(data, email);
        const invitation = data.invitations.find(
          (i) => i.id === body.invitationId,
        );
        if (!invitation) fail("Invitation not found.", 404);
        invitation.revoked = true;
        data.requests=data.requests.filter(r=>r.emailInviteId!==invitation.id || r.status!=="Pending");
        log(data, "Revoked an invitation link", email);
        await save(data);
        return view(data, email);
      }
      case "approve":
      case "reject": {
        requireManager(data, email);
        const request = data.requests.find(
          (r) => r.id === body.requestId && r.status === "Pending",
        );
        if (!request) fail("This join request is no longer pending.", 404);
        if (request.emailInviteId) {
          const source=data.invitations.find(i=>i.id===request.emailInviteId);
          if(action==="approve" && (!source || source.revoked || source.expiresAt<=Date.now() || source.recipient!==request.email))
            fail("Invitation expired. Decline this request and invite again.",409);
          if(source) { source.revoked=true; source.approved=action==="approve"; }
        }
        request.status = action === "approve" ? "Approved" : "Rejected";
        request.reviewedAt = new Date().toISOString();
        request.reviewedBy = email;
        if (action === "approve" && !memberOf(data, request.email))
          data.members.push({
            email: request.email,
            name: request.name,
            role: request.role === "Viewer" ? "Viewer" : "Editor",
            joinedAt: new Date().toISOString(),
          });
        log(
          data,
          `${request.name} was ${action === "approve" ? "approved to join" : "declined from joining"}`,
          email,
        );
        await save(data);
        return view(data, email);
      }
      case "role": {
        if (current.role !== "Owner")
          fail("Only the owner can change member roles.", 403);
        const member = data.members.find(
          (m) => m.email === String(body.email || "").toLowerCase(),
        );
        if (!member || member.role === "Owner")
          fail("Member not found or role cannot be changed.", 404);
        if (!["Admin", "Editor", "Viewer"].includes(body.role))
          fail("Choose Admin, Editor or Viewer.");
        if (
          body.role === "Viewer" &&
          (await Branch.exists({ workspaceId: data.id, author: member.email }))
        ) {
          if (!body.discard)
            fail(
              "This member has unmerged work. Confirm discard to continue.",
              409,
            );
          await Branch.deleteMany({
            workspaceId: data.id,
            author: member.email,
          });
        }
        member.role = body.role;
        log(data, `Changed ${member.name}'s role to ${body.role}`, email);
        await save(data);
        return view(data, email);
      }
      case "restore": {
        if (current.role !== "Owner") fail("Owner required.", 403);
        data.removed = data.removed.filter((e) => e !== body.email);
        await save(data);
        return view(data, email);
      }
      case "remove-member": {
        requireManager(data, email);
        const target = data.members.find(
          (m) => m.email === String(body.email || "").toLowerCase(),
        );
        if (
          !target ||
          target.role === "Owner" ||
          (current.role !== "Owner" && target.role === "Admin")
        )
          fail("This member cannot be removed.", 403);
        data.removed.push(target.email);
        data.requests = data.requests.filter((r) => r.email !== target.email);
        await Branch.deleteMany({ workspaceId: data.id, author: target.email });
        data.members = data.members.filter((m) => m.email !== target.email);
        log(data, `Removed ${target.name} from the workspace`, email);
        await save(data);
        return view(data, email);
      }
      case "share-project": {
        if (current.role !== "Owner") fail("Owner required.", 403);
        const projectId = clean(body.projectId, 50);
        if (!/^[a-f0-9-]{36}$/i.test(projectId)) fail("Invalid project ID.");
        if (!(await Project.exists({ id: projectId, ownerEmail: email })))
          fail("Only your own saved projects can be shared.", 404);
        const permission = body.permission === "view" ? "view" : "edit";
        const existing = data.sharedProjects.find(
          (p) => p.projectId === projectId && p.ownerEmail === email,
        );
        if (!existing && data.sharedProjects.length)
          fail(
            "Only one project per workspace. Stop sharing the previous project first.",
            409,
          );
        if (
          permission === "view" &&
          (await Branch.exists({ workspaceId: data.id, projectId }))
        )
          fail(
            "Resolve or discard outstanding branches before changing everyone to view only.",
            409,
          );
        if (existing) {
          existing.permission = permission;
          existing.updatedAt = new Date().toISOString();
        } else
          data.sharedProjects.push({
            projectId,
            ownerEmail: email,
            permission,
            sharedBy: email,
            sharedAt: new Date().toISOString(),
          });
        log(
          data,
          `${current.name} shared a project (${permission} access)`,
          email,
        );
        await save(data);
        return view(data, email);
      }
      case "unshare-project": {
        if (current.role !== "Owner") fail("Owner required.", 403);
        const projectId = clean(body.projectId, 50);
        if (await Branch.exists({ workspaceId: data.id, projectId }))
          fail("Resolve or discard team branches first.", 409);
        data.invitations = [];
        data.requests = [];
        data.sharedProjects = data.sharedProjects.filter(
          (p) => !(p.projectId === projectId),
        );
        log(data, "Stopped sharing a project", email);
        await save(data);
        return view(data, email);
      }
      case "transfer":
      case "delete-workspace": {
        const result = await ownerAction(data, current, body, log);
        if (result) return result;
        await save(data);
        return view(data, email);
      }
      case "branches":
      case "compare":
      case "submit":
      case "withdraw":
      case "discard":
      case "reject-change":
      case "merge": {
        const result = await changes(data, current, body, log);
        if (!["branches", "compare"].includes(action)) await save(data);
        return result;
      }
      default:
        fail("Unknown collaboration operation.");
    }
  };
  const atomic = [
    "transfer",
    "delete-workspace",
    "merge",
    "reject-change",
    "submit",
    "withdraw",
    "remove-member",
    "role",
    "unshare-project",
    "discard",
    "share-project",
  ];
  const pendingResult = serial(() =>
    atomic.includes(body.action)
      ? mongoose.connection.transaction(perform)
      : perform(),
  );
  return body.action==="email-invite" ? pendingResult.then(deliverInvite) : pendingResult;
}

export async function sharedProjectsFor(user) {
  const email = emailOf(user);
  const workspaces = await CollaborationWorkspace.find({
    "members.email": email,
  }).lean();
  const result = [];
  for (const data of workspaces) {
    const member = memberOf(data, email);
    for (const project of data.sharedProjects) {
      if (
        project.ownerEmail === email ||
        data.sharedProjects.length !== 1 ||
        project.ownerEmail !== data.ownerEmail
      )
        continue;
      result.push({
        ...project,
        permission: member.role === "Viewer" ? "view" : project.permission,
        workspaceId: data.id,
        workspaceName: data.name,
        accessRole: member.role,
      });
    }
  }
  return result;
}

export async function projectAccess(user, projectId, workspaceId = "") {
  const email = emailOf(user);
  const filter = {
    "members.email": email,
    "sharedProjects.projectId": projectId,
  };
  if (workspaceId && typeof workspaceId !== "string")
    fail("Invalid workspace ID.");
  if (workspaceId) filter.id = workspaceId;
  const docs = await CollaborationWorkspace.find(filter).lean();
  for (const data of docs) {
    const member = memberOf(data, email);
    const shared = data.sharedProjects.find((p) => p.projectId === projectId);
    if (
      shared &&
      data.sharedProjects.length === 1 &&
      shared.ownerEmail === data.ownerEmail
    )
      return {
        ...shared,
        permission: member.role === "Viewer" ? "view" : shared.permission,
        workspaceId: data.id,
        workspaceName: data.name,
        memberRole: member.role,
      };
  }
  return null;
}

export async function recordProjectOwnerUpdate(user, projectId, projectName) {
  const email = emailOf(user);
  return serial(async () => {
    const docs = await CollaborationWorkspace.find({
      sharedProjects: { $elemMatch: { projectId, ownerEmail: email } },
    });
    for (const data of docs) {
      log(
        data,
        `${user.name || email} updated shared project ${projectName}`,
        email,
      );
      await save(data);
    }
  });
}