import { useState, useEffect, useRef } from "react";
import { api } from "../services/api";
import {
  initialProject,
  readProject,
  validPath,
  download,
} from "../utils/project";
import { binaryAsset, encodeAsset, makeZip, readZip } from "../utils/zip";
import "./Projects.css";
export const requestProject = (action, fields = {}) =>
  api("/projects", { action, ...fields });
export default function Projects({ user, launch }) {
  const [items, setItems] = useState([]),
    [sharedItems, setSharedItems] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const picker = useRef(),
    folder = useRef();
  const legacy = "codeGenieProject:" + user.email;
  const reload = () => requestProject("list").then((r) => { setItems(r.items || []); setSharedItems(r.sharedItems || []); });
  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, []);
  async function task(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function create(project, suggestion) {
    const name = prompt("Project name", suggestion);
    if (!name) return;
    const item = await requestProject("create", { name, project });
    launch({ ...item, project });
  }
  async function importFiles(e) {
    const selected = Array.from(e.target.files);
    e.target.value = "";
    if (!selected.length) return;
    let files = {},
      folders = [],
      skipped = 0;
    if (selected.length === 1 && /\.zip$/i.test(selected[0].name))
      ({ files, folders } = await readZip(selected[0]));
    else {
      let total = 0;
      for (const file of selected) {
        const p =
          file.webkitRelativePath?.split("/").slice(1).join("/") || file.name;
        if (
          !validPath(p) ||
          /(^|\/)(node_modules|dist|\.git|\.env[^/]*|\.npmrc|\.netrc|\.ssh|.*\.(pem|key|pfx|p12))($|\/)/i.test(
            p,
          ) ||
          file.size > 1500000
        ) {
          skipped++;
          continue;
        }
        if ((total += file.size) > 5000000)
          throw Error("Project exceeds 5 MB.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (binaryAsset(p)) files[p] = encodeAsset(bytes, p);
        else {
          try {
            const text = new TextDecoder("utf-8", { fatal: true }).decode(
              bytes,
            );
            if (text.includes("\0")) throw Error();
            files[p] = text;
          } catch {
            skipped++;
          }
        }
      }
    }
    const paths = Object.keys(files);
    if (!paths.length) throw Error("No readable files found.");
    if (
      !confirm(
        "Save " +
          paths.length +
          " files to your personal server workspace? " +
          skipped +
          " skipped. Check for secrets before importing.",
      )
    )
      return;
    const active = files["index.html"] !== undefined ? "index.html" : paths[0];
    await create(
      {
        ...structuredClone(initialProject),
        files,
        folders,
        active,
        tabs: [active],
      },
      selected[0].webkitRelativePath?.split("/")[0] || selected[0].name,
    );
  }
  return (
    <section className="dash-section personal-files">
      <div className="project-actions">
        <button
          className="btn-primary"
          disabled={busy}
          onClick={() =>
            task(() => create(structuredClone(initialProject), "My project"))
          }
        >
          New project
        </button>
        <button
          className="small-button"
          disabled={busy}
          onClick={() => picker.current.click()}
        >
          Import files / ZIP
        </button>
        <button
          className="small-button"
          disabled={busy}
          onClick={() => folder.current.click()}
        >
          Import folder
        </button>
        <input
          hidden
          type="file"
          multiple
          ref={picker}
          onChange={(e) => task(() => importFiles(e))}
        />
        <input
          hidden
          type="file"
          multiple
          webkitdirectory=""
          ref={folder}
          onChange={(e) => task(() => importFiles(e))}
        />
        {localStorage.getItem(legacy) && (
          <button
            className="small-button"
            onClick={() =>
              task(() => create(readProject(legacy), "Recovered project"))
            }
          >
            Import previous browser project
          </button>
        )}
      </div>
      <p>
        Open a project in Code Lab to edit files or connect GitHub through
        Source Control.
      </p>
      {error && <p role="alert">{error}</p>}
      {busy && <p>Working…</p>}
      {!items.length && !busy && !error && (
        <p>
          No saved projects yet. Create a project or import files from your
          laptop.
        </p>
      )}
      {items.map(({ id, name, paths, updated, revision }) => {
        const open = () => requestProject("open", { id });
        return (
          <article key={id}>
            <div className="project-actions">
              <strong>{name}</strong>
              <small>
                {new Date(updated).toLocaleString()} · {paths.length} files
              </small>
              <button
                className="small-button"
                disabled={busy}
                onClick={() => task(async () => launch(await open()))}
              >
                Open in Code Lab
              </button>
              <button
                className="small-button"
                disabled={busy}
                onClick={() =>
                  task(async () => {
                    const { project } = await open();
                    download(
                      name + ".zip",
                      makeZip(project.files, project.folders),
                      "application/zip",
                    );
                  })
                }
              >
                ZIP
              </button>
              <button
                className="small-button"
                disabled={busy}
                onClick={() =>
                  task(async () => {
                    const next = prompt("Rename project", name);
                    if (next) {
                      await requestProject("rename", {
                        id,
                        revision,
                        name: next,
                      });
                      await reload();
                    }
                  })
                }
              >
                Rename
              </button>
              <button
                className="small-button"
                disabled={busy}
                onClick={() =>
                  task(async () => {
                    if (confirm("Delete " + name + " permanently?")) {
                      await requestProject("delete", { id, revision });
                      await reload();
                    }
                  })
                }
              >
                Delete
              </button>
            </div>
            <div className="project-paths">
              {paths.map((path) => (
                <button
                  key={path}
                  disabled={busy}
                  onClick={() =>
                    task(async () => {
                      const item = await open();
                      if (!Object.hasOwn(item.project.files, path))
                        throw Error("File changed. Reload workspace.");
                      item.project.active = path;
                      item.project.tabs = [
                        ...new Set([...item.project.tabs, path]),
                      ];
                      launch(item);
                    })
                  }
                >
                  {path}
                </button>
              ))}
            </div>
          </article>
        );
      })}
      {sharedItems.length > 0 && (
        <div className="shared-projects-section">
          <h3>Shared with me</h3>
          <p>Projects shared by your team. Changes save to your own branch. Submit them from Team Members.</p>
          {sharedItems.map(({ id, name, paths, updated, workspaceId, workspaceName, permission, revision }) => (
            <article key={`${workspaceName}-${id}`}>
              <div className="project-actions">
                <strong>{name}</strong>
                <small>{workspaceName} · {permission === "view" ? "View only" : "Can edit"} · {paths.length} files</small>
                <button className="small-button" disabled={busy} onClick={() => task(async () => launch(await requestProject("open", { id, workspaceId })))}>Open in Code Lab</button>
              </div>
              <div className="project-paths">{paths.map((path) => <button key={path} disabled={busy} onClick={() => task(async () => { const item = await requestProject("open", { id, workspaceId }); if (!Object.hasOwn(item.project.files, path)) throw Error("File changed. Reload workspace."); item.project.active = path; item.project.tabs = [...new Set([...item.project.tabs, path])]; launch(item); })}>{path}</button>)}</div>
              <small>Last updated {new Date(updated).toLocaleString()} · revision {revision}</small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}