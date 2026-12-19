import { useState } from "react";
import { api } from "../services/api";
import { fileType } from "../utils/project";
export default function TeamReader({ opened, onBackToDashboard }) {
  const files = opened.project.files;
  const [path, setPath] = useState(
    opened.project.active || Object.keys(files)[0],
  );
  const [html, setHtml] = useState(""),
    [error, setError] = useState("");
  const entry =
    Object.keys(files).find((f) => /index\.html?$/i.test(f)) ||
    Object.keys(files).find((f) => /\.html?$/i.test(f));
  async function preview() {
    try {
      const result = await api("/preview", {
        activeFile: entry,
        files,
        language: fileType(entry)[0],
      });
      setHtml(result.html);
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <main className="cg-reader">
      <header>
        <button className="small-button" onClick={onBackToDashboard}>
          ← Dashboard
        </button>
        <b>
          {opened.name} ·{" "}
          {opened.branchState === "pending" ? "Awaiting review" : "View only"}
        </b>
        {entry && (
          <button
            className="small-button"
            onClick={() => (html ? setHtml("") : preview())}
          >
            {html ? "Show code" : "Web preview"}
          </button>
        )}
      </header>
      {error && <p>{error}</p>}
      <article>
        <nav>
          {Object.keys(files).map((f) => (
            <button
              aria-current={f === path}
              key={f}
              onClick={() => {
                setPath(f);
                setHtml("");
              }}
            >
              {f}
            </button>
          ))}
        </nav>
        {html ? (
          <iframe title="Preview" sandbox="allow-scripts" srcDoc={html} />
        ) : (
          <pre>{files[path] ?? "No files yet."}</pre>
        )}
      </article>
    </main>
  );
}