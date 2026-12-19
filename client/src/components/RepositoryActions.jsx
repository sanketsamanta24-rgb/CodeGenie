import { useRef, useState } from "react";

function githubURL(value) {
  if (
    typeof value !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9._-]+$/.test(value) ||
    /^\.+$/.test(value.split("/")[1])
  ) {
    return "";
  }

  return (
    "https://github.com/" +
    value
      .split("/")
      .map(encodeURIComponent)
      .join("/")
  );
}

export default function RepositoryActions({
  repo,
  sync
}) {
  const [mode, setMode] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);

  const pending = useRef(false);

  const remoteURL = githubURL(repo.github?.repo);

  const linked = Boolean(remoteURL);

  function close() {
    setMode("");
    setFullName("");
  }

  async function perform(action, fields) {
    if (pending.current) return;

    pending.current = true;

    setBusy(true);

    try {
      const ok = await sync(action, {
        name: repo.name,
        ...fields
      });

      if (ok) {
        close();
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function submitLink(event) {
    event.preventDefault();

    if (!fullName.trim()) return;

    void perform("link-repository", {
      githubRepo: fullName.trim()
    });
  }

  function openLinkForm() {
    setFullName(repo.github?.repo || "");
    setMode("link");
  }

  return (
    <div className="repo-actions">

      {linked && (
        <a
          className="repo-remote-link"
          href={remoteURL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {repo.github.repo} ↗
        </a>
      )}

      <div className="repo-action-buttons">

        {/* OPEN GITHUB */}
        <a
          className="small-button repo-github-link"
          href={remoteURL || "https://github.com/new"}
          target="_blank"
          rel="noopener noreferrer"
          title={
            linked
              ? "Open repository on GitHub"
              : "Create a new GitHub repository"
          }
        >
          GitHub Link ↗
        </a>

        {/* SET GITHUB LINK */}
        <button
          type="button"
          className="small-button subtle"
          disabled={busy}
          onClick={openLinkForm}
        >
          {linked
            ? "Change GitHub link"
            : "Set GitHub link"}
        </button>

        {/* REMOVE FROM CODE GENIE */}
        <button
          type="button"
          className="small-button"
          disabled={busy}
          onClick={() => setMode("remove")}
        >
          Remove from Code Genie
        </button>

        {/* OPEN GITHUB DELETE SETTINGS */}
        {linked ? (
          <a
            className="small-button repo-danger"
            href={
              remoteURL + "/settings#danger-zone"
            }
            target="_blank"
            rel="noopener noreferrer"
            title="Delete the repository on GitHub"
          >
            Delete from GitHub ↗
          </a>
        ) : (
          <button
            type="button"
            className="small-button repo-danger"
            disabled
            title="Set the GitHub repository link first"
          >
            Delete from GitHub ↗
          </button>
        )}

      </div>

      {/* GITHUB LINK FORM */}
      {mode === "link" && (
        <form
          className="repo-action-form"
          onSubmit={submitLink}
        >
          <label>
            GitHub repository URL

            <input
              value={fullName}
              required
              maxLength={200}
              placeholder="https://github.com/username/project"
              onChange={e =>
                setFullName(e.target.value)
              }
              disabled={busy}
            />
          </label>

          <small>
            This saves the repository address.
            Sign in and manage access on GitHub.
          </small>

          <div className="repo-action-buttons">

            <button
              type="button"
              className="small-button subtle"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="small-button"
              disabled={busy || !fullName.trim()}
            >
              {busy ? "Saving..." : "Save link"}
            </button>

          </div>
        </form>
      )}

      {/* DELETE CONFIRMATION */}
      {mode === "remove" && (
        <div
          className="repo-action-form repo-confirmation"
          role="group"
          aria-label="Confirm removal"
        >
          <strong>
            Remove {repo.name} from Code Genie?
          </strong>

          <small className="repo-delete-note">
            This removes the local repository entry
            and saved snapshot. Your GitHub repository,
            laptop files and My files projects will
            not be deleted.
          </small>

          <div className="repo-action-buttons">

            <button
              type="button"
              className="small-button subtle"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>

            <button
              type="button"
              className="small-button repo-danger"
              disabled={busy}
              onClick={() =>
                perform("remove-repository", {
                  confirmation: repo.name
                })
              }
            >
              {busy ? "Removing..." : "Yes, remove"}
            </button>

          </div>
        </div>
      )}

    </div>
  );
}