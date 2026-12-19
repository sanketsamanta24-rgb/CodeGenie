import test from "node:test";
import assert from "node:assert/strict";
import {
  setupTestDatabase,
  resetTestDatabase,
  closeTestDatabase,
  testDatabaseEnabled,
} from "../test-support/db-helper.js";

await setupTestDatabase();
const { collaboration } = await import("../services/collaboration.js");
const { projects } = await import("../services/projects.js");

test(
  "workspace invitations, approvals, shared project editing and role permissions",
  { skip: !testDatabaseEnabled },
  async () => {
    await resetTestDatabase();
    const owner = { email: "owner@example.test", name: "Workspace Owner" };
    const member = { email: "member@example.test", name: "Workspace Member" };
    const viewer = { email: "viewer@example.test", name: "Workspace Viewer" };
    const project = {
      files: { "src/index.js": "export const value = 1;" },
      folders: [],
      tabs: ["src/index.js"],
      active: "src/index.js",
      overrides: {},
      commits: [],
      reviews: [],
      pulls: [],
      comments: [],
      team: [],
    };
    const createdProject = await projects(owner, {
      action: "create",
      name: "Shared demo",
      project,
    });
    const workspace = await collaboration(owner, {
      action: "create",
      name: "Team Alpha",
    });
    const invite = await collaboration(owner, {
      action: "invite",
      workspaceId: workspace.id,
      mode: "approval",
    });
    assert.equal(typeof invite.token, "string");
    const join = await collaboration(member, {
      action: "join",
      token: invite.token,
    });
    assert.equal(join.status, "pending");
    let ownerView = await collaboration(owner, {
      action: "details",
      workspaceId: workspace.id,
    });
    assert.equal(ownerView.requests.length, 1);
    ownerView = await collaboration(owner, {
      action: "approve",
      workspaceId: workspace.id,
      requestId: ownerView.requests[0].id,
    });
    assert.equal(
      ownerView.members.some((m) => m.email === member.email),
      true,
    );

    await collaboration(owner, {
      action: "share-project",
      workspaceId: workspace.id,
      projectId: createdProject.id,
      permission: "edit",
    });
    const memberList = await projects(member, { action: "list" });
    assert.equal(memberList.sharedItems.length, 1);
    assert.equal(memberList.sharedItems[0].name, "Shared demo");
    const opened = await projects(member, {
      action: "open",
      id: createdProject.id,
    });
    assert.equal(opened.shared, true);
    const changed = structuredClone(opened.project);
    changed.files["src/index.js"] = "export const value = 2;";
    const saved = await projects(member, {
      action: "save",
      id: createdProject.id,
      revision: opened.revision,
      project: changed,
    });
    assert.equal(saved.revision, opened.revision + 1);
    await assert.rejects(
      projects(member, {
        action: "save",
        id: createdProject.id,
        revision: opened.revision,
        project: changed,
      }),
      (error) => error.status === 409,
    );
    const before = await projects(owner, {
      action: "open",
      id: createdProject.id,
    });
    assert.equal(
      before.project.files["src/index.js"],
      project.files["src/index.js"],
    );
    const ref = {
      workspaceId: workspace.id,
      projectId: createdProject.id,
      branchId: saved.branchId,
      revision: saved.revision,
    };
    await collaboration(member, {
      ...ref,
      action: "submit",
      title: "Update value",
    });
    await assert.rejects(collaboration(member, { ...ref, action: "merge" }), {
      status: 403,
    });
    await collaboration(owner, { ...ref, action: "merge" });
    const ownerOpen = await projects(owner, {
      action: "open",
      id: createdProject.id,
    });
    assert.equal(
      ownerOpen.project.files["src/index.js"],
      "export const value = 2;",
    );

    const viewerInvite = await collaboration(owner, {
      action: "invite",
      workspaceId: workspace.id,
      mode: "direct",
    });
    const viewerJoin = await collaboration(viewer, {
      action: "join",
      token: viewerInvite.token,
    });
    assert.equal(viewerJoin.status, "joined");
    await collaboration(owner, {
      action: "role",
      workspaceId: workspace.id,
      email: viewer.email,
      role: "Viewer",
    });
    await collaboration(owner, {
      action: "share-project",
      workspaceId: workspace.id,
      projectId: createdProject.id,
      permission: "edit",
    });
    const viewOnly = await projects(viewer, {
      action: "open",
      id: createdProject.id,
      workspaceId: workspace.id,
    });
    assert.equal(viewOnly.permission, "view");
    await assert.rejects(
      projects(viewer, {
        action: "save",
        id: createdProject.id,
        revision: viewOnly.revision,
        project: viewOnly.project,
      }),
      (error) => error.status === 403,
    );
    await collaboration(owner, {
      action: "remove-member",
      workspaceId: workspace.id,
      email: viewer.email,
    });
    await assert.rejects(
      projects(viewer, { action: "open", id: createdProject.id }),
      (error) => error.status === 404,
    );
  },
);

test(
  "only the owner can share a project they own and revoked links cannot be used",
  { skip: !testDatabaseEnabled },
  async () => {
    await resetTestDatabase();
    const owner = { email: "owner2@example.test", name: "Owner Two" };
    const outsider = { email: "outsider@example.test", name: "Outsider" };
    const workspace = await collaboration(owner, {
      action: "create",
      name: "Private Team",
    });
    const invite = await collaboration(owner, {
      action: "invite",
      workspaceId: workspace.id,
      mode: "direct",
    });
    const current = await collaboration(owner, {
      action: "details",
      workspaceId: workspace.id,
    });
    const invitationId = current.invitations[0].id;
    await collaboration(owner, {
      action: "revoke-invite",
      workspaceId: workspace.id,
      invitationId,
    });
    await assert.rejects(
      collaboration(outsider, { action: "join", token: invite.token }),
      (error) => error.status === 404,
    );
    await assert.rejects(
      collaboration(owner, {
        action: "share-project",
        workspaceId: workspace.id,
        projectId: "11111111-1111-4111-8111-111111111111",
      }),
      (error) => error.status === 404,
    );
  },
);

test.after(async () => {
  await closeTestDatabase();
});
