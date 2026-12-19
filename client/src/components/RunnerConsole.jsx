import { useState, useEffect, useRef } from "react";
import { FiCornerDownLeft, FiSquare } from "react-icons/fi";
import { api } from "../services/api";
import { fileType } from "../utils/project";
import { binaryAsset } from "../utils/zip";
export function executionFiles(files, language) {
  return Object.fromEntries(
    Object.entries(files).filter(
      ([p]) =>
        !binaryAsset(p) &&
        !/(^|\/)(\.env.*|\.npmrc|\.netrc|\.ssh|.*\.(key|pem))$/i.test(p) &&
        (!/^(C|C\+\+)$/.test(language) ||
          /\.(h|hpp|c|cc|cpp|txt|in|dat)$/i.test(p)),
    ),
  );
}
export default function RunnerConsole({ teamScope, files, active, clearId, visible = true }) {
  const [command, setCommand] = useState(""),
    [log, setLog] = useState(""),
    [cwd, setCwd] = useState(""),
    [input, setInput] = useState(""),
    [busy, setBusy] = useState(false),
    [showInput, setShowInput] = useState(false);
  const controller = useRef(),
    screen = useRef(),
    commandInput = useRef(),
    history = useRef([]),
    historyIndex = useRef(0),
    draft = useRef("");
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => setLog(""), [clearId]);
  useEffect(() => {
    if (screen.current && visible) screen.current.scrollTop = screen.current.scrollHeight;
  }, [log, visible]);
  useEffect(() => {
    if (visible && !busy) commandInput.current?.focus();
  }, [visible, busy]);
  function handleKeys(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
      event.preventDefault();
      setLog("");
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const entries = history.current;
    if (event.key === "ArrowUp" && historyIndex.current === entries.length) draft.current = command;
    historyIndex.current = Math.max(0, Math.min(entries.length, historyIndex.current + (event.key === "ArrowUp" ? -1 : 1)));
    setCommand(entries[historyIndex.current] ?? draft.current);
  }
  function write(text) {
    setLog((old) => (old + text + "\n").slice(-64000));
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !command.trim()) return;
    const [op, arg, ...rest] = command.trim().split(/\s+/);
    history.current.push(command);
    if (history.current.length > 100) history.current.shift();
    historyIndex.current = history.current.length;
    draft.current = "";
    write("project:/" + cwd + " $ " + command);
    setCommand("");
    let path = active;
    try {
      if (arg) path = new URL(arg, "https://project.invalid/" + cwd).pathname.slice(1);
    } catch {
      return write("Invalid file path.");
    }
    if (op === "clear" || op === "cls") return setLog("");
    if (op === "help") return write("Commands: ls, dir, pwd, cd path, cat file, clear, run [file], python, node, gcc, g++, java. For npm projects, open the Node.js sandbox.");
    if (op === "pwd") return write("/" + cwd);
    if (op === "ls" || op === "dir")
      return write(
        [
          ...new Set(
            Object.keys(files)
              .filter((p) => p.startsWith(cwd))
              .map((p) => p.slice(cwd.length).split("/")[0]),
          ),
        ].join("  "),
      );
    if (op === "cd") {
      const dir = arg && path ? path.replace(/\/$/, "") + "/" : "";
      return !dir || Object.keys(files).some((p) => p.startsWith(dir))
        ? setCwd(dir)
        : write("Directory not found.");
    }
    if (op === "cat")
      return write(
        Object.hasOwn(files, path)
          ? files[path].slice(0, 30000)
          : "File not found.",
      );
    const language = fileType(path)[0];
    const valid = {
      python: "Python",
      python3: "Python",
      node: "JavaScript",
      gcc: "C",
      "g++": "C++",
      java: "Java",
    };
    if (
      rest.length ||
      !(op === "run" || valid[op] === language) ||
      !Object.values(valid).includes(language)
    )
      return write(
        "Commands: ls, pwd, cd path, cat file, clear, run [file], python, node, gcc, g++, java. C/C++ compile and run together. For npm start Node terminal.",
      );
    if (!Object.hasOwn(files, path)) return write("File not found.");
    setBusy(true);
    controller.current = new AbortController();
    try {
      const result = await api(
        "/run",
        {
          teamScope,
          files: executionFiles(files, language),
          activeFile: path,
          language,
          input,
        },
        { signal: controller.current.signal },
      );
      write(result.stdout + result.stderr + "\nExit " + result.exitCode);
    } catch (err) {
      write(err.name === "AbortError" ? "Stopped" : err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cg-console">
      <div className="cg-console-scroll" ref={screen} onClick={(event) => {
        if (event.target === event.currentTarget) commandInput.current?.focus();
      }}>
        {log && <pre className="cg-console-log">{log}</pre>}
        <form className="cg-command-line" onSubmit={submit}>
          <span className="cg-command-prompt">project:/{cwd} $</span>
          <input ref={commandInput} placeholder="Type help for commands"
            aria-label="Terminal command" value={command}
            onChange={(e) => setCommand(e.target.value)} onKeyDown={handleKeys} disabled={busy}
            autoComplete="off" spellCheck={false} />
          {busy ? <button type="button" onClick={() => controller.current?.abort()} title="Stop running command" aria-label="Stop running command">
            <FiSquare /> Stop
          </button> : <button type="submit" title="Execute command (Enter)" aria-label="Execute command" disabled={!command.trim()}>
            <FiCornerDownLeft />
          </button>}
        </form>
      </div>
      <div className="cg-console-footer">
        <span>{busy ? "Running command…" : "Ready"}</span>
        <button type="button" onClick={() => setShowInput((v) => !v)} aria-expanded={showInput}>
          {showInput ? "Hide program input" : "Program input"}
        </button>
      </div>
      {showInput && <label className="cg-terminal-stdin">
        <span>stdin</span>
        <textarea placeholder="Input passed to the program" aria-label="Standard input" value={input}
          rows={2} onChange={(e) => setInput(e.target.value)} />
      </label>}
    </div>
  );
}