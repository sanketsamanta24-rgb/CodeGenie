import { useState, useEffect } from "react";
import { api } from "../services/api";
import { initialProject } from "../utils/project";
import ThemeSwitcher from "../components/ThemeSwitcher";
import "./TeamHub.css";

const call = (action, fields = {}) =>
  api("/collaboration", { ...fields, action });
const roles = {
  Owner:
    "Manage ownership, roles, invitations and main. Review and merge team changes.",
  Admin:
    "Manage invitations and Editors or Viewers. Review changes from other members.",
  Editor: "Work in your own branch and submit changes for review.",
  Viewer:
    "Read the assigned project. Editing, terminal and reviews are unavailable.",
};

export function ProjectChoice({ value, setValue }) {
  const [items, setItems] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    api("/projects", { action: "list" })
      .then((r) => setItems(r.items))
      .catch((e) => setError(e.message));
  }, []);
  return (
    <div className="cg-choice">
      <label>
        Team project
        <select
          value={value.id}
          onChange={(e) => setValue({ ...value, id: e.target.value })}
        >
          <option value="">Create new project</option>
          {items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · existing project
            </option>
          ))}
        </select>
      </label>
      {!value.id && (
        <input
          aria-label="Project name"
          placeholder="Project name (defaults to workspace name)"
          maxLength={80}
          value={value.name}
          onChange={(e) => setValue({ ...value, name: e.target.value })}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export async function createTeam(name, choice) {
  const projectId =
    choice.id ||
    (
      await api("/projects", {
        action: "create",
        name: choice.name.trim() || name.trim(),
        project: initialProject,
      })
    ).id;
  return call("create", { name, projectId });
}

function Compare({ comparison }) {
  const { before, after } = comparison;
  const files = Array.from(
    new Set([...Object.keys(before.files), ...Object.keys(after.files)]),
  ).filter((p) => before.files[p] !== after.files[p]);
  return (
    <div className="cg-diff">
      <p>
        {files.length} changed files · main revision {comparison.revision}
      </p>
      {files.map((p) => (
        <details key={p}>
          <summary>
            {p} ·{" "}
            {before.files[p] === undefined
              ? "Added"
              : after.files[p] === undefined
                ? "Deleted"
                : "Modified"}
          </summary>
          <div>
            {[before, after].map((side, i) => (
              <section key={i}>
                <b>{i ? "Proposed" : "Main"}</b>
                <pre>{side.files[p] ?? "(absent)"}</pre>
              </section>
            ))}
          </div>
        </details>
      ))}
      {["folders", "overrides"].map(
        (k) =>
          JSON.stringify(before[k]) !== JSON.stringify(after[k]) && (
            <details key={k}>
              <summary>Changed {k}</summary>
              <pre>{JSON.stringify([before[k], after[k]], null, 2)}</pre>
            </details>
          ),
      )}
    </div>
  );
}

export default function TeamHub({
  workspaceData,
  user,
  onOpenCodeLab,
  onSwitch,
  theme,
  setTheme,
  onLogout,
}) {
  const dedicated = workspaceData?.type === "Team";
  const [teams, setTeams] = useState([]),
    [id, setId] = useState(dedicated ? workspaceData.id : "");
  const [items, setItems] = useState([]),
    [branches, setBranches] = useState([]),
    [compare, setCompare] = useState(null);
  const [name, setName] = useState(""),
    [choice, setChoice] = useState({ name: "", id: "" }),
    [token, setToken] = useState("");
  const [recipient,setRecipient]=useState("");
  const [inviteRole, setInviteRole] = useState("Editor");
  const [mode, setMode] = useState("approval"),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const [access, setAccess] = useState("edit");
  const team = teams.find((t) => t.id === id),
    role = team?.role,
    owner = role === "Owner",
    manager = owner || role === "Admin";
  const share =
    team?.sharedProjects.length === 1 &&
    team.sharedProjects[0].ownerEmail === team.ownerEmail
      ? team.sharedProjects[0]
      : null;
  const project = items.find(
    (p) =>
      p.id === share?.projectId &&
      (owner ? !p.workspaceId : p.workspaceId === id),
  );
  async function refresh(wanted = id) {
    const [list, projects] = await Promise.all([
      call("list"),
      api("/projects", { action: "list" }),
    ]);
    const selected =
      list.workspaces.find((t) => t.id === wanted) ||
      (!dedicated ? list.workspaces[0] : null);
    setTeams(list.workspaces);
    setItems([...projects.items, ...projects.sharedItems]);
    setId(selected?.id || "");
    setBranches([]);
    setCompare(null);
    const assigned = selected?.sharedProjects;
    if (
      assigned?.length === 1 &&
      selected.ownerEmail === assigned[0].ownerEmail
    ) {
      setAccess(assigned[0].permission);
      const result = await call("branches", {
        workspaceId: selected.id,
        projectId: assigned[0].projectId,
      });
      setBranches(result.entries);
    }
  }
  async function run(fn) {
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    run(() => refresh());
  }, []);
  const act = (action, fields = {}) =>
    run(async () => {
      await call(action, { workspaceId: id, ...fields });
      setLink("");
      await refresh(action === "delete-workspace" ? "" : id);
      setMsg(
        action === "delete-workspace"
          ? "Workspace deleted. Your original project is in Personal Workspace."
          : "Workspace updated.",
      );
    });
  function confirmOwner(action, email) {
    const promptText = email
      ? "Transfer the workspace and entire assigned project, including its history, to " +
        email +
        "? You become an Editor. Invitations will expire."
      : "Delete this workspace, invitations and all unmerged work? The original project stays in My files.";
    const confirm = window.prompt(
      promptText + " Type " + team.name + " to confirm.",
    );
    if (confirm !== null) act(action, { email, confirm });
  }
  const switchTo = (t) =>
    onSwitch({ id: t.id, type: "Team", name: t.name, role: t.role });
  const content = (
    <section className="dash-section team-management cg-team">
      <header>
        <div>
          <h2>
            {dedicated ? team?.name || "Team workspace" : "Team workspaces"}
          </h2>
          <p>
            {team
              ? role + " · " + roles[role]
              : dedicated
                ? "Return to Personal Workspace to select a team."
                : "Create a team or join with an invitation."}
          </p>
        </div>
        <button
          className="small-button subtle"
          disabled={busy}
          onClick={() => run(() => refresh())}
        >
          Refresh
        </button>
      </header>
      {msg && (
        <p className="team-message" role="status">
          {msg}
        </p>
      )}
      <fieldset disabled={busy}>
        {!dedicated && (
          <>
            <div className="team-create-row">
              <form
                className="cg-choice"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => switchTo(await createTeam(name, choice)));
                }}
              >
                <input
                  aria-label="Workspace name"
                  required
                  maxLength={80}
                  placeholder="New workspace name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <ProjectChoice value={choice} setValue={setChoice} />
                <button className="btn-primary">Create Workspace</button>
              </form>
              <form
                className="cg-choice"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    let code = token.trim();
                    try {
                      const p = new URL(code).searchParams;
                      code =
                        p.get("invite") || p.get("workspace_invite") || code;
                    } catch {}
                    const r = await call("join", { token: code });
                    if (r.workspace) switchTo(r.workspace);
                    else setMsg("Request sent. Refresh after approval.");
                  });
                }}
              >
                <b>Join a workspace</b>
                <input
                  required
                  placeholder="Paste invitation link or code"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <button className="small-button">Join Workspace</button>
              </form>
            </div>
            {teams.length > 0 && (
              <div className="team-invite-panel">
                <select
                  aria-label="Select workspace"
                  value={id}
                  onChange={(e) => {
                    setLink("");
                    run(() => refresh(e.target.value));
                  }}
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.role}
                    </option>
                  ))}
                </select>
                {team && (
                  <button
                    className="small-button"
                    onClick={() => switchTo(team)}
                  >
                    Open team dashboard
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {team && (
          <>
            <section className="team-subsection">
              <h3>Team project</h3>
              {project ? (
                <div className="team-project-row">
                  <span>
                    <b>{project.name}</b>
                    <small>
                      {project.paths.length} files ·{" "}
                      {owner
                        ? "Main"
                        : project.permission === "view"
                          ? "View only"
                          : "Your branch"}
                    </small>
                  </span>
                  <button
                    className="btn-primary"
                    onClick={() =>
                      run(async () =>
                        onOpenCodeLab(
                          await api("/projects", {
                            action: "open",
                            id: project.id,
                            workspaceId: id,
                          }),
                        ),
                      )
                    }
                  >
                    Open Code Lab
                  </button>
                </div>
              ) : (
                <p>
                  {team.sharedProjects.length
                    ? "Legacy shares paused. The Owner must keep one owned project."
                    : "The Owner has not assigned a project yet."}
                </p>
              )}
              {owner && !team.sharedProjects.length && (
                <div className="cg-choice">
                  <ProjectChoice value={choice} setValue={setChoice} />
                  <button
                    className="small-button"
                    onClick={() =>
                      run(async () => {
                        const projectId =
                          choice.id ||
                          (
                            await api("/projects", {
                              action: "create",
                              name: choice.name.trim() || team.name,
                              project: initialProject,
                            })
                          ).id;
                        await call("share-project", {
                          workspaceId: id,
                          projectId,
                          permission: "edit",
                        });
                        await refresh();
                      })
                    }
                  >
                    Assign project
                  </button>
                </div>
              )}
              {owner &&
                team.sharedProjects.map((s) => (
                  <div className="team-project-row" key={s.projectId}>
                    {share ? (
                      <select
                        aria-label="Team permission"
                        value={access}
                        onChange={(e) => setAccess(e.target.value)}
                      >
                        <option value="edit">Role-based editing</option>
                        <option value="view">View only for all members</option>
                      </select>
                    ) : (
                      <small>
                        {items.find((i) => i.id === s.projectId)?.name ||
                          s.projectId}
                      </small>
                    )}
                    {share && (
                      <button
                        className="small-button"
                        onClick={() =>
                          act("share-project", {
                            projectId: s.projectId,
                            permission: access,
                          })
                        }
                      >
                        Update access
                      </button>
                    )}
                    <button
                      className="small-button subtle"
                      onClick={() =>
                        window.confirm(
                          "Remove this project and cancel invitations and pending requests?",
                        ) && act("unshare-project", { projectId: s.projectId })
                      }
                    >
                      Stop sharing
                    </button>
                  </div>
                ))}
            </section>
            {share && role !== "Viewer" && (
              <section className="team-subsection">
                <h3>Team pull requests</h3>
                <p>
                  Save your branch in Code Lab, then submit it here. A different
                  Owner or Admin reviews the changes. These requests stay in
                  Code Genie.
                </p>
                {!branches.length && <p>No active changes.</p>}
                {branches.map((b) => {
                  const mine = b.author === user.email,
                    pending = b.state === "pending";
                  const fields = {
                    projectId: share.projectId,
                    branchId: b._id,
                    revision: b.revision,
                  };
                  return (
                    <div key={b._id}>
                      <div className="team-project-row">
                        <span>
                          <b>
                            {b.title || "Draft"} · {b.state}
                          </b>
                          <small>
                            {b.author} · base {b.base} {b.feedback}
                          </small>
                        </span>
                        {mine && !pending && (
                          <button
                            className="small-button"
                            onClick={() => {
                              const title = prompt(
                                "Pull request title",
                                b.title || "",
                              );
                              if (title) act("submit", { ...fields, title });
                            }}
                          >
                            Submit pull request
                          </button>
                        )}
                        {mine && pending && (
                          <button
                            className="small-button"
                            onClick={() => act("withdraw", fields)}
                          >
                            Withdraw
                          </button>
                        )}
                        {mine && !pending && (
                          <button
                            className="small-button subtle"
                            onClick={() =>
                              confirm("Permanently discard your draft?") &&
                              act("discard", fields)
                            }
                          >
                            Discard draft
                          </button>
                        )}
                        {!mine && manager && pending && (
                          <button
                            className="small-button"
                            onClick={() =>
                              run(async () =>
                                setCompare({
                                  ...(await call("compare", {
                                    ...fields,
                                    workspaceId: id,
                                  })),
                                  id: b._id,
                                }),
                              )
                            }
                          >
                            Review
                          </button>
                        )}
                      </div>
                      {compare?.id === b._id && (
                        <>
                          <Compare comparison={compare} />
                          <button
                            className="small-button"
                            disabled={
                              compare.base !== compare.revision ||
                              share.permission !== "edit"
                            }
                            onClick={() =>
                              confirm("Merge these changes into main?") &&
                              act("merge", fields)
                            }
                          >
                            Approve and merge
                          </button>
                          <button
                            className="small-button subtle"
                            onClick={() => {
                              const feedback = prompt("What should change?");
                              if (feedback)
                                act("reject-change", { ...fields, feedback });
                            }}
                          >
                            Request changes
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
            {manager && (
              <>
                <div className="team-invite-panel">
                  <div>
                    <b>Invite teammates</b>
                    <p>Choose initial access. Links expire after seven days.</p>
                  </div>
                  <select
                    aria-label="Invitation role"
                    value={inviteRole}
                    onChange={(e) => {
                      setInviteRole(e.target.value);
                      setLink("");
                    }}
                  >
                    <option>Editor</option>
                    <option>Viewer</option>
                  </select>
                  <select
                    aria-label="Invitation mode"
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value);
                      setLink("");
                    }}
                  >
                    <option value="approval">Request approval</option>
                    <option value="direct">Direct join</option>
                  </select>
                  <button
                    className="btn-primary"
                    disabled={!project}
                    onClick={() =>
                      run(async () => {
                        const r = await call("invite", {
                          workspaceId: id,
                          mode,
                          role: inviteRole,
                        });
                        const url =
                          window.location.origin + "/?invite=" + r.token;
                        setLink(url);
                        await refresh();
                        try {
                          await navigator.clipboard.writeText(url);
                          setMsg("Link copied.");
                        } catch {
                          setMsg("Copy the invitation below.");
                        }
                      })
                    }
                  >
                    Generate invitation link
                  </button>
                  <form style={{display:"flex",gap:10,flex:"1 1 100%",flexWrap:"wrap",alignItems:"center"}}
                    onSubmit={e=>{
                      e.preventDefault();
                      if(busy || !project)return;
                      run(async()=>{
                        const address=recipient.trim();
                        await call("email-invite",{workspaceId:id,role:inviteRole,mode,recipient:address});
                        setLink("");setRecipient("");
                        setMsg("Invitation sent to "+address);
                        await refresh();
                      });
                    }}>
                    <input type="email" required maxLength={254} className="team-invite-link"
                      style={{flex:"1 1 200px",fontSize:14}} aria-label="Teammate email"
                      placeholder="Teammate email" value={recipient}
                      onChange={e=>setRecipient(e.target.value)} />
                    <button type="submit" className="btn-primary" disabled={!project||busy||!recipient.trim()}>Send email invite</button>
                    <p style={{flexBasis:"100%"}}>Only the invited email can use the code. The link button above creates a separate, shareable invitation.</p>
                  </form>
                  {link && (
                    <input
                      className="team-invite-link"
                      readOnly
                      onFocus={(e) => e.target.select()}
                      value={link}
                    />
                  )}
                </div>
                {team.requests
                  .filter((r) => r.status === "Pending")
                  .map((r) => (
                    <div key={r.id} className="team-request-row">
                      <span>
                        {r.email} · {r.role || "Editor"}
                      </span>
                      <button
                        className="small-button"
                        onClick={() => act("approve", { requestId: r.id })}
                      >
                        Approve
                      </button>
                      <button
                        className="small-button subtle"
                        onClick={() => act("reject", { requestId: r.id })}
                      >
                        Reject
                      </button>
                    </div>
                  ))}
                {team.invitations.length > 0 && (
                  <details>
                    <summary>
                      Active invitations ({team.invitations.length})
                    </summary>
                    {team.invitations.map((i) => (
                      <div key={i.id} className="team-request-row">
                        {i.recipient && i.recipient+" · "}{i.role || "Editor"} · {i.mode} · expires{" "}
                        {new Date(i.expiresAt).toLocaleString()}
                        <button
                          className="small-button"
                          onClick={() =>
                            act("revoke-invite", { invitationId: i.id })
                          }
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
            <section className="team-subsection">
              <h3>Members · {team.members.length}</h3>
              {team.members.map((m) => (
                <div key={m.email} className="team-project-row">
                  <span>
                    <b>
                      {m.name} · {m.role}
                    </b>
                    <small>{m.email}</small>
                  </span>
                  {owner && m.role !== "Owner" && (
                    <>
                      <select
                        aria-label={"Role for " + m.email}
                        value={m.role}
                        onChange={(e) => {
                          const role = e.target.value;
                          if (
                            role === "Viewer" &&
                            !confirm(
                              "Switch to read-only access? This discards any unmerged branch belonging to this member.",
                            )
                          )
                            return;
                          act("role", {
                            email: m.email,
                            role,
                            discard: role === "Viewer",
                          });
                        }}
                      >
                        {["Admin", "Editor", "Viewer"].map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <button
                        className="small-button subtle"
                        onClick={() => confirmOwner("transfer", m.email)}
                      >
                        Transfer ownership
                      </button>
                    </>
                  )}
                  {manager &&
                    m.role !== "Owner" &&
                    (owner || m.role !== "Admin") && (
                      <button
                        className="small-button subtle"
                        onClick={() =>
                          confirm(
                            "Remove " + m.email + " and their unmerged work?",
                          ) && act("remove-member", { email: m.email })
                        }
                      >
                        Remove
                      </button>
                    )}
                </div>
              ))}
              {team.removed?.map((email) => (
                <div key={email} className="team-project-row">
                  {email}
                  <button
                    className="small-button"
                    onClick={() => act("restore", { email })}
                  >
                    Allow rejoining
                  </button>
                </div>
              ))}
            </section>
            <details>
              <summary>Workspace activity</summary>
              {team.activity.map((a) => (
                <p key={a.id}>
                  {a.text} · {new Date(a.date).toLocaleString()}
                </p>
              ))}
            </details>
            {owner && (
              <div>
                <button
                  className="small-button subtle"
                  onClick={() => confirmOwner("delete-workspace")}
                >
                  Delete workspace
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
  return dedicated ? (
    <div className="dashboard">
      <main className="dashboard-main cg-team-home">
        <header>
          <strong>Code Genie · Team</strong>
          <ThemeSwitcher theme={theme} setTheme={setTheme} />
          <button
            className="small-button"
            onClick={() =>
              onSwitch({
                name: "Personal Workspace",
                role: "Owner",
                type: "Personal",
              })
            }
          >
            Personal Workspace
          </button>
          <button className="small-button subtle" onClick={onLogout}>
            Log out
          </button>
        </header>
        {content}
      </main>
    </div>
  ) : (
    content
  );
}