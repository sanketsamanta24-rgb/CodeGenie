import {ProjectChoice,createTeam} from "./TeamHub";
import { useState } from "react";
import "./WorkspaceSetup.css";
import { Building2, Users, Laptop } from "lucide-react";
import ThemeSwitcher from "../components/ThemeSwitcher";
import { api } from "../services/api";

function WorkspaceSetup({ onComplete, theme, setTheme }) {
  const inviteFromUrl = (() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("invite") || params.get("workspace_invite") || "";
  })();
  const [panel, setPanel] = useState(inviteFromUrl ? "join" : "");
  const [choice,setChoice]=useState({name:"",id:""});
  const [workspaceName, setWorkspaceName] = useState("");
  const [inviteToken, setInviteToken] = useState(inviteFromUrl);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function createWorkspace(event) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const data = await createTeam(workspaceName,choice);
      window.history.replaceState({}, "", window.location.pathname);
      onComplete({ id: data.id, name: data.name, type: "Team", role: "Owner" });
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  function choosePersonalWorkspace() {
    if (inviteFromUrl) window.history.replaceState({}, "", window.location.pathname);
    onComplete({ name: "Personal Workspace", type: "Personal", role: "Owner" });
  }
  async function joinWorkspace(event) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      let token = inviteToken.trim();
      try { const parsed = new URL(token, window.location.origin); token = parsed.searchParams.get("invite") || parsed.searchParams.get("workspace_invite") || token; } catch {}
      const result = await api("/collaboration", { action: "join", token });
      if (result.status === "pending") {
        setMessage(`Your request to join ${result.workspaceName} was sent. The workspace owner or an admin must approve it.`);
      } else {
        window.history.replaceState({}, "", window.location.pathname);
        onComplete({ id: result.workspace.id, name: result.workspace.name, type: "Team", role: result.workspace.role });
      }
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="workspace-page">
      <div className="workspace-theme-control"><ThemeSwitcher theme={theme} setTheme={setTheme} /></div>
      <div className="workspace-container">
        <div className="workspace-heading">
          <h1>Welcome to Code Genie!</h1>
          <p>Let's set up your workspace to get started.</p>
        </div>
        <div className="workspace-options">
          <button type="button" className={`workspace-card ${panel === "create" ? "selected" : ""}`} onClick={() => { setPanel(panel === "create" ? "" : "create"); setMessage(""); }}>
            <div className="workspace-icon"><Building2 size={28} strokeWidth={1.75} /></div>
            <h3>Create a Workspace</h3>
            <p>Create a team space and invite people to collaborate on selected projects.</p>
          </button>
          <button type="button" className={`workspace-card ${panel === "join" ? "selected" : ""}`} onClick={() => { setPanel(panel === "join" ? "" : "join"); setMessage(""); }}>
            <div className="workspace-icon"><Users size={28} strokeWidth={1.75} /></div>
            <h3>Join a Workspace</h3>
            <p>Use an invitation link or code shared by a workspace member.</p>
          </button>
          <button type="button" className="workspace-card" onClick={choosePersonalWorkspace}>
            <div className="workspace-icon"><Laptop size={28} strokeWidth={1.75} /></div>
            <h3>Personal Workspace</h3>
            <p>Work independently on your coding projects.</p>
          </button>
        </div>
        {panel === "create" && (
          <form className="workspace-form" onSubmit={createWorkspace}>
            <h2>Create your team workspace</h2>
            <p>Create one project or choose an existing project for this team.</p>
            <label htmlFor="workspace-name">Workspace name</label>
            <input id="workspace-name" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} placeholder="e.g. Project Alpha" maxLength={80} required />
            <ProjectChoice value={choice} setValue={setChoice}/>
            <button className="workspace-continue" disabled={busy}>{busy ? "Creating…" : "Create Workspace"}</button>
          </form>
        )}
        {panel === "join" && (
          <form className="workspace-form" onSubmit={joinWorkspace}>
            <h2>Join an existing workspace</h2>
            <p>Paste the invitation link or invitation code. Sign in with your own Code Genie account before joining.</p>
            <label htmlFor="workspace-invite">Invitation link or code</label>
            <input id="workspace-invite" value={inviteToken} onChange={(e) => setInviteToken(e.target.value)} placeholder="Paste invitation link or code" required />
            <button className="workspace-continue" disabled={busy}>{busy ? "Joining…" : "Continue"}</button>
          </form>
        )}
        {message && <p className="workspace-form" role="status">{message}</p>}
      </div>
    </div>
  );
}
export default WorkspaceSetup;