import { useState } from "react";
import { api } from "../services/api";
import { binaryAsset } from "../utils/zip";
export default function GitPanel({ project, update, section, reset }) {
  const [token, setToken] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [list, setList] = useState([]),
    [chosen, setChosen] = useState([]),
    [message, setMessage] = useState(""),
    [defaultBranch,setDefaultBranch]=useState(""),
    [base, setBase] = useState("main");
  const { repo = "", branch = "main" } = project.github || {};
  function connect(repo, branch) {
    if (repo !== project.github?.repo) setDefaultBranch("");
    setList([]);
    setStatus("");
    setChosen([]);
    update((p) => ({ ...p, github: { repo, branch } }));
  }
  async function run(action, extra = {}) {
    if(!repo || !token.trim())return setStatus("Enter owner/repository and a token.");
    if(action==="branch" && !extra.name?.trim())return;
    if(action==="pr" && (!extra.title.trim() || !base.trim() || base.trim()===branch))
      return setStatus("Choose a different target branch and enter a PR title.");
    setBusy(true);
    setStatus("Contacting GitHub…");
    try {
      const data = await api("/github", {
        action,
        token,
        repo,
        branch,
        ...extra,
      });
      if(action==="check"){
        setDefaultBranch(data.defaultBranch);
        setBase(data.defaultBranch);
        setStatus(data.name+" · Default branch: "+data.defaultBranch+(data.archived?" · Archived":""));
        return;
      }
      if (data.files) {
        if (
          confirm(
            "Replace the current project with " +
              Object.keys(data.files).length +
              " source files? " +
              data.skipped +
              " entries skipped. Export your work first.",
          )
        )
          reset(data.files, { repo, branch });
      } else if (data.branch) connect(repo, data.branch);
      if (data.history || data.pulls) setList(data.history || data.pulls);
      if (action === "push") {
        setChosen([]);
        setMessage("");
        setList([]);
      }
      setStatus(
        data.url ||
          (data.sha ? "Commit " + data.sha.slice(0, 9) : "Request completed."),
      );
    } catch (e) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function push() {
    if (!message.trim() || !chosen.length)
      return setStatus("Select files and enter a commit message.");
    const sha = list[0]?.sha;
    if (!sha) return setStatus("Load commit history first.");
    if (
      confirm(
        "Add or overwrite " +
          chosen.join(", ") +
          " in " +
          repo +
          " / " +
          branch +
          " at " +
          sha.slice(0, 9) +
          "? No deletions.",
      )
    )
      await run("push", {
        sha,
        message,
        files: Object.fromEntries(chosen.map((f) => [f, project.files[f]])),
      });
  }
  return (
    <fieldset
      disabled={busy}
      style={{
        display: "grid",
        gap: 8,
        minWidth: 0,
        border: 0,
        overflowWrap: "anywhere",
      }}
    >
      <b>GitHub · {section}</b>
      <input
        placeholder="owner/repository"
        value={repo}
        onChange={(e) => connect(e.target.value.trim(), branch)}
      />
      <input
        placeholder="Branch"
        value={branch}
        onChange={(e) => connect(repo, e.target.value.trim())}
      />
      <input
        type="password"
        autoComplete="off"
        placeholder="Fine-grained token"
        value={token}
        onChange={(e) => {setToken(e.target.value);setStatus("");setList([]);setDefaultBranch("");}}
      />
      <button className="lab-action" onClick={()=>run("check")}>Check repository</button>
      {defaultBranch && defaultBranch!==branch && section==="Source Control" &&
        <button className="lab-action" onClick={()=>connect(repo,defaultBranch)}>Switch to {defaultBranch}</button>}
      <span role="status">{status}</span>
      <small>
        Token sent through your server for this session only. Use a trusted
        server.
      </small>
      {section === "Source Control" ? (
        <>
          <button className="lab-action" onClick={() => run("import")}>
            Import branch files
          </button>
          <button
            className="lab-action"
            onClick={() => run("branch", { name: prompt("New branch name") })}
          >
            Create branch
          </button>
          <button className="lab-action" onClick={() => run("history")}>
            Load commit history
          </button>
          {Object.keys(project.files)
            .filter((f) => !binaryAsset(f))
            .map((f) => (
              <label key={f}>
                <input
                  type="checkbox"
                  checked={chosen.includes(f)}
                  onChange={(e) =>
                    setChosen(
                      e.target.checked
                        ? [...chosen, f]
                        : chosen.filter((x) => x !== f),
                    )
                  }
                />{" "}
                {f}
              </label>
            ))}
          <input
            placeholder="GitHub commit message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button className="lab-action" onClick={push}>
            Commit & push selected
          </button>
        </>
      ) : (
        <>
          <input
            placeholder="Target branch"
            value={base}
            onChange={(e) => setBase(e.target.value)}
          />
          <input
            placeholder="Pull request title"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button
            className="lab-action"
            onClick={() => run("pr", { title: message, base })}
          >
            Create GitHub PR
          </button>
          <button className="lab-action" onClick={() => run("pulls")}>
            List open PRs
          </button>
        </>
      )}
      {list.map((i) =>
        i.sha ? (
          <small key={i.sha}>
            {i.sha.slice(0, 7)} {i.message}
          </small>
        ) : (
          <div key={i.number}>
            <a href={i.url} target="_blank" rel="noreferrer">
              #{i.number} {i.title}
            </a>{" "}
            <button
              className="lab-action"
              onClick={() => {
                const text = prompt("Add a public repository comment");
                if (text) run("comment", { number: i.number, text });
              }}
            >
              Comment
            </button>
          </div>
        ),
      )}
    </fieldset>
  );
}