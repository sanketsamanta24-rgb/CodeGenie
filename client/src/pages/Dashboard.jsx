import { Bell, FolderOpen, LayoutDashboard, BookMarked, GitPullRequest, Users, MessageSquareCode, Settings, ShieldUser, LogOut } from "lucide-react";
import TeamHub from "./TeamHub";
import RepositoryActions from "../components/RepositoryActions";
import Projects from "./Projects";
import {
  useEffect as useWorkspaceEffect,
  useRef as useWorkspaceRef,
} from "react";
import { api as workspaceApi } from "../services/api";
import { makeZip as snapshotZip } from "../utils/zip";
import { download as saveSnapshot } from "../utils/project";
import { useMemo, useState } from "react";
import "./Dashboard.css";
import cglogo from "../assets/cglogo.png";
import ThemeSwitcher from "../components/ThemeSwitcher";

const navGroups = [
  {
    label: "WORKSPACE",
    items: [
      ["My files", FolderOpen],
      ["Overview", LayoutDashboard],
      ["Repositories", BookMarked],
      ["Pull Requests", GitPullRequest],
    ],
  },
  {
    label: "COLLABORATION",
    items: [
      ["Team Members", Users],
      ["Code Comments", MessageSquareCode],
    ],
  },
  { label: "ACCOUNT", items: [["Settings", Settings]] },
];

function AccountAvatar({ user }) {
  const [imageError, setImageError] = useState(false);

  return (
    <span className="user-avatar">
      {user?.picture && !imageError ? (
        <img
          src={user.picture}
          alt="Profile"
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          style={{
            width: "31px",
            height: "31px",
            borderRadius: "50%",
            objectFit: "cover",
            display: "block",
          }}
        />
      ) : (
        (user?.name || "U")[0].toUpperCase()
      )}
    </span>
  );
}
function Dashboard({
  onSwitch,
  workspaceData,
  onOpenCodeLab,
  onProfile,
  onLogout,
  theme,
  setTheme,
  user,
}) {
  const [activePage, setActivePage] = useState("My files");
  const [accountOpen, setAccountOpen] = useState(false);
  const [records, setRecords] = useState(null);
  const [message, setMessage] = useState("");
  const requestNumber = useWorkspaceRef(0);
  const repositoryPending = useWorkspaceRef(false);
  const {
    repositories = [],
    pullRequests = [],
    members = [],
    reviews = 0,
    comments = [],
    activity = [],
  } = records || {};
  async function sync(action, fields = {}) {
    const n = ++requestNumber.current;
    setMessage("");
    try {
      const next = await workspaceApi("/workspace", {
        ...fields,
        workspace: workspaceData,
        action,
      });
      if (n === requestNumber.current) {
  setRecords(next);

  if (next.warning) {
    setMessage(next.warning);
  }
}
      return true;
    } catch (error) {
      if (n === requestNumber.current) setMessage(error.message);
      return false;
    }
  }
  useWorkspaceEffect(() => {
    setRecords(null);
    const reload = () => {
  if (!repositoryPending.current) {
    sync("load");
  }
};
    reload();
    window.addEventListener("focus", reload);
    return () => {
      requestNumber.current++;
      window.removeEventListener("focus", reload);
    };
  }, [workspaceData?.type, workspaceData?.name, user?.email]);
  async function syncRepository(action, fields) {
  if (repositoryPending.current) {
    setMessage(
      "Wait for the current repository operation to finish."
    );

    return false;
  }

  repositoryPending.current = true;

  try {
    return await sync(action, fields);
  } finally {
    repositoryPending.current = false;
  }

    try {
      const { files } = await workspaceApi("/workspace", {
        action: "download",
        name,
        workspace: workspaceData,
      });
      saveSnapshot(name + ".zip", snapshotZip(files), "application/zip");
    } catch (error) {
      setMessage(error.message);
    }
  }
  const [repoForm, setRepoForm] = useState({
    name: "",
    branch: "main",
    language: "JavaScript",
  });
  const [commentText, setCommentText] = useState("");
  const [docInput, setDocInput] = useState("");
  const [generatedDoc, setGeneratedDoc] = useState("");
  const [settingsName, setSettingsName] = useState(
    user?.name || "Code Genie User",
  );
  const [settingsEmail] = useState(user?.email || "user@example.com");
  const role = workspaceData?.role || "Admin";
  const isAdmin =
    role.toLowerCase() === "admin" || role.toLowerCase() === "owner";
  const rolePanelLabel = `${role} Panel`;

  const pageDescriptions = {
    "My files": "Personal Workspace · Recent projects and files",
    Overview: "Your development workspace at a glance.",
    Repositories:
      "Connect and organize the code repositories used by your team.",
    "Pull Requests": "Review proposed changes and track their progress.",
    Commits: "Follow the latest changes made across your projects.",
    "Team Members":
      "Manage workspace members, invitations and responsibilities.",
    "Code Comments": "Keep code discussions and review feedback in one place.",
    "AI Code Review": "Analyze code quality, bugs and possible improvements.",
    Documentation:
      "Create clear project documentation from your code or project notes.",
    Settings: "Manage your profile, workspace preferences and appearance.",
  };
  pageDescriptions[rolePanelLabel] =
    `Your ${role.toLowerCase()} workspace and responsibilities.`;

  const [snapshot,setSnapshot]=useState(null);
  const [loadError,setLoadError]=useState("");
  const [alerts,setAlerts]=useState(false);
  const [refreshId,refreshNow]=useState(0);
  const seenKey="cg-seen:"+user?.email;
  const [seen,setSeen]=useState(()=>Number(localStorage.getItem(seenKey))||0);
  useWorkspaceEffect(()=>{
    let closed=false, loading=false;
    const refresh=async()=>{
      if(closed || loading || document.hidden || repositoryPending.current)return;
      loading=true;
      const start=requestNumber.current;
      try{
        const [files,teams,current]=await Promise.all([
          workspaceApi("/projects",{action:"list"}),
          workspaceApi("/collaboration",{action:"list"}),
          activePage==="Overview"?workspaceApi("/workspace",{action:"load",workspace:workspaceData}):null
        ]);
        if(closed)return;
        if(current && start===requestNumber.current)setRecords(current);
        const people=new Set(), events=[];
        for(const group of teams.workspaces){
          for(const person of group.members)if(person.email!==user?.email)people.add(person.email);
          for(const event of group.activity || [])events.push({date:event.date,text:group.name+" · "+event.text});
        }
        for(const project of files.items)events.push({date:new Date(project.updated).toISOString(),text:"Project saved · "+project.name});
        setSnapshot({owned:files.items.length,shared:files.sharedItems.length,people:people.size,events,time:new Date().toLocaleTimeString()});
        setLoadError("");
      }catch(error){if(!closed)setLoadError(error.message)}
      finally{loading=false}
    };
    refresh();
    const interval=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{closed=true;clearInterval(interval);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)};
  },[activePage,refreshId,user?.email,workspaceData?.name]);
  const updates=[...activity,...(snapshot?.events||[])].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,20);
  const unread=updates.filter(e=>Date.parse(e.date)>seen).length;
  const stats = useMemo(
    () => [
      {
        label: "My projects",value:snapshot?.owned??"…",note:"Saved in My files",icon:<FolderOpen size={17}/>
      },
      {
        label:"Shared with me",value:snapshot?.shared??"…",note:"Assigned team projects",icon:<Users size={17}/>
      },
      {
        label: "Repositories",
        value: repositories.length,
        note: "Workspace repository records",
        icon: "▤",
      },
      {
        label: "Open Local PR Records",
        value: pullRequests.filter(
          (p) => p.status === "Open" || p.status === "Review",
        ).length,
        note: "GitHub PRs are managed on GitHub",
        icon: "⑂",
      },
      {
        label: "Team Members",
        value: snapshot?.people??"…",
        note: "Unique teammates across teams",
        icon: "♙",
      },
      {
        label: "AI Reviews",
        value: reviews,
        note: "Completed Gemini reviews",
        icon: "✦",
      },
    ],
    [repositories, pullRequests, snapshot, reviews],
  );

  const addRepository = async (e) => {
    e.preventDefault();
    if (await syncRepository("repo", repoForm))
      setRepoForm({ name: "", branch: "main", language: "JavaScript" });
  };
  const addComment = async (e) => {
    e.preventDefault();
    if (await sync("comment", { text: commentText })) setCommentText("");
  };
  const updatePR = (id, status) => sync("status", { id, status });

  const generateDocs = async () => {
    if (!docInput.trim())
      return setGeneratedDoc("Paste code or a description first.");
    setGeneratedDoc("Generating…");
    try {
      setGeneratedDoc(
        (await workspaceApi("/docs", { code: docInput })).markdown,
      );
    } catch (e) {
      setGeneratedDoc(e.message);
    }
  };
  const selectPage = (name) => {
    if (name === "AI Code Review") {
      setActivePage("My files");
      return;
    }
    setAlerts(false);
    setActivePage(name);
    setAccountOpen(false);
  };

  const renderOverview = () => (
    <>
      <section className="dash-welcome">
        <div>
          <span className="eyebrow">WORKSPACE OVERVIEW</span>
          <h2>Welcome back, {user?.name?.split(" ")[0] || "Developer"}!</h2>
          <p>
            Your development workspace is ready. Manage projects, collaborate
            with your team and review code from one place.
          </p>
          <button
            className="btn-primary"
            onClick={() => setActivePage("My files")}
          >
            Open Code Lab <span>→</span>
          </button>
        </div>
        <div className="welcome-mark">✦</div>
      </section>
      <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",margin:"14px 0"}}>
        <small role="status">{loadError?"Refresh failed: "+loadError:snapshot?"Updated "+snapshot.time+" · Refreshes every 30s":"Loading totals…"}</small>
        <button className="small-button" onClick={()=>refreshNow(n=>n+1)}>Refresh now</button>
      </div>
      <section className="stats-grid">
        {!records ? (
          <p>{message ? "Stats unavailable" : "Loading workspace…"}</p>
        ) : (
          stats.map((stat) => (
            <article className="stat-card" key={stat.label}>
              <div className="stat-top">
                <span>{stat.label}</span>
                <b>{stat.icon}</b>
              </div>
              <strong>{stat.value}</strong>
              <small>{stat.note}</small>
            </article>
          ))
        )}
      </section>
      <section className="dash-section">
        <div className="section-title-row">
          <div>
            <h2>Quick actions</h2>
            <p>Continue working on your development tasks.</p>
          </div>
        </div>
        <div className="quick-grid">
          <button
            className="quick-card"
            onClick={() => setActivePage("Repositories")}
          >
            <span>▤</span>
            <b>Manage repositories</b>
            <small>View or add project repositories</small>
          </button>
          <button
            className="quick-card"
            onClick={() => setActivePage("My files")}
          >
            <span>✦</span>
            <b>Review code</b>
            <small>Open the AI Code Lab</small>
          </button>
          <button
            className="quick-card"
            onClick={() => setActivePage("Team Members")}
          >
            <span>♙</span>
            <b>Manage team workspaces</b>
            <small>Add members to your workspace</small>
          </button>
        </div>
      </section>
      <section className="dash-section">
        <div className="section-title-row">
          <div>
            <h2>Recent activity</h2>
            <p>Latest updates from your workspace.</p>
          </div>
          <button
            className="text-button"
            onClick={() => setAlerts(true)}
          >
            Notifications →
          </button>
        </div>
        <div className="activity-list">
          {updates.length === 0 && (
            <p className="helper-note">No activity yet.</p>
          )}
          {updates.slice(0,8).map((entry, i) => (
            <div className="activity-row" key={i}>
              <span className="activity-dot cyan">✓</span>
              <b>{entry.text}</b>
              <time>{new Date(entry.date).toLocaleString()}</time>
            </div>
          ))}
        </div>
      </section>
    </>
  );

  const renderRepositories = () => (
  <section className="dash-section">

    <div className="section-title-row">
      <div>
        <h2>Your repositories</h2>

        <p>
          Save snapshots, open GitHub and manage
          your local repository list.
        </p>
      </div>
    </div>

    <form
      className="inline-form repo-form"
      onSubmit={addRepository}
    >

      <input
        value={repoForm.name}
        onChange={e =>
          setRepoForm({
            ...repoForm,
            name: e.target.value
          })
        }
        placeholder="Repository name"
        required
      />

      <input
        value={repoForm.branch}
        onChange={e =>
          setRepoForm({
            ...repoForm,
            branch: e.target.value
          })
        }
        placeholder="Default branch"
      />

      <select
        value={repoForm.language}
        onChange={e =>
          setRepoForm({
            ...repoForm,
            language: e.target.value
          })
        }
      >
        <option>JavaScript</option>
        <option>TypeScript</option>
        <option>Python</option>
        <option>Java</option>
        <option>PHP</option>
        <option>C++</option>
      </select>

      <button
        className="btn-primary"
        type="submit"
      >
        + Add repository
      </button>

    </form>

    <div className="data-table-wrap">

      <table className="data-table">

        <thead>
          <tr>
            <th>Repository</th>
            <th>Branch</th>
            <th>Language</th>
            <th>Updated</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>

          {repositories.map(repo => (
            <tr key={repo.name}>

              <td>
                <b>▤ {repo.name}</b>
              </td>

              <td>{repo.branch}</td>

              <td>{repo.language}</td>

              <td>
                {new Date(
                  repo.updated
                ).toLocaleDateString()}
              </td>

              <td>
                <span className="status-pill">
                  {repo.status}
                </span>

                {repo.snapshot && (
                  <button
                    className="small-button"
                    onClick={() =>
                      getSnapshot(repo.name)
                    }
                  >
                    Download files
                  </button>
                )}
              </td>

              <td>
                <RepositoryActions
                  repo={repo}
                  sync={syncRepository}
                />
              </td>

            </tr>
          ))}

        </tbody>

      </table>

    </div>

    <p className="helper-note">
      Download your snapshot before uploading on
      GitHub. Remove deletes only the Code Genie
      record and snapshot. GitHub deletion is
      confirmed on GitHub itself.
    </p>

  </section>
);
  const renderPullRequests = () => {

  const linkedRepositories = repositories.flatMap(
    (repo) => {
      const name = repo.github?.repo;

      if (
        typeof name !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9._-]+$/.test(name) ||
        /^\.+$/.test(name.split("/")[1])
      ) {
        return [];
      }

      const url =
        "https://github.com/" +
        name.split("/")
          .map(encodeURIComponent)
          .join("/");

      return [
        {
          name: repo.name,
          githubName: name,
          url
        }
      ];
    }
  );

  return (
    <section className="dash-section">

      {/* HEADER */}
      <div className="section-title-row">
        <div>
          <h2>Pull Requests</h2>

          <p>
            Create, review and merge changes on GitHub.
          </p>
        </div>

        <span className="count-chip">
          {linkedRepositories.length} linked repositories
        </span>
      </div>

      {/* LOADING STATE */}
      {!records ? (
        <p>Loading repositories...</p>

      ) : linkedRepositories.length === 0 ? (

        /* EMPTY STATE */
        <div className="pr-list pr-empty">

          <b>No linked GitHub repositories</b>

          <p>
            Save a GitHub repository link in
            Repositories first.
          </p>

          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              setActivePage("Repositories")
            }
          >
            Open Repositories
          </button>

        </div>

      ) : (

        /* GITHUB REPOSITORIES */
        <div className="pr-list">

          {linkedRepositories.map((repo) => (

            <article
              className="pr-card"
              key={repo.name}
            >

              <div className="pr-icon">⑂</div>

              <div className="pr-content">

                <b>{repo.name}</b>

                <small>
                  {repo.githubName}
                </small>

              </div>

              <div className="pr-actions github-pr-actions">

                {/* CREATE PULL REQUEST */}
                <a
                  className="small-button"
                  href={repo.url + "/compare"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  + Create Pull Request ↗
                </a>

                {/* VIEW PULL REQUESTS */}
                <a
                  className="small-button subtle"
                  href={repo.url + "/pulls"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View Pull Requests ↗
                </a>

              </div>

            </article>

          ))}

        </div>

      )}

      <p className="helper-note">
        Create a feature branch and push changes
        before opening a pull request. GitHub handles
        reviews, checks, permissions and merging.
        Live GitHub PR counts are not synchronized here.
      </p>

      {/* EXISTING LOCAL PULL REQUEST RECORDS */}
      {pullRequests.length > 0 && (

        <div className="dash-section">

          <div className="section-title-row">

            <div>
              <h2>Local PR records</h2>

              <p>
                Code Genie tracking only. These actions
                do not merge GitHub code.
              </p>
            </div>

            <span className="count-chip">
              {pullRequests.length} local
            </span>

          </div>

          <div className="pr-list">

            {pullRequests.map((pr) => (

              <article
                className="pr-card"
                key={pr.id}
              >

                <div className="pr-icon">⑂</div>

                <div className="pr-content">

                  <b>
                    #{pr.id} {pr.title}
                  </b>

                  <small>
                    {pr.branch} · opened by {pr.author}
                    {" · "}
                    {pr.date}
                  </small>

                </div>

                <span
                  className={`status-pill ${pr.status.toLowerCase()}`}
                >
                  {pr.status} (local)
                </span>

                {pr.status === "Open" && (

                  <div className="pr-actions">

                    <button
                      type="button"
                      className="small-button"
                      onClick={() => {
                        if (
                          window.confirm(
                            "Mark this local record merged? This will not merge code on GitHub."
                          )
                        ) {
                          updatePR(pr.id, "Merged");
                        }
                      }}
                    >
                      Mark merged locally
                    </button>

                    <button
                      type="button"
                      className="small-button subtle"
                      onClick={() =>
                        updatePR(pr.id, "Closed")
                      }
                    >
                      Mark closed locally
                    </button>

                  </div>

                )}

              </article>

            ))}

          </div>

        </div>

      )}

    </section>
  );
};

  const renderCommits = () => (
    <section className="dash-section">
      <h2>Local commits</h2>
      <p>
        In Code Lab, open Source Control for GitHub commit history and workspace
        snapshots.
      </p>
      <button
        className="small-button"
        onClick={() => setActivePage("My files")}
      >
        Open Code Lab
      </button>
    </section>
  );

  const renderComments = () => (
    <section className="dash-section">
      <div className="section-title-row">
        <div>
          <h2>Code comments</h2>
          <p>Share feedback and keep discussions close to the code.</p>
        </div>
      </div>
      <form className="comment-composer" onSubmit={addComment}>
        <textarea
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          placeholder="Write a comment or review note..."
          rows="3"
        />
        <div>
          <span className="helper-note">
            Comments are saved in your workspace.
          </span>
          <button className="btn-primary" type="submit">
            Post comment
          </button>
        </div>
      </form>
      <div className="comment-list">
        {comments.map((c, i) => (
          <article className="comment-card" key={i}>
            <div className="comment-avatar">{c.author[0]}</div>
            <div>
              <div className="comment-meta">
                <b>{c.author}</b>
                <span>{c.time}</span>
              </div>
              <small>{c.file}</small>
              <p>{c.text}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );

  const renderDocumentation = () => (
    <section className="dash-section documentation-layout">
      <div className="doc-input-panel">
        <h2>AI documentation generator</h2>
        <p>
          Describe your project or paste a code summary to create a
          documentation draft.
        </p>
        <label htmlFor="doc-source">Project description</label>
        <textarea
          id="doc-source"
          rows="8"
          value={docInput}
          onChange={(e) => setDocInput(e.target.value)}
        />
        <button className="btn-primary" onClick={generateDocs}>
          Generate documentation
        </button>
        <p className="helper-note">
          This sends the text to Gemini. Remove secrets before generating.
        </p>
      </div>
      <div className="doc-output-panel">
        <div className="output-heading">
          <b>Documentation preview</b>
          <span>Markdown</span>
        </div>
        {generatedDoc ? (
          <pre>{generatedDoc}</pre>
        ) : (
          <div className="empty-state">
            <span>⌘</span>
            <b>Your documentation will appear here</b>
            <small>Enter a project description and select Generate.</small>
          </div>
        )}
      </div>
    </section>
  );

  const renderRolePanel = () => (
    <section className="dash-section role-panel">
      <div className="role-panel-banner">
        <span className="role-panel-icon">◈</span>
        <div>
          <span className="eyebrow">ROLE-BASED WORKSPACE</span>
          <h2>{role} Panel</h2>
          <p>
            {isAdmin
              ? "You have workspace-wide access to manage members, roles and project activity."
              : role.toLowerCase() === "leader"
                ? "Coordinate your team, track reviews and keep project work moving."
                : "Your developer workspace for code reviews, project updates and team discussions."}
          </p>
        </div>
      </div>
      <div className="role-panel-grid">
        {isAdmin ? (
          <>
            <article className="role-action-card">
              <b>Workspace administration</b>
              <p>Review member access and maintain workspace roles.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Team Members")}
              >
                Manage members →
              </button>
            </article>
            <article className="role-action-card">
              <b>Project management</b>
              <p>View repositories, pull requests and development activity.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Repositories")}
              >
                Open repositories →
              </button>
            </article>
            <article className="role-action-card">
              <b>AI review workspace</b>
              <p>Access code review and documentation tools.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("My files")}
              >
                Open Code Lab →
              </button>
            </article>
          </>
        ) : role.toLowerCase() === "leader" ? (
          <>
            <article className="role-action-card">
              <b>Team coordination</b>
              <p>Manage your workspace roster.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Team Members")}
              >
                View team →
              </button>
            </article>
            <article className="role-action-card">
              <b>Review queue</b>
              <p>Track pull requests that need attention.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Pull Requests")}
              >
                Review pull requests →
              </button>
            </article>
            <article className="role-action-card">
              <b>Team discussions</b>
              <p>Follow code comments and share feedback.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Code Comments")}
              >
                Open comments →
              </button>
            </article>
          </>
        ) : (
          <>
            <article className="role-action-card">
              <b>Open Code Lab</b>
              <p>Write code and explore code review feedback.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("My files")}
              >
                Open Code Lab →
              </button>
            </article>
            <article className="role-action-card">
              <b>Project repositories</b>
              <p>Browse the repositories available in your workspace.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Repositories")}
              >
                Browse projects →
              </button>
            </article>
            <article className="role-action-card">
              <b>Code discussions</b>
              <p>Read and contribute to team review comments.</p>
              <button
                className="small-button"
                onClick={() => setActivePage("Code Comments")}
              >
                View comments →
              </button>
            </article>
          </>
        )}
      </div>
      <p className="helper-note">Manage invitations, roles and shared projects from Team Members.</p>
    </section>
  );

  const renderSettings = () => (
    <section className="dash-section settings-grid">
      <article className="settings-card">
        <h2>Profile information</h2>
        <p>Update the details displayed in your workspace.</p>
        <label>Full name</label>
        <input
          value={settingsName}
          onChange={(e) => setSettingsName(e.target.value)}
        />
        <label>Email address</label>
        <input type="email" value={settingsEmail} readOnly />
        <button
          className="btn-primary"
          onClick={async () => {
            try {
              const { name } = await workspaceApi("/auth/profile", {
                name: settingsName,
              });
              onProfile(name);
              setMessage("Profile saved.");
            } catch (e) {
              setMessage(e.message);
            }
          }}
        >
          Save profile
        </button>
      </article>
      <article className="settings-card">
        <h2>Appearance</h2>
        <p>Choose the theme used across Code Genie.</p>
        <ThemeSwitcher theme={theme} setTheme={setTheme} />
        <div className="settings-workspace">
          <b>{workspaceData?.name || "My Workspace"}</b>
          <span>
            {workspaceData?.type || "Personal"} · {role}
          </span>
        </div>
        <p className="helper-note">
          Your selected theme applies across the dashboard and Code Lab.
        </p>
      </article>
      <article className="settings-card">
        <h2>Workspace access</h2>
        <p>Your personal projects are private to your account.</p>
        <div className="permission-line">
          <span>Current role</span>
          <b>{role}</b>
        </div>
        <div className="permission-line">
          <span>Access to AI Code Review</span>
          <b className="good-text">Enabled</b>
        </div>
        <div className="permission-line">
          <span>Manage member roles</span>
          <b>{isAdmin ? "Owner only" : "Ask an owner to update roles"}</b>
        </div>
      </article>
    </section>
  );

  const pageContent = {
    Overview: renderOverview,
    Repositories: renderRepositories,
    "Pull Requests": renderPullRequests,
    Commits: renderCommits,
    "Team Members": () => <TeamHub user={user} workspaceData={workspaceData} onOpenCodeLab={onOpenCodeLab} onSwitch={onSwitch} />,
    "Code Comments": renderComments,
    Documentation: renderDocumentation,
    Settings: renderSettings,
    [rolePanelLabel]: renderRolePanel,
  };

  return (
    <div className="dashboard">
      <aside className="dashboard-sidebar">
        <div className="dashboard-logo">
          <img src={cglogo} alt="Code Genie Logo" />
          <strong>Code Genie</strong>
        </div>
        <div className="workspace-info">
          <div className="workspace-avatar">CG</div>
          <div className="workspace-label">
            <b>{workspaceData?.name || "My Workspace"}</b>
            <small>{role} workspace</small>
          </div>
        </div>
        <nav className="dashboard-nav">
          {[
            ...navGroups,
            { label: "MY PANEL", items: [[rolePanelLabel, ShieldUser]] },
          ].map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-heading">{group.label}</p>
              {group.items.map(([name, Icon]) => (
                <button
                  key={name}
                  className={`nav-item ${activePage === name ? "active" : ""}`}
                  onClick={() => selectPage(name)}
                >
                  <span style={{ display: "inline-flex", justifyContent: "center" }}><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span>
                  {name}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <AccountAvatar key={user?.picture} user={user} />
            <div>
              <b>{user?.name || "Code Genie User"}</b>
              <small>{user?.email || "user@example.com"}</small>
            </div>
          </div>
          <button className="logout-button" onClick={onLogout}>
            <LogOut size={17} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />Log out
          </button>
        </div>
      </aside>
      <main className="dashboard-main">
        {message && (
          <p role="alert">
            {message}{" "}
            <button className="small-button" onClick={() => sync("load")}>
              Reload
            </button>
          </p>
        )}
        <header className="dashboard-header">
          <div>
            <div className="breadcrumb">
              Workspace <span>/</span> {activePage}
            </div>
            <h1>{activePage}</h1>
            <p>
              {pageDescriptions[activePage] || "Your Code Genie workspace."}
            </p>
          </div>
          <div className="header-actions">
            <button aria-label="Notifications" aria-expanded={alerts} className="small-button" onClick={()=>{setAlerts(v=>!v);setAccountOpen(false)}}>
              <Bell size={16} style={{verticalAlign:"middle"}}/> {unread||""}
            </button>
            <span className="role-badge">{role}</span>
            <button
              className="dashboard-user"
              onClick={() => {setAccountOpen(!accountOpen);setAlerts(false)}}
            >
              <AccountAvatar key={user?.picture} user={user} />
              <span>{user?.name || "My Account"}</span>
              <span>⌄</span>
            </button>
            {accountOpen && (
              <div className="account-dropdown">
                <button onClick={() => selectPage("Settings")}>
                  ⚙ Settings
                </button>
                <button onClick={onLogout}>↪ Log out</button>
              </div>
            )}
          </div>
        </header>
        {alerts && <section className="dash-section" aria-label="Recent notifications">
          <div className="section-title-row"><h2>Notifications</h2>
            <button className="small-button" onClick={()=>{
              const date=Math.max(seen,...updates.map(e=>Date.parse(e.date)||0));
              setSeen(date);localStorage.setItem(seenKey,String(date));
            }}>Mark all read</button>
            <button className="small-button" onClick={()=>setAlerts(false)}>Close</button>
          </div>
          {!updates.length && <p>{loadError||"No recent notifications."}</p>}
          <div style={{maxHeight:300,overflow:"auto"}}>{updates.map((e,i)=>
            <div key={i} style={{padding:"10px 0",borderBottom:"1px solid var(--border)",overflowWrap:"anywhere",fontSize:14}}>
              {Date.parse(e.date)>seen && <b style={{color:"var(--primary)"}}>New · </b>}{e.text}
              <small style={{display:"block",marginTop:4}}>{new Date(e.date).toLocaleString()}</small>
            </div>)}</div>
        </section>}
        {activePage === "My files" ? (
          <Projects user={user} launch={onOpenCodeLab} />
        ) : activePage === "Overview" ? (
          renderOverview()
        ) : (
          pageContent[activePage]?.()
        )}
        <footer className="dashboard-footer">
          Code Genie · {workspaceData?.type === "Team" ? "Team Workspace" : "Personal Workspace"}{" "}
          <span>Workspace activity is stored on your Code Genie server.</span>
        </footer>
      </main>
    </div>
  );
}

export default Dashboard;