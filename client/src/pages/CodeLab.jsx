import {
  ExternalLink, Files, Search, GitBranch, GitPullRequest, Users, MessageSquareCode,
  History, Settings, CircleUserRound, LogIn, LockKeyhole, Sparkles,
  ShieldCheck, Bug, CircleCheck, FolderPlus, FilePlus, Plus, Ellipsis, Play
} from "lucide-react";
import { executionFiles } from "../components/RunnerConsole";
import GitPanel from "../components/GitPanel";
import { staticPreview } from "../utils/staticPreview";
import ProjectTerminal, {
  BottomPanelHeader,
} from "../components/ProjectTerminal";
import { binaryAsset, encodeAsset } from "../utils/zip";
import { useEffect, useRef, useState } from "react";
import { SiReact } from "react-icons/si";
import "./CodeLab.css";
import ThemeSwitcher from "../components/ThemeSwitcher";
import CodeEditor from "../components/CodeEditor";
import MenuBar from "../components/MenuBar";
import { makeZip, readZip } from "../utils/zip";
import { formatCode } from "../utils/formatter";
import cglogo from "../assets/cglogo.png";
import { api } from "../services/api";
import {
  languages,
  fileType,
  defaultName,
  initialProject,
  validPath,
  basename,
  readProject,
  download,
  groupFiles,
} from "../utils/project";
const guestRunLanguages = ["HTML", "CSS", "JavaScript"];
const guestWebNames = {
  HTML: "index.html",
  CSS: "style.css",
  JavaScript: "script.js",
};
function FileIcon({ file }) {
  if (/\.(jsx|tsx)$/.test(file)) {
    return (
      <span className="file-type-icon" aria-hidden="true">
        <SiReact size={16} color="#61DAFB" />
      </span>
    );
  }
  const [, label, cls] = fileType(file);
  return (
    <span className={`file-type-icon ${cls}`} aria-hidden="true">
      {label}
    </span>
  );
}
const newId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
export default function CodeLab({
  opened,
  workspaceData,
  onLogin,
  onBackToDashboard,
  theme,
  setTheme,
  isAuthenticated = false,
  user,
}) {
  const readOnly = Boolean(opened?.shared && opened?.permission === "view");
  const key =
    "codeGenieProject:" +
    (user?.email || "guest") +
    (opened ? ":" + opened.id : "");
  const teamScope=opened?.shared?{workspaceId:opened.workspaceId,projectId:opened.id}:undefined;
  const branchId=useRef(opened?.branchId);
  const version = useRef(opened?.revision),
    queue = useRef(Promise.resolve()),
    last = useRef(opened?.project);
  const [syncState, setSyncState] = useState(
    opened?.shared ? "My branch" : opened ? "Workspace saved" : "Browser only",
  );
  const syncSequence = useRef(0);
  function syncProject(p) {
    if (!opened) return Promise.resolve(true);
    if (readOnly) { setSyncState("View only"); return Promise.resolve(false); }
    const sequence = ++syncSequence.current;
    setSyncState("Saving…");
    queue.current = queue.current.then(async () => {
      try {
        if (last.current !== p) {
          const data = await api("/projects", {
            action: "save",
            id: opened.id,
            workspaceId: opened.workspaceId,
            branchId:branchId.current,
            revision: version.current,
            project: p,
          });
          branchId.current=data.branchId;
          version.current = data.revision;
          last.current = p;
        }
        setSavedProject(p);
        if (sequence === syncSequence.current) setSyncState(opened.shared?"Branch saved":"Workspace saved");
        return true;
      } catch (e) {
        if (sequence !== syncSequence.current) return false;
        setSyncState("Sync failed");
        setNotice(e.message);
        return false;
      }
    });
    return queue.current;
  }
  const [project, setProject] = useState(() =>
    isAuthenticated
      ? (opened?.project ?? readProject(key))
      : structuredClone(initialProject),
  );
  const [guestFiles, setGuestFiles] = useState({}),
    [guestLang, setGuestLang] = useState("JavaScript");
  const [activeTab, setActiveTab] = useState("Explorer"),
    [folderOpen, setFolderOpen] = useState(true),
    [sidebar, setSidebar] = useState(() => window.innerWidth > 800),
    [editorMenu, setEditorMenu] = useState(false);
  const [review, setReview] = useState(null),
    [reviewBusy, setReviewBusy] = useState(false),
    [reviewError, setReviewError] = useState(""),
    [reviewVisible, setReviewVisible] = useState(() => window.innerWidth > 600);
  const webFrame = useRef(null);
  const [webOutput, setWebOutput] = useState("");
  useEffect(() => {
    function onLog(e) {
      if (!webFrame.current || e.source !== webFrame.current.contentWindow ||
          e.origin !== "null" || e.data?.kind !== "cg-log" || typeof e.data.line !== "string") return;
      const line = e.data.line.slice(0, 2000);
      setWebOutput(old => (old + "\n" + line).slice(-24000));
    }
    window.addEventListener("message", onLog);
    return () => window.removeEventListener("message", onLog);
  }, []);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [formatting, setFormatting] = useState(false);
  // Resizable bottom panel (Terminal / Output / Preview).
  const [terminalHeight, setTerminalHeight] = useState(() =>
    Math.round(Math.max(160, Math.min(320, window.innerHeight * 0.32))),
  );
  const terminalDrag = useRef(null);
  function resizeTerminalTo(handle, height) {
    const terminal = handle.parentElement;
    const editorArea = terminal.previousElementSibling;
    const available =
      terminal.getBoundingClientRect().height +
      (editorArea?.getBoundingClientRect().height || 0);
    const maxHeight = Math.max(0, Math.floor(available - 80));
    const minHeight = Math.min(160, maxHeight);
    setTerminalHeight(
      Math.round(Math.max(minHeight, Math.min(maxHeight, height))),
    );
  }
  function startTerminalResize(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    terminalDrag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: handle.parentElement.getBoundingClientRect().height,
    };
    handle.setPointerCapture(e.pointerId);
  }
  function moveTerminalResize(e) {
    const drag = terminalDrag.current;
    if (
      !drag ||
      drag.pointerId !== e.pointerId ||
      !e.currentTarget.hasPointerCapture(e.pointerId)
    )
      return;
    resizeTerminalTo(
      e.currentTarget,
      drag.startHeight + drag.startY - e.clientY,
    );
  }
  function endTerminalResize(e) {
    if (terminalDrag.current?.pointerId !== e.pointerId) return;
    terminalDrag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function terminalResizeKey(e) {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const height = e.currentTarget.parentElement.getBoundingClientRect().height;
    const step = e.shiftKey ? 60 : 20;
    resizeTerminalTo(
      e.currentTarget,
      e.key === "Home"
        ? 160
        : e.key === "End"
          ? Number.MAX_SAFE_INTEGER
          : height + (e.key === "ArrowUp" ? step : -step),
    );
  }

  const [panel, setPanel] = useState(""),
    [output, setOutput] = useState(""),
    [stdin, setStdin] = useState(""),
    [clearId, setClearId] = useState(0),
    [terminalId, setTerminalId] = useState(0),
    [running, setRunning] = useState(false),
    [preview, setPreview] = useState("");
  const [search, setSearch] = useState(""),
    [replaceText, setReplaceText] = useState(""),
    [draft, setDraft] = useState(""),
    [notice, setNotice] = useState(""),
    [cursor, setCursor] = useState({ line: 1, column: 1 }),
    [savedProject, setSavedProject] = useState(() =>
      isAuthenticated
        ? (opened?.project ?? readProject(key))
        : structuredClone(initialProject),
    );
  const [contextMenu, setContextMenu] = useState(null);
  const [help, setHelp] = useState("");
  const [collapsedDirs, setCollapsedDirs] = useState([]);
  const editor = useRef(null),
    importRef = useRef(null),
    folderRef = useRef(null),
    directoryHandle = useRef(null),
    localFileHandle = useRef(null),
    latest = useRef(null),
    runController = useRef(null),
    histories = useRef({}),
    reviewSeq = useRef(0),
    activeRef = useRef(""),
    saveTimer = useRef(null);
  const active = isAuthenticated
    ? project.active
    : guestWebNames[guestLang] ||
      "scratch." + (defaultName[guestLang]?.split(".").pop() || "txt");
  const code = isAuthenticated
    ? (project.files[active] ?? "")
    : (guestFiles[guestLang] ?? "");
  const language = isAuthenticated
    ? project.overrides[active] || fileType(active)[0]
    : guestLang;
  const lineCount = code.split("\n").length;
  activeRef.current = active;
  const update = (fn) => setProject((p) => fn(p));
  const dirtyFiles = Object.keys(project.files).filter(
    (path) =>
      !Object.hasOwn(savedProject.files, path) ||
      project.files[path] !== savedProject.files[path],
  );
  const saved =
    JSON.stringify(project.files) === JSON.stringify(savedProject.files) &&
    JSON.stringify(project.folders || []) ===
      JSON.stringify(savedProject.folders || []) &&
    JSON.stringify(project.overrides) ===
      JSON.stringify(savedProject.overrides) &&
    ["commits", "pulls", "comments", "reviews", "team", "github"].every(
      (k) => JSON.stringify(project[k]) === JSON.stringify(savedProject[k]),
    );
  latest.current = { project, saved, isAuthenticated, key };
  function store(p) {
    if (readOnly) return false;
    const result = opened ? syncProject(p) : null;
    if (opened?.shared) return result;
    try {
      localStorage.setItem(key, JSON.stringify(p));
      if (opened) return result;
      setSavedProject(p);
      return true;
    } catch {
      setNotice(
        "Browser storage is full or unavailable. Export your project to avoid losing work.",
      );
      return result ?? false;
    }
  }
  useEffect(() => {
    if (!isAuthenticated) return;
    const p = opened?.project ?? readProject(key);
    setProject(p);
    setSavedProject(p);
    histories.current = {};
  }, [isAuthenticated, key]);
  useEffect(() => {
    if (
      !isAuthenticated ||
      readOnly ||
      !project.autoSave ||
      (opened && last.current === project)
    )
      return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => store(project), 850);
    return () => clearTimeout(saveTimer.current);
  }, [project, isAuthenticated, key]);
  useEffect(() => {
    const flush = () => {
      const v = latest.current;
      if (!opened?.shared && v?.isAuthenticated && v.project.autoSave) {
        try {
          localStorage.setItem(v.key, JSON.stringify(v.project));
        } catch {}
      }
    };
    const warn = (e) => {
      const v = latest.current;
      if (
        v?.isAuthenticated &&
        ((opened && last.current !== v.project) || !v.saved) &&
        (opened ||
          !v.project.autoSave ||
          !(() => {
            try {
              localStorage.setItem(v.key, JSON.stringify(v.project));
              return true;
            } catch {
              return false;
            }
          })())
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", warn);
      flush();
      if (
        latest.current?.project.autoSave &&
        latest.current?.isAuthenticated &&
        last.current !== latest.current.project
      )
        syncProject(latest.current.project);
      runController.current?.abort();
    };
  }, []);
  useEffect(() => {
    const close = () => {
      setContextMenu(null);
      setEditorMenu(false);
    };
    const key = (e) => {
      if (e.key === "Escape") {
        close();
        setHelp("");
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    reviewSeq.current++;
    setReview(null);
    setReviewError("");
    setReviewBusy(false);
    setCursor({ line: 1, column: 1 });
    setStdin("");
  }, [active, language]);
  function locked(name) {
    if (readOnly) {
      setNotice(`${name} is disabled because this shared project is view-only.`);
      return true;
    }
    if (!isAuthenticated) {
      setNotice(`${name} is available after login.`);
      onLogin();
      return true;
    }
    return false;
  }
  function activity(name) {
    if (name !== "Explorer" && locked(name)) return;
    if (!isAuthenticated && name !== "Explorer") return;
    setSidebar(true);
    setActiveTab(name);
    setDraft("");
  }
  function openFile(path) {
    if (!isAuthenticated) {
      const language = Object.keys(guestWebNames).find(
        (name) => guestWebNames[name] === path,
      );
      if (language) setGuestLang(language);
      return;
    }
    if (!(path in project.files)) return;
    update((p) => ({
      ...p,
      active: path,
      tabs: p.tabs.includes(path) ? p.tabs : [...p.tabs, path],
    }));
  }
  function pathAvailable(
    path,
    files = project.files,
    folders = project.folders || [],
  ) {
    return (
      validPath(path) &&
      !Object.hasOwn(files, path) &&
      !folders.includes(path) &&
      !Object.keys(files).some(
        (f) => f.startsWith(path + "/") || path.startsWith(f + "/"),
      ) &&
      !folders.some((f) => f.startsWith(path + "/"))
    );
  }
  async function newFile(dir = "") {
    if (locked("New file")) return;
    const p = window.prompt(
      "New file path (e.g. src/main.py)",
      typeof dir === "string" && dir ? dir + "/" : "untitled.txt",
    );
    if (!p) return;
    if (!pathAvailable(p)) {
      setNotice("Invalid file path or file already exists.");
      return;
    }
    update((old) => ({
      ...old,
      files: { ...old.files, [p]: "" },
      active: p,
      tabs: [...old.tabs, p],
    }));
    setEditorMenu(false);
    setFolderOpen(true);
    setActiveTab("Explorer");
    setSidebar(true);
  }
  function newFolder(dir = "") {
    if (locked("New folder")) return;
    const name = window.prompt(
      "Folder name",
      typeof dir === "string" && dir ? "new-folder" : "new-folder",
    );
    if (!name) return;
    const path = dir ? `${dir}/${name}` : name;
    if (!path) return;
    if (!pathAvailable(path)) {
      setNotice("Invalid folder path or path already exists.");
      return;
    }
    update((p) => ({ ...p, folders: [...(p.folders || []), path] }));
    setFolderOpen(true);
    setSidebar(true);
    setActiveTab("Explorer");
  }
  function closeFile(path) {
    if (locked("Close tab")) return;
    update((p) => {
      const tabs = p.tabs.filter((t) => t !== path);
      return {
        ...p,
        tabs,
        active: p.active === path ? tabs.at(-1) || "" : p.active,
      };
    });
  }
  function renameFile(path = active) {
    if (locked("Rename file") || !path) return;
    const n = window.prompt("Rename file", path);
    if (!n || n === path) return;
    if (!pathAvailable(n)) {
      setNotice("Invalid file path or file already exists.");
      return;
    }
    update((p) => {
      const files = { ...p.files, [n]: p.files[path] },
        overrides = { ...p.overrides };
      if (overrides[path]) overrides[n] = overrides[path];
      delete files[path];
      delete overrides[path];
      return {
        ...p,
        files,
        overrides,
        active: p.active === path ? n : p.active,
        tabs: p.tabs.map((t) => (t === path ? n : t)),
      };
    });
    if (localFileHandle.current) delete localFileHandle.current[path];
    if (histories.current[path]) {
      histories.current[n] = histories.current[path];
      delete histories.current[path];
    }
  }
  function deleteFile(path = active) {
    if (!path || locked("Delete file") || !window.confirm(`Delete ${path}?`))
      return;
    update((p) => {
      const files = { ...p.files },
        overrides = { ...p.overrides };
      delete files[path];
      delete overrides[path];
      const tabs = p.tabs.filter((t) => t !== path);
      return {
        ...p,
        files,
        overrides,
        tabs,
        active: p.active === path ? tabs.at(-1) || "" : p.active,
      };
    });
    if (localFileHandle.current) delete localFileHandle.current[path];
    delete histories.current[path];
  }
  function duplicateFile(path = active) {
    if (locked("Duplicate file") || !path) return;
    const n = window.prompt(
      "Copy file as",
      path.replace(/(\.[^./]+)?$/, "-copy$1"),
    );
    if (!n) return;
    if (!pathAvailable(n)) {
      setNotice("Invalid file path or file already exists.");
      return;
    }
    update((p) => ({
      ...p,
      files: { ...p.files, [n]: p.files[path] },
      overrides: {
        ...p.overrides,
        ...(p.overrides[path] ? { [n]: p.overrides[path] } : {}),
      },
      active: n,
      tabs: [...p.tabs, n],
    }));
  }
  function setCode(next, record = true) {
    if (readOnly || next === code) return;
    const h = (histories.current[active] ||= { undo: [], redo: [] });
    if (record) {
      h.undo.push(code);
      if (h.undo.length > 100) h.undo.shift();
      h.redo = [];
    }
    if (isAuthenticated)
      update((p) => ({ ...p, files: { ...p.files, [active]: next } }));
    else setGuestFiles((f) => ({ ...f, [guestLang]: next }));
    reviewSeq.current++;
    setReview(null);
    setReviewError("");
    setReviewBusy(false);
  }
  async function handleFormat() {
    if (locked("Code formatting")) return;
    if (formatting || !active) return;

    if (!code.trim()) {
      setNotice("Please write some code first.");
      return;
    }

    setFormatting(true);

    try {
      const formatted = await formatCode(code, language);
      const current = latest.current;

      // Do not overwrite a different file, language, or newer edits.
      if (
        !current?.isAuthenticated ||
        current.key !== key ||
        activeRef.current !== active ||
        current.project.files[active] !== code ||
        (current.project.overrides[active] || fileType(active)[0]) !== language
      ) {
        setNotice("File changed. Please format again.");
        return;
      }

      if (formatted === code) {
        setNotice("Your code is already formatted.");
        return;
      }

      setCode(formatted);
      setNotice("Code formatted successfully!");
    } catch (error) {
      setNotice(`Formatting failed: ${error.message}`);
    } finally {
      setFormatting(false);
    }
  }
  function undo() {
    const h = histories.current[active];
    if (h?.undo.length) {
      h.redo.push(code);
      setCode(h.undo.pop(), false);
    }
  }
  function redo() {
    const h = histories.current[active];
    if (h?.redo.length) {
      h.undo.push(code);
      setCode(h.redo.pop(), false);
    }
  }
  function selectLanguage(next) {
    if (!isAuthenticated) {
      setGuestLang(next);
      setPanel("");
      return;
    }
    const target = defaultName[next];
    if (fileType(active)[0] === next) {
      update((p) => ({ ...p, overrides: { ...p.overrides, [active]: next } }));
      return;
    }
    if (target in project.files) {
      openFile(target);
      return;
    }
    update((p) => ({
      ...p,
      files: { ...p.files, [target]: "" },
      tabs: [...p.tabs, target],
      active: target,
    }));
  }
  function diskValue(path, text) {
    return binaryAsset(path) && /^data:[^,]+;base64,/.test(text)
      ? Uint8Array.from(atob(text.split(",")[1]), (c) => c.charCodeAt(0))
      : text;
  }
  async function save() {
    if (locked("Save") || !active) return;
    store(project);
    if (Object.hasOwn(localFileHandle.current || {}, active)) {
      try {
        const writable = await localFileHandle.current[active].createWritable();
        await writable.write(diskValue(active, project.files[active] ?? ""));
        await writable.close();
        setNotice(`${basename(active)} saved to disk.`);
        return;
      } catch (e) {
        setNotice(`Could not save file: ${e.message}`);
        return;
      }
    }
    if (directoryHandle.current) {
      await saveToLocalFolder();
      return;
    }
    if (window.showSaveFilePicker) {
      await saveAs();
      return;
    }
    downloadFile(active);
    setNotice(
      "Your browser downloaded a copy because native folder access is unavailable.",
    );
  }
  async function saveAll() {
    if (locked("Save All")) return;
    clearTimeout(saveTimer.current);
    if (syncState === "Sync failed") setNotice("");
    const ok = await store(project);
    if (ok && !opened) setNotice("Browser backup saved.");
  }
  function toggleAutoSave() {
    if (locked("Auto Save")) return;
    const next = { ...project, autoSave: !project.autoSave };
    clearTimeout(saveTimer.current);
    update(() => next);
    if (next.autoSave || (saved && syncState !== "Saving…")) store(next);
    setNotice(`Auto Save ${next.autoSave ? "enabled" : "disabled"}.`);
  }
  async function saveAs() {
    if (locked("Save As") || !active) return;
    if (!window.showSaveFilePicker) {
      const n = window.prompt("Save a copy as", active);
      if (!n) return;
      if (n === active) {
        save();
        return;
      }
      if (!pathAvailable(n)) {
        setNotice("Invalid file path or file already exists.");
        return;
      }
      if (
        Object.keys(savedProject.files).some(
          (p) => p === n || p.startsWith(n + "/") || n.startsWith(p + "/"),
        ) ||
        (savedProject.folders || []).some(
          (p) => p === n || p.startsWith(n + "/"),
        )
      ) {
        setNotice("Save all workspace changes before using this path.");
        return;
      }
      const next = {
        ...project,
        files: { ...project.files, [n]: code },
        tabs: [...project.tabs, n],
        active: n,
        overrides: {
          ...project.overrides,
          ...(project.overrides[active]
            ? { [n]: project.overrides[active] }
            : {}),
        },
      };
      update(() => next);
      if (opened) await queue.current;
      const base = (opened && last.current) || savedProject;
      const snapshot = project.autoSave ? next : {
        ...base,
        autoSave: false,
        files: { ...base.files, [n]: code },
        active: n,
        tabs: [...new Set([...base.tabs, n])],
        overrides: {
          ...base.overrides,
          ...(project.overrides[active] ? { [n]: project.overrides[active] } : {}),
        },
      };
      if ((await store(snapshot)) && !opened) setNotice(`${n} saved locally.`);
      return;
    }
    try {
      const extension = active.includes(".") ? active.split(".").pop() : "txt";
      const handle = await window.showSaveFilePicker({
        suggestedName: basename(active),
        types: [
          {
            description: "Code and text files",
            accept: { "text/plain": [`.${extension}`] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(diskValue(active, project.files[active] ?? ""));
      await writable.close();
      localFileHandle.current = {
        ...localFileHandle.current,
        [active]: handle,
      };
      store(project);
      setNotice(handle.name + " saved to disk.");
    } catch (e) {
      if (e?.name !== "AbortError")
        setNotice(`Could not save file: ${e.message}`);
    }
  }
  function downloadFile(path = active) {
    if (locked("Download file") || !path) return;
    download(basename(path), project.files[path]);
    setNotice("File download requested.");
  }
  function exportProject() {
    if (locked("Export project")) return;
    download(
      "code-genie-project.json",
      JSON.stringify(project, null, 2),
      "application/json",
    );
  }
  function exportZip() {
    if (locked("Export ZIP")) return;
    try {
      download(
        "code-genie-project.zip",
        makeZip(project.files, project.folders || []),
      );
    } catch (e) {
      setNotice(e.message);
    }
  }
  async function openLocalFolder() {
    if (locked("Open folder")) return;
    if (!window.showDirectoryPicker) {
      importPicker(true);
      setNotice(
        "This browser does not support folder access. Choose a folder from the file picker.",
      );
      return;
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      if (
        !window.confirm(
          "Replace the current workspace and stop its terminal? Export unsaved work first.",
        )
      )
        return;
      const files = Object.create(null);
      const folders = [];
      let skipped = 0;
      async function readDirectory(dirHandle, prefix = "") {
        for await (const entry of dirHandle.values()) {
          if (
            [".git", "node_modules", "dist", ".next", "__pycache__"].includes(
              entry.name,
            )
          ) {
            skipped++;
            continue;
          }
          const path = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.kind === "directory") {
            if (validPath(path)) folders.push(path);
            await readDirectory(entry, path);
          } else if (entry.kind === "file") {
            if (!validPath(path) || entry.name.startsWith(".")) continue;
            const file = await entry.getFile();
            if (file.size > 1500000) {
              skipped++;
              continue;
            }
            if (binaryAsset(path)) {
              files[path] = encodeAsset(
                new Uint8Array(await file.arrayBuffer()),
                path,
              );
            } else {
              const text = await file.text();
              if (!text.includes("\0")) files[path] = text;
              else skipped++;
            }
          }
        }
      }
      await readDirectory(handle);
      const names = Object.keys(files);
      if (!names.length) throw Error("This folder has no readable text files.");
      if (
        names.length > 300 ||
        names.reduce((sum, path) => sum + files[path].length, 0) > 5000000
      )
        throw Error("This folder is too large to open in the workspace.");
      const next = {
        ...structuredClone(initialProject),
        files,
        folders,
        tabs: names,
        active: names.includes("index.html")
          ? "index.html"
          : names.includes("src/App.jsx")
            ? "src/App.jsx"
            : names[0],
      };
      setTerminalId((n) => n + 1);
      histories.current = {};
      directoryHandle.current = handle;
      localFileHandle.current = null;
      setProject(next);
      store(next);
      setSidebar(true);
      setActiveTab("Explorer");
      setFolderOpen(true);
      setNotice(
        `Opened ${handle.name}${skipped ? `; skipped ${skipped} unsupported item(s)` : ""}.`,
      );
    } catch (e) {
      if (e?.name !== "AbortError")
        setNotice(`Could not open folder: ${e.message}`);
    }
  }
  async function saveToLocalFolder() {
    if (locked("Save to folder")) return;
    try {
      let handle = directoryHandle.current;
      if (!window.showDirectoryPicker) {
        exportZip();
        setNotice(
          "Folder access is not supported here. A ZIP backup was downloaded.",
        );
        return;
      }
      if (!handle)
        handle = await window.showDirectoryPicker({ mode: "readwrite" });
      if (
        !confirm(
          "Write project files to " +
            handle.name +
            "? Matching files will be overwritten.",
        )
      )
        return;
      for (const directory of project.folders || []) {
        let parent = handle;
        for (const part of directory.split("/")) {
          parent = await parent.getDirectoryHandle(part, { create: true });
        }
      }
      for (const [path, text] of Object.entries(project.files)) {
        let parent = handle;
        const parts = path.split("/");
        const name = parts.pop();
        for (const part of parts)
          parent = await parent.getDirectoryHandle(part, { create: true });
        const fileHandle = await parent.getFileHandle(name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(diskValue(path, text));
        await writable.close();
      }
      directoryHandle.current = handle;
      saveAll();
      setNotice(`Saved to ${handle.name}.`);
    } catch (e) {
      if (e?.name !== "AbortError")
        setNotice(`Could not save folder: ${e.message}`);
    }
  }
  function importPicker(folder = false) {
    if (locked("Import files")) return;
    (folder ? folderRef : importRef).current?.click();
  }
  async function importFiles(e) {
    const input = e.target,
      selected = Array.from(input.files || []);
    input.value = "";
    if (locked("Import files") || !selected.length) return;
    const files = Object.create(null),
      folders = [];
    let skipped = 0;
    try {
      for (const f of selected) {
        const path = f.webkitRelativePath || f.name;
        if (
          path
            .split("/")
            .some((p) =>
              ["node_modules", ".git", "dist", "__MACOSX"].includes(p),
            )
        ) {
          skipped++;
          continue;
        }
        if (f.name.toLowerCase().endsWith(".zip")) {
          const zip = await readZip(f);
          Object.assign(files, zip.files);
          folders.push(...zip.folders);
          continue;
        }
        if (
          f.size > 1500000 ||
          !validPath(path) ||
          /(^|\/)(\.env[^/]*|\.npmrc|\.netrc)$/.test(path)
        ) {
          skipped++;
          continue;
        }
        if (binaryAsset(path)) {
          files[path] = encodeAsset(
            new Uint8Array(await f.arrayBuffer()),
            path,
          );
          continue;
        }
        if (f.name === "code-genie-project.json") {
          const p = JSON.parse(await f.text());
          if (
            !p.files ||
            !Object.entries(p.files).every(
              ([k, v]) =>
                validPath(k) && typeof v === "string" && v.length <= 200000,
            )
          )
            throw Error("Invalid project export.");
          Object.assign(files, p.files);
          folders.push(
            ...(Array.isArray(p.folders) ? p.folders.filter(validPath) : []),
          );
        } else {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(
            await f.arrayBuffer(),
          );
          if (text.includes("\0")) {
            skipped++;
            continue;
          }
          files[path] = text;
        }
      }
      const names = Object.keys(files);
      if (
        names.length > 300 ||
        names.reduce((sum, n) => sum + files[n].length, 0) > 5000000
      )
        throw Error("Import exceeds workspace limits.");
      if (
        names.some((n) => /(^|\/)package\.json$/.test(n)) &&
        selected.some((f) => f.webkitRelativePath || /\.zip$/i.test(f.name))
      ) {
        if (
          !window.confirm(
            "Open as a new Node project? This replaces the current editor workspace and stops its terminal. Export unsaved work first.",
          )
        )
          return;
        if (
          names.some(
            (n) =>
              names.some((m) => m.startsWith(n + "/")) ||
              folders.some((d) => d === n || d.startsWith(n + "/")),
          )
        )
          throw Error("Conflicting project paths.");
        const active =
          names.find((n) => n === "package.json") ||
          names.find((n) => n.endsWith("/package.json"));
        const next = {
          ...structuredClone(initialProject),
          files,
          folders,
          tabs: [active],
          active,
        };
        directoryHandle.current = null;
        localFileHandle.current = null;
        histories.current = {};
        setTerminalId((n) => n + 1);
        setProject(next);
        store(next);
        setSidebar(true);
        setActiveTab("Explorer");
        setFolderOpen(true);
        setPanel("Terminal");
        if (skipped)
          setNotice("Skipped " + skipped + " unsupported or excluded entries.");
        return;
      }
      const current = latest.current.project;
      const duplicates = names.filter((n) => Object.hasOwn(current.files, n));
      if (
        duplicates.length &&
        !window.confirm(`Replace ${duplicates.length} existing file(s)?`)
      )
        return;
      const merged = { ...current.files, ...files };
      const all = Object.keys(merged);
      const dirs = [...new Set([...(current.folders || []), ...folders])];
      if (
        all.some(
          (n) =>
            all.some((m) => n !== m && m.startsWith(n + "/")) ||
            dirs.some((d) => d === n || d.startsWith(n + "/")),
        )
      )
        throw Error("Import contains conflicting file/folder paths.");
      if (names.length || folders.length) {
        for (const n of duplicates) delete histories.current[n];
        update((p) => ({
          ...p,
          files: { ...p.files, ...files },
          folders: [...new Set([...(p.folders || []), ...folders])],
          tabs: [...new Set([...p.tabs, ...names])],
          active: names[0] || p.active,
        }));
        setSidebar(true);
        setActiveTab("Explorer");
        setFolderOpen(true);
      }
      setNotice(
        `Imported ${names.length} file(s)${skipped ? `; skipped ${skipped} unsupported item(s)` : ""}.`,
      );
    } catch (e) {
      setNotice(`Import failed: ${e.message}`);
    }
  }
  const reviewTimer = useRef(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!reviewBusy) return;
    const start = Date.now();
    reviewTimer.current = setInterval(() => setElapsed(Math.floor((Date.now()-start)/1000)), 1000);
    return () => clearInterval(reviewTimer.current);
  }, [reviewBusy]);
  async function handleReview() {
    if (!code.trim()) {
      setReviewError("Please write some code first.");
      setReviewVisible(true);
      return;
    }
    if (reviewBusy || readOnly) return;
    setElapsed(0);
    const id = ++reviewSeq.current;
    setReviewBusy(true);
    setReviewError("");
    setReviewVisible(true);
    try {
      const r = await api("/review", {
        teamScope,
        code,
        language,
        workspace: isAuthenticated ? workspaceData : undefined,
      });
      if (r.activityWarning) setNotice(r.activityWarning);
      if (id !== reviewSeq.current) return;
      setReview({ ...r, source: code, file: active });
      if (isAuthenticated)
        update((p) => ({
          ...p,
          reviews: [
            {
              id: newId(),
              file: active,
              date: new Date().toLocaleString(),
              ...r,
            },
            ...p.reviews,
          ].slice(0, 50),
        }));
    } catch (e) {
      if (id === reviewSeq.current) setReviewError(e.message);
    } finally {
      if (id === reviewSeq.current) setReviewBusy(false);
    }
  }
  async function run() {
    if (running || !active) return;
    if (!isAuthenticated) {
      if (!guestRunLanguages.includes(language)) {
        locked("Running " + language);
        return;
      }
      await showPreview();
      return;
    }
    if (["HTML", "CSS", "React JSX"].includes(language)) {
      await showPreview();
      return;
    }
    if (!["JavaScript", "Python", "Java", "C", "C++"].includes(language)) {
      setPanel("Output");
      setOutput(
        "This file type is not executable. Select a programming language.",
      );
      return;
    }
    const controller = new AbortController();
    runController.current = controller;
    setPanel("Output");
    setRunning(true);
    setPreview("");
    setWebOutput("");
    setOutput(`$ run ${active}\nRunning…`);
    try {
      const r = await api(
        "/run",
        {
          teamScope,
          files: executionFiles(project.files, language),
          activeFile: active,
          language,
          input: stdin,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setOutput(
        `$ run ${active}\n${r.stdout}${r.stderr ? "\n" + r.stderr : ""}\n\nProcess exited with code ${r.exitCode}`,
      );
    } catch (e) {
      if (!controller.signal.aborted) setOutput(e.message);
    } finally {
      if (runController.current === controller) {
        runController.current = null;
        setRunning(false);
      }
    }
  }
  function externalPreview(html, copy = false) {
    if (!html) return;
    const bytes = new TextEncoder().encode(html);
    if (bytes.length > 1125000) {
      setNotice("Preview too large for a browser link. Use the Preview panel.");
      return;
    }
    let raw = "";
    for (let i=0; i<bytes.length; i+=8192)
      raw += String.fromCharCode(...bytes.subarray(i, i+8192));
    const url = new URL("/browser-preview.html", location.origin);
    url.hash = btoa(raw);
    if (!copy) {
      window.open(url.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (!navigator.clipboard?.writeText) {
      window.prompt("Copy this private snapshot link",url.href);
      return;
    }
    navigator.clipboard.writeText(url.href).then(
      () => setNotice("Preview link copied. Anyone with this link can read the preview code."),
      () => window.prompt("Copy this private snapshot link", url.href)
    );
  }

  function captureConsole(html) {
    if (!html) return "";
    const bridge = `<script>(() => {
      let count=0;
      const send = (...args) => {
        if (++count>300) return;
        const line=args.map(x=>{try{return typeof x==="object"?JSON.stringify(x):String(x)}catch{return "[object]"}}).join(" ");
        parent.postMessage({kind:"cg-log",line:line.slice(0,2000)},"*");
      };
      for(const k of ["log","info","error","warn","debug"]){
        const original=console[k].bind(console);
        console[k]=(...a)=>{send(...a);original(...a)};
      }
      addEventListener("error",e=>send("Error:",e.message));
      addEventListener("unhandledrejection",e=>send("Error:",String(e.reason)));
    })()</script>`;
    return html.replace(/<meta\b[^>]*Content-Security-Policy[^>]*>/i, tag=>tag+bridge);
  }

  async function showPreview(external = false) {
    if (running) return;
    if (!isAuthenticated && !guestRunLanguages.includes(language)) {
      locked("Preview for " + language);
      return;
    }
    const controller = new AbortController();
    runController.current = controller;
    setWebOutput("$ run " + active);
    setPanel("Preview");
    setRunning(true);
    setPreview("");
    try {
      const files = isAuthenticated
        ? project.files
        : Object.fromEntries(
            guestRunLanguages
              .map((l) => [guestWebNames[l], guestFiles[l] ?? ""])
              .filter(([f, v]) => f === active || v.trim()),
          );
      // Local HTML and CSS project preview
      if (["HTML", "CSS"].includes(language)) {
        const page = staticPreview(files, active, language);
        setWebOutput("$ run " + active + "\nPreview ready");
        setPreview(page);
        if (external === true) externalPreview(page);

        setPreviewVersion((v) => v + 1);

        return;
      }

      // Existing backend preview for other languages
      const r = await api(
        "/preview",
        { files, activeFile: active, language },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setWebOutput("$ run " + active + "\nPreview ready");
      setPreview(r.html);
      setPreviewVersion((v) => v + 1);
    } catch (e) {
      if (!controller.signal.aborted) {
        setPanel("Output");
        setOutput(e.message);
      }
    } finally {
      if (runController.current === controller) {
        runController.current = null;
        setRunning(false);
      }
    }
  }
  const searchResults = search
    ? Object.entries(project.files)
        .filter(([, text]) => text.toLowerCase().includes(search.toLowerCase()))
        .map(([path, text]) => ({
          path,
          line:
            text
              .split("\n")
              .findIndex((line) =>
                line.toLowerCase().includes(search.toLowerCase()),
              ) + 1,
        }))
    : [];
  function replaceAll() {
    if (locked("Search and replace") || !search) return;
    let count = 0;
    const files = { ...project.files };
    const pattern = new RegExp(
      search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    for (const [path, text] of Object.entries(files)) {
      const next = text.replace(pattern, () => {
        count++;
        return replaceText;
      });
      if (next !== text) {
        const h = (histories.current[path] ||= { undo: [], redo: [] });
        h.undo.push(text);
        h.redo = [];
        files[path] = next;
      }
    }
    update((p) => ({ ...p, files }));
    setNotice(`${count} replacement${count === 1 ? "" : "s"} applied.`);
  }
  function commit() {
    if (locked("Commit")) return;
    const message = draft.trim();
    if (!message) {
      setNotice("Enter a commit message.");
      return;
    }
    update((p) => ({
      ...p,
      commits: [
        {
          id: newId(),
          message,
          date: new Date().toLocaleString(),
          files: structuredClone(p.files),
        },
        ...p.commits,
      ].slice(0, 30),
    }));
    setDraft("");
    setNotice("Workspace snapshot created.");
  }
  function restoreCommit(record) {
    if (
      locked("Restore snapshot") ||
      !window.confirm("Replace the current files with this snapshot?")
    )
      return;
    histories.current = {};
    update((p) => ({
      ...p,
      files: structuredClone(record.files),
      active: Object.keys(record.files)[0] || "",
      tabs: p.tabs.filter((t) => t in record.files),
    }));
    setNotice("Snapshot restored.");
  }
  async function pushSnapshot() {
    if (locked("Push snapshot")) return;
    if (!workspaceData) return setNotice("Select a workspace first.");
    const name = window.prompt(
      "Code Genie repository name",
      project.repoName || "",
    );
    if (!name?.trim()) return;
    if (
      !window.confirm(
        "Save all current files to " +
          name.trim() +
          " on the Code Genie server? This replaces its previous snapshot. Exclude secrets first.",
      )
    )
      return;
    try {
      await api("/workspace", {
        action: "push",
        workspace: workspaceData,
        name: name.trim(),
        files: project.files,
        language,
      });
      update((p) => ({ ...p, repoName: name.trim() }));
      setNotice("Snapshot saved to " + name.trim());
    } catch (error) {
      setNotice(error.message);
    }
  }
  async function addRecord(field) {
    if (locked(field)) return;
    const value = draft.trim();
    if (!value) {
      setNotice("Enter a value first.");
      return;
    }
    if (field === "pulls") {
      try {
        await api("/workspace", {
          action: "pull",
          workspace: workspaceData,
          title: value,
        });
      } catch (error) {
        setNotice(error.message);
        return;
      }
    }
    update((p) => ({
      ...p,
      [field]: [
        {
          id: newId(),
          text: value,
          file: active,
          date: new Date().toLocaleString(),
          line: cursor.line,
        },
        ...(p[field] || []),
      ].slice(0, 50),
    }));
    setDraft("");
    setNotice("Saved locally.");
  }
  const activeFiles = isAuthenticated
    ? Object.keys(project.files)
    : guestRunLanguages.map((language) => guestWebNames[language]);
  const tabFiles = isAuthenticated
    ? project.tabs
    : guestRunLanguages
        .map((language) => guestWebNames[language])
        .filter(
          (path) =>
            path === active ||
            guestFiles[
              Object.keys(guestWebNames).find((l) => guestWebNames[l] === path)
            ],
        );
  const grouped = groupFiles(activeFiles);
  if (isAuthenticated)
    for (const dir of project.folders || []) grouped[dir] ||= [];
  const selected = !!active;
  function renderExplorerDirectory(dir = "", depth = 0) {
    const directFiles = activeFiles
      .filter((path) => {
        const parent = path.includes("/")
          ? path.slice(0, path.lastIndexOf("/"))
          : "";
        return parent === dir;
      })
      .sort();
    const childFolders = [
      ...new Set([...Object.keys(grouped), ...(project.folders || [])]),
    ]
      .filter((folder) => {
        if (!folder) return false;
        const parent = folder.includes("/")
          ? folder.slice(0, folder.lastIndexOf("/"))
          : "";
        return parent === dir;
      })
      .sort();
    return (
      <>
        {directFiles.map((path) => (
          <button
            key={path}
            className={`file-row ${active === path ? "selected-file" : ""}`}
            style={{ paddingLeft: 12 + depth * 14 }}
            onClick={() => openFile(path)}
            onContextMenu={(e) => {
              if (!isAuthenticated) return;
              e.preventDefault();
              setContextMenu({
                path,
                x: Math.min(e.clientX, window.innerWidth - 190),
                y: Math.min(e.clientY, window.innerHeight - 210),
              });
            }}
          >
            {depth > 0 && <span className="file-indent" />}
            <FileIcon file={path} />
            <span>{basename(path)}</span>
            {isAuthenticated && dirtyFiles.includes(path) && (
              <span className="lab-dirty-dot" title="Unsaved changes">
                ●
              </span>
            )}
          </button>
        ))}
        {childFolders.map((folder) => (
          <div key={folder}>
            <div
              className="folder-row"
              style={{ paddingLeft: 12 + depth * 14 }}
            >
              <button
                className="lab-folder-toggle"
                onClick={() =>
                  setCollapsedDirs((dirs) =>
                    dirs.includes(folder)
                      ? dirs.filter((item) => item !== folder)
                      : [...dirs, folder],
                  )
                }
                aria-expanded={!collapsedDirs.includes(folder)}
              >
                <span className="folder-icon">
                  {collapsedDirs.includes(folder) ? "▸" : "▾"}
                </span>{" "}
                {basename(folder)}
              </button>
              {isAuthenticated && (
                <span className="folder-row-actions">
                  <button
                    className="lab-icon-btn"
                    title={`New folder in ${folder}`}
                    onClick={() => newFolder(folder)}
                  >
                    <FolderPlus size={14} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                  </button>
                  <button
                    className="lab-icon-btn"
                    title={`New file in ${folder}`}
                    onClick={() => newFile(folder)}
                  >
                    <FilePlus size={14} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                  </button>
                </span>
              )}
            </div>
            {!collapsedDirs.includes(folder) &&
              renderExplorerDirectory(folder, depth + 1)}
          </div>
        ))}
      </>
    );
  }
  function stopRun() {
    if (!running && panel !== "Preview") return;
    runController.current?.abort();
    runController.current = null;
    setRunning(false);
    setPreview("");
    setPanel("Output");
    setOutput("Execution cancelled.");
  }
  async function goBack() {
    if (
      isAuthenticated &&
      !saved &&
      !project.autoSave &&
      !window.confirm("Leave without saving all workspace changes?")
    )
      return;
    clearTimeout(saveTimer.current);
    if (
      opened && !readOnly && project.autoSave &&
      !(await syncProject(project)) &&
      !window.confirm("Sync failed. Leave without saving these changes?")
    )
      return;
    if (opened && !project.autoSave) await queue.current;
    onBackToDashboard?.();
  }
  function showSearch() {
    if (!isAuthenticated) {
      locked("Search");
      return;
    }
    activity("Search");
  }
  async function clipboardAction(kind) {
    const el = editor.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    try {
      if (kind === "paste") {
        const text = await navigator.clipboard.readText();
        setCode(code.slice(0, start) + text + code.slice(end));
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(start + text.length, start + text.length);
        });
      } else {
        if (start === end) {
          setNotice("Select text first.");
          return;
        }
        await navigator.clipboard.writeText(code.slice(start, end));
        if (kind === "cut") {
          setCode(code.slice(0, start) + code.slice(end));
          requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start, start);
          });
        }
      }
    } catch {
      setNotice(
        "Clipboard permission denied. Use your keyboard shortcuts instead.",
      );
    }
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector(".code-lab").requestFullscreen();
    } catch {
      setNotice("Full screen is unavailable in this browser.");
    }
  }
  const item = (label, action, shortcut = "", disabled = false, checked) => ({
    label,
    action,
    shortcut,
    disabled,
    checked,
  });
  const menus = {
    File: [
      item("New File", () => newFile(), "Ctrl+Alt+N", !isAuthenticated),
      item("New Folder", newFolder, "", !isAuthenticated),
      null,
      item("Import Files / ZIP", () => importPicker(), "", !isAuthenticated),
      item("Open local folder", openLocalFolder, "", !isAuthenticated),
      item("Save to laptop folder", saveToLocalFolder, "", !isAuthenticated),
      item("Import Folder", () => importPicker(true), "", !isAuthenticated),
      null,
      item("Save", save, "Ctrl+S", !isAuthenticated || !selected),
      item("Save All", saveAll, "Ctrl+Alt+S", !isAuthenticated),
      item("Save As", saveAs, "Ctrl+Shift+S", !isAuthenticated || !selected),
      item(
        "Download File",
        () => downloadFile(),
        "",
        !isAuthenticated || !selected,
      ),
      item("Export Project (ZIP)", exportZip, "", !isAuthenticated),
      item("Export Workspace (JSON)", exportProject, "", !isAuthenticated),
      null,
      item("Auto Save", toggleAutoSave, "", !isAuthenticated, project.autoSave),
      item(
        "Close Editor",
        () => closeFile(active),
        "",
        !isAuthenticated || !selected,
      ),
    ],
    Edit: [
      item("Undo", undo, "Ctrl+Z", !selected),
      item("Redo", redo, "Ctrl+Y", !selected),
      null,
      item("Cut", () => clipboardAction("cut"), "Ctrl+X", !selected),
      item("Copy", () => clipboardAction("copy"), "Ctrl+C", !selected),
      item("Paste", () => clipboardAction("paste"), "Ctrl+V", !selected),
      null,
      item("Find / Replace", showSearch, "Ctrl+F", !isAuthenticated),
    ],
    View: [
      item(
        "Explorer",
        () => {
          setActiveTab("Explorer");
          setSidebar((v) => activeTab !== "Explorer" || !v);
        },
        "",
        false,
        sidebar && activeTab === "Explorer",
      ),
      item("Terminal", () => setPanel("Terminal"), "", !isAuthenticated),
      item("Output", () => setPanel("Output"), "", !isAuthenticated),
      item(
        "Preview",
        showPreview,
        "",
        running ||
          !selected ||
          (!isAuthenticated && !guestRunLanguages.includes(language)),
      ),
      item(
        "Code Review",
        () => setReviewVisible((v) => !v),
        "",
        false,
        reviewVisible,
      ),
      item("Full Screen", fullscreen),
    ],
    Run: [
      item(
        "Run Code",
        run,
        "F5",
        running ||
          !selected ||
          (!isAuthenticated && !guestRunLanguages.includes(language)),
      ),
      item("Stop Execution", stopRun, "", !running && panel !== "Preview"),
      item(
        "Generate documentation",
        async () => {
          if (
            !code.trim() ||
            !confirm("Send active file to Gemini and download Markdown?")
          )
            return;
          try {
            const r = await api("/docs", { code,teamScope });
            download(basename(active) + ".md", r.markdown);
          } catch (e) {
            setNotice(e.message);
          }
        },
        "",
        !isAuthenticated || !selected,
      ),
      item("Analyze Code", handleReview, "", reviewBusy || !selected),
    ],
    Terminal: [
      item("Open Terminal", () => setPanel("Terminal"), "", !isAuthenticated),
      item(
        "Clear Terminal",
        () => {
          setClearId((n) => n + 1);
          setPanel("Terminal");
        },
        "",
        !isAuthenticated,
      ),
      item("Close Terminal", () => setPanel(""), "", !panel),
    ],
    Help: [
      item("Keyboard Shortcuts", () => setHelp("shortcuts")),
      item("Documentation", () => setHelp("docs")),
      item("About Code Genie", () => setHelp("about")),
    ],
  };
  useEffect(() => {
    const keydown = (e) => {
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (mod && k === "s") {
        e.preventDefault();
        e.stopPropagation();
        if (!isAuthenticated) return;
        if (e.shiftKey) saveAs();
        else if (e.altKey) saveAll();
        else save();
      } else if (mod && e.altKey && k === "n") {
        e.preventDefault();
        newFile();
      } else if (e.key === "F5") {
        e.preventDefault();
        e.stopPropagation();
        run();
      }
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  });

  return (
    <div className="code-lab">
      <header className="vs-topbar">
        <div className="vs-brand">
          <img className="vs-logo" src={cglogo} alt="Code Genie Logo" />
          <span className="navbar-brand-name">
            <span className="brand-code">Code</span>
            <span className="brand-genie">Genie</span>
          </span>
        </div>
        <div className="vs-top-title">
          <button className="lab-action" onClick={goBack}>
            {opened?.shared?"← Team":isAuthenticated ? "← My files" : "← Home"}
          </button>
          <span>{opened?.name || "Code Lab"}{readOnly ? " · View only" : opened?.shared ? " · My branch" : ""}</span>
          <span className="top-separator">/</span>
          <span className="top-file">{active || "No file open"}</span>
        </div>
        <div className="vs-top-actions">
          <ThemeSwitcher theme={theme} setTheme={setTheme} />
          <span className="guest-status">
            <span className="status-dot" />
            {isAuthenticated ? user?.name || "Signed in" : "Guest workspace"}
          </span>
          {!isAuthenticated && (
            <button className="top-login" onClick={onLogin}>
              Sign in
            </button>
          )}
        </div>
      </header>
      <MenuBar menus={menus} />
      <input
        ref={importRef}
        type="file"
        multiple
        hidden
        onChange={importFiles}
      />
      <input
        ref={folderRef}
        type="file"
        multiple
        webkitdirectory=""
        hidden
        onChange={importFiles}
      />
      <main className="vs-workspace">
        <nav className="activity-bar" aria-label="Workspace activities">
          {[
            ["Explorer", Files],
            ["Search", Search],
            ["Source Control", GitBranch],
            ["Pull Requests", GitPullRequest],
            ["Team Collaboration", Users],
            ["Code Comments", MessageSquareCode],
            ["Review History", History],
            ["Settings", Settings],
          ].map(([name, Icon]) => (
            <button
              key={name}
              className={`activity-icon ${activeTab === name ? "active" : ""}`}
              title={name}
              aria-label={name}
              onClick={() => activity(name)}
            >
              <Icon size={21} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
              {name !== "Explorer" && !isAuthenticated && (
                <span className="lock-mini"><LockKeyhole size={10} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></span>
              )}
            </button>
          ))}
          <div className="activity-spacer" />
          <button
            className="activity-icon account-icon"
            title={isAuthenticated ? "Account" : "Sign in"}
            onClick={isAuthenticated ? () => setHelp("account") : onLogin}
          >
            {isAuthenticated ? <CircleUserRound size={22} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /> : <LogIn size={21} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />}
          </button>
        </nav>
        {sidebar && (
          <aside className="explorer-panel">
            <div className="explorer-heading">
              <span>{activeTab.toUpperCase()}</span>
              <button
                className="lab-icon-btn"
                title="Close sidebar"
                onClick={() => setSidebar(false)}
              >
                ×
              </button>
            </div>
            {activeTab === "Explorer" && (
              <>
                <div
                  className="project-heading"
                  onClick={() => setFolderOpen((v) => !v)}
                >
                  <span className="folder-icon">{folderOpen ? "▾" : "▸"}</span>
                  <b>
                    {isAuthenticated
                      ? user?.name || "My Workspace"
                      : "Guest Workspace"}
                  </b>
                  {isAuthenticated && (
                    <span className="project-create-actions">
                      <button
                        className="lab-icon-btn"
                        title="New folder"
                        onClick={(e) => {
                          e.stopPropagation();
                          newFolder();
                        }}
                      >
                        <FolderPlus size={14} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                      </button>
                      <button
                        className="lab-icon-btn"
                        title="New file"
                        onClick={(e) => {
                          e.stopPropagation();
                          newFile();
                        }}
                      >
                        <FilePlus size={14} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                      </button>
                    </span>
                  )}
                </div>
                {folderOpen && (
                  <div className="file-list">{renderExplorerDirectory()}</div>
                )}
                <div className="explorer-bottom">
                  <span>
                    {isAuthenticated ? "Local project" : "Guest scratch"}
                  </span>
                  {isAuthenticated && (
                    <>
                      <button onClick={openLocalFolder}>Open folder</button>
                      <button onClick={saveToLocalFolder}>
                        Save to folder
                      </button>
                      <button onClick={exportZip}>Export ZIP</button>
                      <button onClick={() => importPicker()}>
                        Import files / ZIP
                      </button>
                      <button onClick={() => importPicker(true)}>
                        Import folder
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
            {activeTab === "Search" && (
              <div className="lab-sidebar-content">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find"
                />
                <input
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace"
                />
                <button className="lab-action" onClick={replaceAll}>
                  Replace all
                </button>
                {searchResults.map((result) => (
                  <button
                    className="search-result"
                    key={result.path}
                    onClick={() => {
                      openFile(result.path);
                      requestAnimationFrame(() => {
                        const el = editor.current;
                        if (!el) return;
                        const index = el.value
                          .toLowerCase()
                          .indexOf(search.toLowerCase());
                        if (index >= 0) {
                          el.focus();
                          el.setSelectionRange(index, index + search.length);
                          el.scrollTop = Math.max(0, (result.line - 3) * 24);
                          el.dispatchEvent(new Event("scroll"));
                        }
                      });
                    }}
                  >
                    {result.path}
                    <span>Line {result.line}</span>
                  </button>
                ))}
              </div>
            )}
            {isAuthenticated &&
              ["Source Control", "Pull Requests"].includes(activeTab) && (
                <div className="lab-sidebar-content">
                  <GitPanel
                    key={activeTab}
                    project={project}
                    update={update}
                    section={activeTab}
                    reset={(files, github) => {
                      const active = Object.keys(files)[0];
                      directoryHandle.current = null;
                      localFileHandle.current = null;
                      histories.current = {};
                      setTerminalId((n) => n + 1);
                      setProject({
                        ...structuredClone(initialProject),
                        files,
                        github,
                        active,
                        tabs: [active],
                      });
                      setActiveTab("Explorer");
                    }}
                  />
                </div>
              )}
            {activeTab === "Source Control" && (
              <div className="lab-sidebar-content">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Commit message"
                />
                <button className="lab-action" onClick={commit}>
                  Commit snapshot
                </button>
                <button className="lab-action" onClick={pushSnapshot}>
                  Push to Code Genie
                </button>
                {project.commits.map((r) => (
                  <div className="lab-record" key={r.id}>
                    <b>{r.message}</b>
                    <small>{r.date}</small>
                    <button onClick={() => restoreCommit(r)}>Restore</button>
                  </div>
                ))}
              </div>
            )}
            {activeTab === "Team Collaboration" && (
              <div className="lab-sidebar-content">
                <p>Open your Dashboard → Team Members to create workspaces, invite teammates and manage access.</p>
                <p>Projects shared with you appear in My files → Shared with me. Save your branch, then submit a pull request in Team Members.</p>
                <button className="lab-action" onClick={onBackToDashboard}>Open Dashboard</button>
              </div>
            )}
            {activeTab === "Code Comments" && (
              <div className="lab-sidebar-content">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Comment on ${active || "a file"}`}
                />
                <button
                  className="lab-action"
                  onClick={() => addRecord("comments")}
                >
                  Add comment
                </button>
                {project.comments.map((r) => (
                  <div className="lab-record" key={r.id}>
                    <b>{r.text}</b>
                    <small>
                      {r.file}:{r.line} · {r.date}
                    </small>
                  </div>
                ))}
              </div>
            )}
            {activeTab === "Review History" && (
              <div className="lab-sidebar-content">
                {project.reviews.map((r) => (
                  <button
                    className="lab-record"
                    key={r.id}
                    onClick={() => {
                      setReview(r);
                      setReviewVisible(true);
                    }}
                  >
                    <b>{r.file}</b>
                    <small>{r.date}</small>
                  </button>
                ))}
              </div>
            )}
            {activeTab === "Settings" && (
              <div className="lab-sidebar-content">
                <label className="lab-check">
                  <input
                    type="checkbox"
                    checked={project.autoSave}
                    onChange={toggleAutoSave}
                  />{" "}
                  Auto Save
                </label>
                <label className="lab-check">
                  <input
                    type="checkbox"
                    checked={reviewVisible}
                    onChange={(e) => setReviewVisible(e.target.checked)}
                  />{" "}
                  Show review panel
                </label>
                <button className="lab-action" onClick={saveAll}>
                  Save All
                </button>
                <button className="lab-action" onClick={exportZip}>
                  Export ZIP
                </button>
                <button className="lab-action" onClick={exportProject}>
                  Export JSON
                </button>
                <button className="lab-action" onClick={() => importPicker()}>
                  Import files / ZIP
                </button>
                <button
                  className="lab-action"
                  onClick={() => importPicker(true)}
                >
                  Import folder
                </button>
              </div>
            )}
          </aside>
        )}
        <section className="editor-section">
          <div className="editor-tabs">
            {tabFiles.length ? (
              tabFiles.map((path) => (
                <div
                  className={`editor-tab ${active === path ? "active-tab" : ""}`}
                  key={path}
                >
                  <button className="tab-name" onClick={() => openFile(path)}>
                    <FileIcon file={path} />
                    <span>{basename(path)}</span>
                    {isAuthenticated && dirtyFiles.includes(path) && (
                      <span className="lab-dirty-dot" title="Unsaved changes">
                        ●
                      </span>
                    )}
                  </button>
                  {isAuthenticated && (
                    <button
                      className="lab-icon-btn tab-close"
                      title={`Close ${basename(path)}`}
                      onClick={() => closeFile(path)}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))
            ) : (
              <span className="editor-tab-placeholder">No open files</span>
            )}
            <div
              className="editor-tab-actions"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                className="lab-icon-btn"
                title="New file"
                onClick={newFile}
              >
                <Plus size={15} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
              </button>
              <button
                className="lab-icon-btn"
                title="Editor menu"
                onClick={() => setEditorMenu((v) => !v)}
              >
                <Ellipsis size={17} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
              </button>
              {editorMenu && (
                <div className="lab-menu editor-menu">
                  <button
                    onClick={() => {
                      undo();
                      setEditorMenu(false);
                    }}
                  >
                    Undo
                  </button>
                  <button
                    onClick={() => {
                      redo();
                      setEditorMenu(false);
                    }}
                  >
                    Redo
                  </button>
                  <button
                    onClick={() => {
                      save();
                      setEditorMenu(false);
                    }}
                  >
                    Save
                  </button>
                  <button
                    onClick={() => {
                      saveAll();
                      setEditorMenu(false);
                    }}
                  >
                    Save All
                  </button>
                  <button
                    onClick={() => {
                      saveAs();
                      setEditorMenu(false);
                    }}
                  >
                    Save As
                  </button>
                  <button
                    onClick={() => {
                      downloadFile();
                      setEditorMenu(false);
                    }}
                  >
                    Download File
                  </button>
                  <button
                    onClick={() => {
                      renameFile();
                      setEditorMenu(false);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      deleteFile();
                      setEditorMenu(false);
                    }}
                  >
                    Delete
                  </button>
                  <button
                    onClick={() => {
                      exportProject();
                      setEditorMenu(false);
                    }}
                  >
                    Export
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="editor-breadcrumb">
            <span>Code Genie</span>
            <span>›</span>
            <span>{active ? basename(active) : "No file"}</span>
            <span>›</span>
            <span>{language}</span>
          </div>
          <div className="code-toolbar">
            <div className="code-toolbar-left">
              <span
                className={`editor-live-dot ${!saved && isAuthenticated ? "is-dirty" : ""}`}
              />{" "}
              <span>
                {!isAuthenticated
                  ? "Guest scratch · not saved"
                  : saved || syncState === "Saving…" || syncState === "Sync failed"
                    ? syncState
                    : dirtyFiles.length
                      ? `${dirtyFiles.length} unsaved file(s)`
                      : "Unsaved workspace changes"}
              </span>
              {isAuthenticated && !readOnly && syncState === "Sync failed" && (
                <button className="lab-autosave" onClick={saveAll}>Retry save</button>
              )}
              {isAuthenticated && (
                <button className="lab-autosave" onClick={toggleAutoSave}>
                  Auto Save: {project.autoSave ? "On" : "Off"}
                </button>
              )}
            </div>
            <div className="code-toolbar-right">
              <select
                className="language-select"
                value={language}
                onChange={(e) => selectLanguage(e.target.value)}
              >
                {languages.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button
                className="lab-tool-btn"
                disabled={!histories.current[active]?.undo.length}
                onClick={undo}
              >
                Undo
              </button>
              <button
                className="lab-tool-btn"
                disabled={!histories.current[active]?.redo.length}
                onClick={redo}
              >
                Redo
              </button>
              <button
                className="lab-tool-btn"
                onClick={handleFormat}
                disabled={!isAuthenticated || formatting || !active}
                title={
                  isAuthenticated
                    ? "Format code"
                    : "Login to unlock code formatting"
                }
              >
                {formatting ? "Formatting..." : "Format"}
              </button>
              {isAuthenticated && !readOnly && ["JavaScript","Python","C","C++","Java"].includes(language) && (
                <button className="lab-tool-btn" onClick={()=>{
                  setPanel("Output");
                  requestAnimationFrame(()=>document.getElementById("cg-stdin")?.focus());
                }} title="Set input before starting the program">Input</button>
              )}
              {!readOnly && ["HTML","CSS"].includes(language) && (
                <button className="lab-tool-btn" title="Open in browser" aria-label="Open in browser"
                  disabled={running || !active} onClick={() => showPreview(true)}>
                  <ExternalLink size={15} style={{verticalAlign:"middle"}} /> Browser
                </button>
              )}
              <button
                className="run-review-btn"
                onClick={running ? stopRun : run}
                disabled={
                  !active ||
                  (!isAuthenticated && !guestRunLanguages.includes(language))
                }
              >
                {running ? "Stop" : <><Play size={14} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /> Run</>}
              </button>
              <button
                className="run-review-btn"
                onClick={handleReview}
                disabled={reviewBusy || !active}
              >
                Analyze
              </button>
            </div>
          </div>
          {active ? (
            <CodeEditor
              code={code}
              onChange={setCode}
              language={language}
              editorRef={editor}
              onCursor={setCursor}
              onSave={save}
              onRun={run}
              onFind={showSearch}
              onUndo={undo}
              onRedo={redo}
              autocompleteEnabled={isAuthenticated}
              fileKey={active}
              readOnly={readOnly}
            />
          ) : (
            <div className="empty-editor">
              <b>No file selected</b>
              <button className="run-review-btn" onClick={newFile}>
                Create a file
              </button>
            </div>
          )}
          <div
            className={
  "lab-terminal" +
  (terminalHeight < 235 ? " cg-compact-terminal" : "")
}
            style={{ height: terminalHeight, display: panel ? "flex" : "none" }}
          >
            <div
              className="terminal-resizer"
              role="separator"
              aria-orientation="horizontal"
              tabIndex={0}
              aria-label="Resize bottom panel"
              onPointerDown={startTerminalResize}
              onPointerMove={moveTerminalResize}
              onPointerUp={endTerminalResize}
              onPointerCancel={endTerminalResize}
              onKeyDown={terminalResizeKey}
            />
            {!isAuthenticated && (
  <BottomPanelHeader
    panel={panel}
    setPanel={setPanel}
    authenticated={false}
  />
)}
            {isAuthenticated && (
              <ProjectTerminal
                teamScope={teamScope}
              onGitHubPush={() => {
  setSidebar(true);
  setActiveTab("Source Control");
}}
                key={terminalId}
                active={active}
                onImport={(changes) => {
                  const files = { ...project.files, ...changes };
                  if (
                    Object.keys(files).some((path) =>
                      Object.keys(files).some((other) =>
                        other.startsWith(path + "/"),
                      ),
                    )
                  )
                    return setNotice("File and folder conflict.");
                  update((p) => ({ ...p, files }));
                  setNotice(
                    "Imported " + Object.keys(changes).length + " text files.",
                  );
                }}
                files={project.files}
                folders={project.folders}
                theme={theme}
                clearId={clearId}
                panel={panel}
setPanel={setPanel}
              />
            )}
            {panel === "Preview" && preview && !readOnly && (
              <div style={{display:"flex",gap:10,alignItems:"center",padding:"5px 10px",flexWrap:"wrap"}}>
                <button className="lab-tool-btn" onClick={() => externalPreview(preview)}>
                  <ExternalLink size={14} style={{verticalAlign:"middle"}} /> Open in browser
                </button>
                <button className="lab-tool-btn" title="Contains preview source. Only share with trusted people."
                  onClick={() => externalPreview(preview,true)}>Copy link</button>
                <small>Snapshot includes code · Run again after edits</small>
              </div>
            )}
            {panel === "Preview" ? (
              <div style={{display:"flex",flex:1,minHeight:0,minWidth:0}}>
              <iframe
                ref={webFrame}
                style={{minWidth:0,height:"100%"}}
                key={previewVersion}
                title="Code preview"
                sandbox="allow-scripts"
                srcDoc={captureConsole(preview)}
              />
              <pre aria-label="Console output" style={{flex:"0 0 34%",boxSizing:"border-box",overflow:"auto",padding:10,margin:0,whiteSpace:"pre-wrap",overflowWrap:"anywhere",borderLeft:"1px solid #5676"}}><strong>Output</strong>{"\n"}{webOutput}</pre>
              </div>
            ) : panel === "Terminal" && preview && webOutput ? (
              <pre style={{flex:"0 0 auto",maxHeight:"38%",overflow:"auto",margin:0,padding:8}}>{webOutput}</pre>
            ) : panel === "Output" ? (
              <>
                <pre>{(preview && webOutput) || output || "Run a file to see output."}</pre>
                {isAuthenticated && !preview && (
                  <label className="stdin-label">
                    Input
                    <textarea
                      id="cg-stdin"
                      maxLength={32000}
                      onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!running){e.preventDefault();run();}}}
                      value={stdin}
                      onChange={(e) => setStdin(e.target.value)}
                      rows={2}
                      placeholder="Input for next run · Ctrl+Enter to run"
                    />
                  </label>
                )}
              </>
            ) : null}
          </div>
          <div className="editor-statusbar">
            <span>{!isAuthenticated ? "○ Guest" : opened?.shared ? "● Team Workspace" : "● Personal Workspace"}</span>
            <div>
              <span>
                Ln {cursor.line}, Col {cursor.column}
              </span>
              <span className="status-divider">|</span>
              <span>{lineCount} lines</span>
              <span className="status-divider">|</span>
              <span>{language}</span>
            </div>
          </div>
        </section>
        {reviewVisible && (
          <aside className="ai-review-panel">
            <div className="ai-panel-heading">
              <div className="ai-panel-title">
                <span className="ai-panel-logo"><Sparkles size={17} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></span>
                <div>
                  <h3>Code Review</h3>
                  <p>{reviewBusy ? "Review in progress" : reviewError ? "Request failed" : review?.engine || "Ready to analyze"}</p>
                </div>
              </div>
              <button
                className="lab-icon-btn"
                onClick={() => setReviewVisible(false)}
                title="Close review"
              >
                ×
              </button>
            </div>
            <div className="ai-empty-state">
              {reviewBusy ? (
                <>
                  <h3>Analyzing code… {elapsed}s</h3>
                  <p>Checking for potential issues. You can keep editing.</p>
                </>
              ) : reviewError ? (
                <>
                  <h3>Review unavailable</h3>
                  <p>{reviewError}</p>
                  {reviewError==="Failed to fetch" && <p>Check that Code Genie is running on ports 4000 and 5173.</p>}
                  <button className="analyse-btn" onClick={handleReview}>
                    Try again
                  </button>
                </>
              ) : review ? (
                <div className="ai-results">
                  {review.warning && (
                    <p className="review-provider-warning">{review.warning}</p>
                  )}
                  {review.engine !== "Gemini AI" ? (
                    <>
                      <p style={{fontSize:13,lineHeight:1.5}}>No AI score. Local checks can miss logic errors.</p>
                      {review.warning && !/credentials/i.test(review.warning) &&
                        <button className="analyse-btn" onClick={handleReview}>Retry AI review</button>}
                    </>
                  ) : <div className="quality-score-card">
                    <div className="score-circle">
                      <strong>{review.score}</strong>
                    </div>
                    <div>
                      <strong>
                        {review.score >= 90
                          ? "Excellent"
                          : review.score >= 70
                            ? "Good"
                            : "Needs work"}
                      </strong>
                      <p>{review.summary}</p>
                    </div>
                  </div>}
                  {review.engine === "Gemini AI" && review.fixedCode && (
                    <details>
                      <summary>Preview fix</summary>
                      <p>Current file · {review.file}</p>
                      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:180,overflowY:"auto"}}>{review.source}</pre>
                      <p>Suggested version</p>
                      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:220,overflowY:"auto"}}>
                        {review.fixedCode}
                      </pre>
                      <button
                        className="analyse-btn"
                        onClick={() => {
                          if (
                            review.source === code &&
                            review.file === active &&
                            confirm("Replace " + active + " with this suggestion? Review it first. Undo can restore the previous code.")
                          ) {
                            setCode(review.fixedCode);
                            setNotice("Fix applied. Use Undo to restore the previous code.");
                          }
                          else if (
                            review.source !== code ||
                            review.file !== active
                          )
                            setNotice("Run a fresh review first.");
                        }}
                      >
                        Apply fix
                      </button>
                    </details>
                  )}
                  <h4 className="findings-title">Findings</h4>
                  {review.findings.map((finding, i) => (
                    <div
                      className={`finding-item finding-${finding.type}`}
                      key={i}
                    >
                      <div className="finding-heading">
                        <span>
                          {finding.type === "security"
                            ? <ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                            : finding.type === "warning"
                              ? <Bug size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />
                              : <CircleCheck size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} />}
                        </span>
                        {finding.title}
                      </div>
                      <p>
                        {finding.line ? "Line " + finding.line + " · " : ""}
                        {finding.detail}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="ai-empty-icon"><Sparkles size={29} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></div>
                  <h2>Ready to review</h2>
                  <p>
                    Analyze the active file for security and quality issues.
                  </p>
                  <div className="review-check-list">
                    <div>
                      <span className="check-security"><ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></span>Security
                    </div>
                    <div>
                      <span className="check-bug"><Bug size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></span>Potential bugs
                    </div>
                    <div>
                      <span className="check-quality"><CircleCheck size={16} strokeWidth={1.8} aria-hidden="true" style={{ verticalAlign: "middle" }} /></span>Code quality
                    </div>
                  </div>
                  <button className="analyse-btn" onClick={handleReview}>
                    Analyze code
                  </button>
                </>
              )}
            </div>
          </aside>
        )}
      </main>
      <footer className="vs-bottom-bar">
        <div>
          <button onClick={isAuthenticated ? goBack : onLogin}>
            {isAuthenticated ? "← My files" : "Sign in"}
          </button>
          <span className="bottom-separator">|</span>
          <button onClick={() => setSidebar((v) => !v)}>Explorer</button>
        </div>
        <div>
          <button
            onClick={() => setPanel("Terminal")}
            disabled={!isAuthenticated}
          >
            Terminal
          </button>
          <span className="bottom-separator">|</span>
          <span>{active ? "UTF-8 · Spaces: 2" : "UTF-8"}</span>
        </div>
      </footer>
      {contextMenu && (
        <div
          className="file-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {[
            ["Open", () => openFile(contextMenu.path)],
            ["Rename", () => renameFile(contextMenu.path)],
            ["Duplicate", () => duplicateFile(contextMenu.path)],
            ["Download", () => downloadFile(contextMenu.path)],
            ["Delete", () => deleteFile(contextMenu.path)],
          ].map(([label, fn]) => (
            <button
              key={label}
              onClick={() => {
                fn();
                setContextMenu(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {help && (
        <div className="lab-help-backdrop" onClick={() => setHelp("")}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Code Lab information"
            className="lab-help"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2>
                {help === "shortcuts"
                  ? "Keyboard shortcuts"
                  : help === "docs"
                    ? "Code Lab documentation"
                    : help === "account"
                      ? "Account"
                      : "About Code Genie"}
              </h2>
              <button onClick={() => setHelp("")} aria-label="Close">
                ×
              </button>
            </header>
            {help === "shortcuts" ? (
              <dl>
                {[
                  ["Save", "Ctrl+S"],
                  ["Save All", "Ctrl+Alt+S"],
                  ["Save As", "Ctrl+Shift+S"],
                  ["New File", "Ctrl+Alt+N"],
                  ["Find", "Ctrl+F"],
                  ["Undo / Redo", "Ctrl+Z / Ctrl+Y"],
                  ["Run", "F5"],
                ].map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
            ) : help === "docs" ? (
              <>
                <p>
                  File → Save writes to disk with permission. Save All stores
                  the workspace, and Auto Save persists changes after a short
                  delay.
                </p>
                <p>
                  Import text files, folders or ZIP archives. Download a file or
                  export a ZIP to keep a backup. ZIP import supports UTF-8 text
                  and common media assets.
                </p>
                <p>
                  Use Run for supported languages, Analyze for static review,
                  and Terminal for npm projects. Enter program input in Output
                  before running compiled programs. Connect GitHub in Source
                  Control. Manage invitations and shared projects from Dashboard → Team Members.
                </p>
              </>
            ) : help === "account" ? (
              <>
                <p>{user?.name || "Signed in"}</p>
                <p>{user?.email || ""}</p>
                <button className="lab-action" onClick={goBack}>
                  Back to dashboard
                </button>
              </>
            ) : (
              <p>
                Code Genie · Local developer workspace with code execution and
                Gemini or local code review. Personal projects sync with your
                Code Genie server.
              </p>
            )}
          </section>
        </div>
      )}
      {notice && (
        <div className="lab-toast">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} title="Dismiss">
            ×
          </button>
        </div>
      )}
    </div>
  );
}