import test from "node:test";
import assert from "node:assert/strict";
import {
  setupTestDatabase,
  testDatabaseEnabled,
  closeTestDatabase,
} from "../test-support/db-helper.js";
import { projects } from "../services/projects.js";
import { collaboration } from "../services/collaboration.js";
await setupTestDatabase();
test.after(closeTestDatabase);
const [owner, admin, second, editor, viewer] = [
  "owner",
  "admin",
  "second",
  "editor",
  "viewer",
].map((name) => ({ name, email: name + "@example.test" }));
const project = {
  files: { "index.html": "original" },
  folders: [],
  overrides: {},
  active: "index.html",
  tabs: ["index.html"],
  team: [],
  reviews: [],
  comments: [],
  commits: [],
  pulls: [],
};
async function setup() {
  const { id } = await projects(owner, {
    action: "create",
    name: "Team project",
    project,
  });
  const { id: workspaceId } = await collaboration(owner, {
    action: "create",
    name: "Demo",
    projectId: id,
  });
  const team = (user, action, fields = {}) =>
    collaboration(user, { workspaceId, projectId: id, action, ...fields });
  const { token } = await team(owner, "invite");
  for (const u of [admin, second, editor, viewer])
    await team(u, "join", { token });
  for (const u of [admin, second, viewer])
    await team(owner, "role", {
      email: u.email,
      role: u === viewer ? "Viewer" : "Admin",
    });
  const access = (u, action, extra = {}) =>
    projects(u, { id, workspaceId, action, ...extra });
  return { id, team, access, token };
}
const opts = { skip: !testDatabaseEnabled };
test(
  "Owner and Admin boundaries, role changes, removal and rejoining",
  opts,
  async () => {
    const { team, access, token } = await setup();
    for (const action of [
      "delete-workspace",
      "transfer",
      "share-project",
      "unshare-project",
      "role",
    ])
      await assert.rejects(
        team(admin, action, {
          confirm: "Demo",
          email: editor.email,
          role: "Admin",
        }),
        { status: 403 },
      );
    for (const u of [second, owner])
      await assert.rejects(team(admin, "remove-member", { email: u.email }), {
        status: 403,
      });
    await assert.rejects(team(owner, "remove-member", { email: owner.email }), {
      status: 403,
    });
    await assert.rejects(team(editor, "invite"), { status: 403 });
    await assert.rejects(access(admin, "delete", { revision: 1 }), {
      status: 403,
    });
    await team(admin, "invite", { mode: "approval" });
    await team(admin, "remove-member", { email: viewer.email });
    await assert.rejects(team(viewer, "join", { token }), { status: 403 });
    await team(owner, "restore", { email: viewer.email });
    await team(viewer, "join", { token });
    await team(owner, "remove-member", { email: second.email });
    await assert.rejects(access(second, "open"), { status: 404 });
  },
);
test(
  "One assigned project, view-only permissions, private projects and Owner transfer",
  opts,
  async () => {
    const { team, access, id } = await setup();
    const extra = await projects(owner, {
      action: "create",
      name: "Private",
      project,
    });
    await assert.rejects(
      team(owner, "share-project", { projectId: extra.id }),
      { status: 409 },
    );
    await assert.rejects(access(editor, "open", { id: extra.id }), {
      status: 404,
    });
    await team(owner, "share-project", { permission: "view" });
    await assert.rejects(access(admin, "save", { revision: 1, project }), {
      status: 403,
    });
    await assert.rejects(
      team(owner, "transfer", { email: admin.email, confirm: "wrong" }),
      { status: 400 },
    );
    await team(owner, "transfer", { email: admin.email, confirm: "Demo" });
    assert.equal((await team(admin, "details")).role, "Owner");
    assert.equal((await team(owner, "details")).role, "Editor");
    assert.equal((await access(admin, "open")).ownerEmail, admin.email);
    await assert.rejects(access(owner, "delete", { revision: 2 }), {
      status: 403,
    });
    await team(admin, "delete-workspace", { confirm: "Demo" });
    await assert.rejects(access(owner, "open"), { status: 404 });
    assert.equal((await access(admin, "open")).id, id);
    await access(admin, "delete", { revision: 2 });
  },
);
test(
  "Admin can review and merge Editor work, no self-merge or stale overwrite",
  opts,
  async () => {
    const { team, access } = await setup();
    const proposed = { ...project, files: { "index.html": "proposal" } };
    const { branchId, revision } = await access(editor, "save", {
      revision: 1,
      project: proposed,
    });
    const ref = { branchId, revision, title: "Change" };
    await team(editor, "submit", ref);
    assert.equal(
      (await team(admin, "compare", ref)).after.files["index.html"],
      "proposal",
    );
    await team(admin, "reject-change", { ...ref, feedback: "fix" });
    assert.equal((await access(editor, "open")).feedback, "fix");
    await team(editor, "submit", ref);
    await team(admin, "merge", ref);
    const draft = await access(admin, "save", { revision: 2, project });
    const pr = { ...draft, title: "Revert" };
    await team(admin, "submit", pr);
    await assert.rejects(team(admin, "merge", pr), { status: 403 });
    await access(owner, "save", { revision: 2, project: proposed });
    await assert.rejects(team(owner, "merge", pr), { status: 409 });
    assert.equal(
      (await access(owner, "open")).project.files["index.html"],
      "proposal",
    );
  },
);
test(
  "Viewer invitations cannot promote a user or expose private metadata",
  opts,
  async () => {
    const { team, access } = await setup();
    const guest = { email: "invited@example.test", name: "Guest" };
    const invitation = await team(admin, "invite", {
      role: "Viewer",
      mode: "approval",
    });
    await team(guest, "join", { token: invitation.token, role: "Admin" });
    const { requests } = await team(owner, "details");
    await team(admin, "approve", { requestId: requests[0].id, role: "Admin" });
    const result = await team(guest, "details");
    assert.equal(result.role, "Viewer");
  assert.deepEqual((await team(guest,"branches")).entries,[]);
    assert.equal(result.invitations.length, 0);
    assert.equal(result.requests.length, 0);
    assert.equal((await access(guest, "open")).permission, "view");
    await assert.rejects(access(guest, "save", { project, revision: 1 }), {
      status: 403,
    });
  },
);

test("Email invites enforce recipient, role, approval, revocation and mail failure",opts,async t=>{
 const {team,access}=await setup();
 const mail=(await import('nodemailer')).default;
 process.env.GMAIL_USER="sender@example.test";
 process.env.GMAIL_APP_PASSWORD="test-only";
 let code,sendFail=false;
 t.mock.method(mail,"createTransport",()=>({sendMail:async msg=>{
   code=msg.text.match(/^([A-Za-z0-9_-]{43})$/m)?.[1];
   if(sendFail)throw Error("SMTP");
 }}));
 const guest={email:"guest@example.test",name:"Guest"};
 const invite=(user,recipient,mode="approval")=>team(user,"email-invite",{recipient,mode,role:"Viewer"});
 await assert.rejects(invite(editor,guest.email),{status:403});
 await assert.rejects(invite(viewer,guest.email),{status:403});
 assert.deepEqual(await invite(admin,guest.email),{sent:true});
 assert.ok(code);
 await assert.rejects(team({email:"other@example.test"},"join",{token:code}),{status:403});
 assert.equal((await team(guest,"join",{token:code})).status,"pending");
 const request=(await team(owner,"details")).requests.find(r=>r.email===guest.email);
 await team(owner,"approve",{requestId:request.id});
 assert.equal((await team(guest,"join",{token:code})).status,"joined");
 assert.equal((await team(guest,"details")).role,"Viewer");
 await assert.rejects(access(guest,"save",{revision:0,project}),{status:403});
 const other={email:"direct@example.test"};
 await invite(owner,other.email,"direct");
 assert.equal((await team(other,"join",{token:code})).workspace.role,"Viewer");
 await assert.rejects(team(other,"join",{token:code}),{status:404});
 await invite(owner,"revoked@example.test");
 const revoke=(await team(owner,"details")).invitations.find(i=>i.recipient==="revoked@example.test");
 await team(admin,"revoke-invite",{invitationId:revoke.id});
 await assert.rejects(team({email:"revoked@example.test"},"join",{token:code}),{status:404});
 sendFail=true;
 await assert.rejects(invite(owner,"failure@example.test"),{status:503});
 await assert.rejects(team({email:"failure@example.test"},"join",{token:code}),{status:404});
});