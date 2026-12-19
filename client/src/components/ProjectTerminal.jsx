import RunnerConsole from "./RunnerConsole";
import { useState, useEffect, useRef } from "react";
import { FiChevronDown, FiPlus, FiTerminal, FiX, FiSlash, FiSquare, FiPlay, FiDownload, FiExternalLink, FiRefreshCw } from "react-icons/fi";
import { validPath } from "../utils/project";
import "@xterm/xterm/css/xterm.css";
import "./ProjectTerminal.css";

const excluded =
  /(^|\/)(node_modules|dist|\.git|\.env[^/]*|\.npmrc|\.netrc|\.ssh|[^/]*\.(pem|key|p12|pfx))($|\/)/i;
function safe(path) {
  return validPath(path) && !excluded.test(path);
}
function contents(path, value) {
  if (
    /\.(png|jpe?g|gif|webp|bmp|ico|woff2?|ttf|otf|wasm|avif)$/i.test(path) &&
    /^data:[^,]+;base64,/.test(value)
  )
    return Uint8Array.from(atob(value.split(",")[1]), (ch) => ch.charCodeAt(0));
  return value;
}
function tree(files, folders) {
  const root = Object.create(null);
  const dir = (parts) =>
    parts.reduce(
      (node, part) =>
        (node[part] ??= { directory: Object.create(null) }).directory,
      root,
    );
  for (const path of folders || []) if (safe(path)) dir(path.split("/"));
  for (const [path, value] of Object.entries(files)) {
    if (!safe(path)) continue;
    const parts = path.split("/");
    const name = parts.pop();
    dir(parts)[name] = { file: { contents: contents(path, value) } };
  }
  return root;
}
function defaultDirectory(files) {
  const paths = Object.keys(files).filter(
    (p) => safe(p) && /(^|\/)package\.json$/.test(p),
  );
  if (paths.includes("package.json") || !paths.length) return ".";
  if (paths.length === 1) return paths[0].slice(0, -13);
  const first = paths[0].split("/")[0];
  return paths.every((p) => p.startsWith(first + "/")) &&
    paths.includes(first + "/package.json")
    ? first
    : ".";
}
const colors = (light) =>
  light
    ? {
        background: "#f9fafb",
        foreground: "#172336",
        cursor: "#2861c1",
        selectionBackground: "#bbd9ff",
      }
    : {
        background: "#11151c",
        foreground: "#dde5ef",
        cursor: "#58a6ff",
        selectionBackground: "#21436c",
      };

function NodeTerminal({
  files,
  folders,
  visible,
  theme,
  clearId,
  onImport,
}) {
  const host = useRef(null),
    current = useRef(null);
  const latestTheme = useRef(theme);
  latestTheme.current = theme;
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState("");
  const [ports, setPorts] = useState({});
  const light = theme === "light";
  function dispose(s) {
    if (!s) return;
    s.closed = true;
    clearTimeout(s.timer);
    s.observer?.disconnect();
    s.proc?.kill();
    s.term?.dispose();
    s.vm?.teardown();
    if (current.current === s) current.current = null;
  }
  function stop() {
    dispose(current.current);
    setPorts({});
    setError("");
    setPhase("idle");
  }
  useEffect(() => () => dispose(current.current), []);
  useEffect(() => {
    current.current?.term?.clear();
  }, [clearId]);
  useEffect(() => {
    const s = current.current;
    if (!s?.term) return;
    s.term.options.theme = colors(light);
    if (visible && phase === "live") {
      s.resize();
      s.term.focus();
    }
  }, [visible, phase, light]);
  useEffect(() => {
    const s = current.current;
    if (phase !== "live" || !s) return;
    const timer = setTimeout(() => {
      s.queue = s.queue
        .then(async () => {
          if (s.closed) return;
          for (const path of Object.keys(s.files)) {
            if (safe(path) && !Object.hasOwn(files, path))
              await s.vm.fs.rm(path, { force: true });
          }
          for (const [path, text] of Object.entries(files)) {
            if (!safe(path) || text === s.files[path]) continue;
            if (path.includes("/"))
              await s.vm.fs.mkdir(path.slice(0, path.lastIndexOf("/")), {
                recursive: true,
              });
            await s.vm.fs.writeFile(path, contents(path, text));
          }
          s.files = files;
        })
        .catch((e) => {
          if (!s.closed) setError("Sync failed. " + e.message);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [files, phase]);

  async function pull() {
    const s = current.current;
    if (
      !s?.vm ||
      !confirm(
        "Import sandbox text files into Code Lab? Matching editor files will be replaced.",
      )
    )
      return;
    try {
      await s.queue;
      const files = {};
      let total = 0;
      async function visit(dir) {
        for (const entry of await s.vm.fs.readdir(dir || ".", {
          withFileTypes: true,
        })) {
          const path = dir ? dir + "/" + entry.name : entry.name;
          if (!safe(path) || entry.name.startsWith(".")) continue;
          if (entry.isDirectory()) await visit(path);
          else if (
            entry.isFile() &&
            /\.(jsx?|tsx?|mjs|cjs|json|css|html?|py|c|h|cc|cpp|hpp|txt|md|svg)$/i.test(
              path,
            )
          ) {
            const bytes = await s.vm.fs.readFile(path);
            if (
              (total += bytes.length) > 4000000 ||
              Object.keys(files).length >= 300
            )
              throw Error("Sandbox export too large.");
            files[path] = new TextDecoder("utf-8", { fatal: true }).decode(
              bytes,
            );
          }
        }
      }
      await visit("");
      if (!s.closed) onImport(files);
    } catch (e) {
      setError(e.message);
    }
  }
  async function start() {
    if (current.current) return;
    setError("");
    if (!window.crossOriginIsolated) {
      setError(
        "Restart Vite and open Code Genie on localhost in Chrome or Edge. Cross-origin isolation is missing.",
      );
      return;
    }
    const s = { files, queue: Promise.resolve() };
    current.current = s;
    setPhase("starting");
    const fail = (e) => {
      if (s.closed) return;
      stop();
      setError(e.message || "Could not start the terminal.");
    };
    try {
      const [{ WebContainer }, { Terminal }, { FitAddon }] = await Promise.all([
        import("@webcontainer/api"),
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
      ]);
      if (s.closed) return;
      s.timer = setTimeout(
        () =>
          fail(
            Error(
              "Runtime timed out. Check internet access and whether WebContainer is blocked, then reload.",
            ),
          ),
        45000,
      );
      const vm = await WebContainer.boot({ coep: "credentialless" });
      if (s.closed) {
        vm.teardown();
        return;
      }
      s.vm = vm;
      vm.on("server-ready", (port, url) => {
        if (!s.closed && url.startsWith("https://"))
          setPorts((prev) => ({ ...prev, [port]: url }));
      });
      vm.on("port", (port, type) => {
        if (!s.closed && type === "close")
          setPorts((prev) => {
            const next = { ...prev };
            delete next[port];
            return next;
          });
      });
      vm.on("error", (e) => {
        if (!s.closed) setError(e.message);
      });
      await vm.mount(tree(files, folders));
      if (s.closed) return;
      const term = (s.term = new Terminal({
        theme: colors(latestTheme.current === "light"),
        fontFamily: "Consolas, monospace",
        fontSize: 13,
        lineHeight: 1.25,
        cursorBlink: true,
        scrollback: 3000,
      }));
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(host.current);
      s.resize = () => {
        if (
          s.closed ||
          !host.current?.clientWidth ||
          host.current.clientHeight < 30
        )
          return;
        fit.fit();
        s.proc?.resize({ cols: term.cols, rows: term.rows });
      };
      s.observer = new ResizeObserver(s.resize);
      s.observer.observe(host.current);
      s.resize();
      const cwd = defaultDirectory(files);
      term.writeln("Code Genie · Node.js sandbox · " + cwd);
      if (!Object.keys(files).some((p) => /(^|\/)package\.json$/.test(p)))
        term.writeln(
          "No package.json found. Open a Node project or use npm init -y.",
        );
      else
        term.writeln(
          "Use npm install, then npm run dev. Ctrl+C stops the process.",
        );
      const proc = await vm.spawn("jsh", [], {
        cwd,
        terminal: { cols: term.cols, rows: term.rows },
      });
      if (s.closed) {
        proc.kill();
        return;
      }
      s.proc = proc;
      const writer = proc.input.getWriter();
      term.onData((input) => writer.write(input).catch(fail));
      proc.output
        .pipeTo(
          new WritableStream({
            write(data) {
              if (!s.closed) term.write(data);
            },
          }),
        )
        .catch(fail);
      proc.exit
        .then((code) => {
          if (!s.closed) {
            term.writeln("\r\nShell exited (" + code + "). Reset to restart.");
            setPhase("ended");
          }
        })
        .catch(fail);
      clearTimeout(s.timer);
      setPhase("live");
    } catch (e) {
      fail(e);
    }
  }
  const skipped = Object.keys(files).filter((p) => !safe(p)).length;
  return (
    <section className="cg-shell" style={{
      display: visible ? "flex" : "none",
      background: colors(light).background,
      color: colors(light).foreground,
    }} aria-label="Node.js sandbox">
      <div className="cg-shell-tools">
        <span className="cg-shell-state">
          <i className={phase === "live" ? "live" : phase === "starting" ? "starting" : ""} />
          {phase === "live" ? "Node · jsh" : phase === "starting" ? "Starting runtime…" : phase === "ended" ? "Shell exited" : "Runtime not started"}
        </span>
        <div className="cg-shell-actions">
          {(phase === "idle" || phase === "ended") && (
            <button type="button" className="cg-shell-primary" onClick={() => {
              if (phase === "ended") { stop(); }
              start();
            }}><FiPlay /> {phase === "ended" ? "Restart shell" : "Start Node shell"}</button>
          )}
          {phase === "live" && (
            <button type="button" onClick={pull} title="Import sandbox edits"><FiDownload /> Import edits</button>
          )}
          {phase !== "idle" && (
            <button type="button" onClick={() => {
              if (phase !== "live" || window.confirm("Stop the server and discard terminal-only changes?")) stop();
            }} title="Reset sandbox"><FiRefreshCw /> Reset</button>
          )}
          {Object.entries(ports).map(([port, url]) => (
            <a key={port} href={url} target="_blank" rel="noopener noreferrer">
              <FiExternalLink /> Open app {port}
            </a>
          ))}
        </div>
      </div>
      {error && <div role="alert" className="cg-shell-alert">{error}</div>}
      {phase === "idle" && (
        <div className="cg-shell-note">
          <strong>Node.js sandbox</strong>
          <span>Run npm projects in an isolated browser runtime. Only run trusted projects; packages can access sandbox files and the network. Import terminal edits before resetting.</span>
          {skipped > 0 && <span>{skipped} protected or generated files excluded.</span>}
        </div>
      )}
      <div ref={host} style={{ display: phase === "idle" ? "none" : "block" }} className="cg-shell-screen" />
    </section>
  );
}

const panelNames = ["Terminal", "Output", "Preview"];
const newSession = (id, kind = "console") => ({ id, kind, clearId: 0 });

export function BottomPanelHeader({ panel, setPanel, authenticated, children }) {
  return (
    <header className="cg-panel-header">
      <div className="cg-panel-nav" aria-label="Bottom panel">
        {panelNames.map((name) => (
          <button type="button" key={name}
            className={panel === name ? "selected" : ""}
            aria-pressed={panel === name}
            disabled={!authenticated && name === "Terminal"}
            onClick={() => setPanel(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="cg-panel-controls">
        {children}
        <button type="button" className="cg-panel-icon cg-panel-close" onClick={() => setPanel("")}
          title="Hide bottom panel" aria-label="Hide bottom panel"><FiX /></button>
      </div>
    </header>
  );
}

export default function ProjectTerminal({
  teamScope,
  files,
  folders,
  theme,
  clearId,
  active,
  onImport,
  panel,
  setPanel,
  onGitHubPush
}) {
  const nextId = useRef(2);
  const [sessions, setSessions] = useState(() => [newSession(1)]);
  const [selectedId, setSelectedId] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef(null);
  const trigger = useRef(null);
  const lastClear = useRef(clearId);
  const selected = sessions.find((session) => session.id === selectedId);
  const label = (session) => session.kind === "node" ? "Node.js" : "Project console" + (session.id === 1 ? "" : " " + session.id);
  const hasNode = sessions.some((session) => session.kind === "node");

  function create(kind) {
    setMenuOpen(false);
    setPanel("Terminal");
    if (kind === "node" && hasNode) {
      setSelectedId(sessions.find((session) => session.kind === "node").id);
      return;
    }
    if (sessions.length >= 8) return;
    const id = nextId.current++;
    setSessions((prev) => [...prev, newSession(id, kind)]);
    setSelectedId(id);
  }
  function clear() {
    if (!selected) return;
    setSessions((prev) => prev.map((session) =>
      session.id === selectedId ? { ...session, clearId: session.clearId + 1 } : session
    ));
    setMenuOpen(false);
  }
  useEffect(() => {
    if (lastClear.current !== clearId) {
      lastClear.current = clearId;
      clear();
    }
  }, [clearId]);
  function kill(id) {
    const session = sessions.find((item) => item.id === id);
    if (!session) return;
    if (session.kind === "node" && !window.confirm("Close Node.js terminal? Running processes and unimported sandbox edits will be lost.")) return;
    const index = sessions.indexOf(session);
    const remaining = sessions.filter((item) => item.id !== id);
    setSessions(remaining);
    if (selectedId === id) setSelectedId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
    setMenuOpen(false);
  }
  useEffect(() => {
    if (panel !== "Terminal") setMenuOpen(false);
  }, [panel]);
  useEffect(() => {
    if (!menuOpen) return;
    function outside(event) {
      if (!menu.current?.contains(event.target)) setMenuOpen(false);
    }
    function escape(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  return (
    <>
      <BottomPanelHeader panel={panel} setPanel={setPanel} authenticated>
        {panel === "Terminal" && (
          <div className="cg-terminal-menu-wrap" ref={menu}>
            <div className="cg-new-controls">
              <button type="button" className="cg-panel-icon" title="New project console" aria-label="New project console"
                disabled={sessions.length >= 8} onClick={() => create("console")}><FiPlus /></button>
              <button type="button" className="cg-panel-icon cg-menu-trigger" ref={trigger}
                title="Terminal actions" aria-label="Terminal actions" aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}><FiChevronDown /></button>
            </div>
            {menuOpen && <div className="cg-terminal-menu" aria-label="Terminal actions">
              <div className="cg-menu-label">New terminal</div>
              <button type="button" disabled={sessions.length >= 8} onClick={() => create("console")}>
                <FiTerminal /> Project console
              </button>
              <button type="button" disabled={!hasNode && sessions.length >= 8} onClick={() => create("node")}>
                <FiTerminal /> {hasNode ? "Switch to Node.js" : "Node.js sandbox"}
              </button>
              <button
  type="button"
  onClick={() => {
    setMenuOpen(false);
    onGitHubPush?.();
  }}
>
  <FiTerminal />
  Git Bash / Push to GitHub
</button>
              <div className="cg-menu-divider" />
              <button type="button" disabled={!selected} onClick={clear}><FiSlash /> Clear active terminal</button>
              <button type="button" disabled={!selected} onClick={() => kill(selectedId)} className="cg-danger"><FiSquare /> Close active terminal</button>
            </div>}
          </div>
        )}
      </BottomPanelHeader>
      <div className="cg-terminal-workspace" style={{ display: panel === "Terminal" ? "flex" : "none" }}>
        <div className="cg-session-bar">
          <div className="cg-session-list" aria-label="Terminal sessions">
            {sessions.map((session) => (
              <div key={session.id} className={"cg-session-tab " + (session.id === selectedId ? "active" : "")}>
                <button type="button" className="cg-session-select" aria-pressed={session.id === selectedId}
                  onClick={() => setSelectedId(session.id)}>
                  <FiTerminal /><span>{label(session)}</span>
                </button>
                <button type="button" className="cg-session-close" title={"Close " + label(session)}
                  aria-label={"Close " + label(session)} onClick={() => kill(session.id)}><FiX /></button>
              </div>
            ))}
          </div>
          {selected && <span className="cg-session-context" title={selected.kind === "node" ? "Isolated browser runtime" : "Project runner — not a local system shell"}>
            {selected.kind === "node" ? "Browser sandbox" : "Workspace"}
          </span>}
        </div>
        {!sessions.length && <div className="cg-terminal-empty">
          <FiTerminal />
          <span>No active terminal</span>
          <button type="button" onClick={() => create("console")}><FiPlus /> New terminal</button>
        </div>}
        {sessions.map((session) => {
          const visible = panel === "Terminal" && session.id === selectedId;
          return session.kind === "node" ? <NodeTerminal key={session.id}
            files={files} folders={folders} theme={theme} clearId={session.clearId}
            visible={visible} onImport={onImport} /> : <div key={session.id}
            className="cg-console-session" style={{ display: visible ? "flex" : "none" }}>
            <RunnerConsole teamScope={teamScope} files={files} active={active} clearId={session.clearId} visible={visible} />
          </div>;
        })}
      </div>
    </>
  );
}