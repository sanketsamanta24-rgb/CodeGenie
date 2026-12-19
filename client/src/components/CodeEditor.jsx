import { useRef, useLayoutEffect, useEffect, useState, useId } from "react";
import { formatCode } from "../utils/formatter";

const diagnosticLanguages = new Set([
  "JavaScript",
  "React JSX",
  "HTML",
  "CSS",
  "JSON",
]);
const diagnosticLimit = 50000;

function syntaxIssue(error, code) {
  const loc = error?.loc?.start || error?.loc || error;
  const line = Number(loc?.line);
  const column = Number(loc?.column);
  if (!Number.isInteger(line) || line < 1 || line > code.split("\n").length)
    return null;
  return {
    line,
    column:
      Number.isInteger(column) && column >= 0 ? Math.max(1, column) : null,
    message: String(error?.message || "Syntax error").split("\n")[0],
  };
}

// Textarea keeps native accessibility, selection, clipboard and IME support. The paint layer is decorative.
const pattern =
  /(\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|class|new|import|export|from|default|async|await|try|catch|throw|public|private|static|void|int|float|double|char|bool|boolean|def|print|include|using|namespace|switch|case|break|continue|true|false|null|None|True|False|struct|interface|package|extends|implements)\b|\b\d+(?:\.\d+)?\b|<\/?[A-Za-z][\w-]*)/g;
function highlight(code) {
  return code.split(pattern).map((s, i) => {
    if (i % 2 === 0) return s;
    const type = /^(\/\/|\/\*|<!--|#)/.test(s)
      ? "comment"
      : /^["'`]/.test(s)
        ? "string"
        : /^\d/.test(s)
          ? "number"
          : s.startsWith("<")
            ? "tag"
            : "keyword";
    return (
      <span key={i} className={"syntax-" + type}>
        {s}
      </span>
    );
  });
}
// Local keyword and identifier completion; no network or AI calls.
const completionWords = {
  JavaScript:
    "const let var function return if else for while class new import export default async await try catch throw switch case break continue console log document window fetch Promise Array Object JSON setTimeout setInterval true false null undefined".split(
      " ",
    ),
  "React JSX":
    "const let function return import export default async await className useState useEffect useRef useMemo useCallback useContext useReducer React Fragment onClick onChange props children console log div span button input section header main".split(
      " ",
    ),
  Python:
    "def class import from as return if elif else for while in range print len list dict str int float bool True False None try except finally with pass break continue lambda self".split(
      " ",
    ),
  Java: "public private protected static final void int double float boolean char String class interface extends implements new return if else for while try catch System println main package import".split(
    " ",
  ),
  C: "include define int char float double void struct typedef const static return if else for while switch case break continue printf scanf malloc free sizeof NULL".split(
    " ",
  ),
  "C++":
    "include define int char float double void class public private protected namespace using std string vector cout cin endl return if else for while new delete nullptr auto const".split(
      " ",
    ),
  HTML: "html head body title meta link script style div span section article header footer main nav button input form label img a ul li table tr td class id href src type placeholder".split(
    " ",
  ),
  CSS: "display flex grid position relative absolute margin padding width height color background background-color border border-radius font-size font-family font-weight justify-content align-items gap overflow opacity transition transform box-shadow".split(
    " ",
  ),
  JSON: ["true", "false", "null"],
};

function getCompletions(value, position, language, manual = false) {
  const words = completionWords[language];
  if (!words) return null;
  const token =
    language === "CSS" || language === "HTML" ? /[\w-]+$/ : /[A-Za-z_$][\w$]*$/;
  const prefix = value.slice(0, position).match(token)?.[0] || "";
  if (!manual && prefix.length < 2) return null;
  const identifiers =
    language === "HTML" || language === "CSS" || language === "JSON"
      ? []
      : value.slice(0, 100000).match(/[A-Za-z_$][\w$]*/g) || [];
  const options = [...new Set([...words, ...identifiers])]
    .filter(
      (word) =>
        word !== prefix && word.toLowerCase().startsWith(prefix.toLowerCase()),
    )
    .slice(0, 8);
  if (!options.length) return null;
  // Replace the rest of the current token as well, if editing inside a word.
  const suffix =
    value
      .slice(position)
      .match(
        language === "CSS" || language === "HTML" ? /^[\w-]+/ : /^[\w$]+/,
      )?.[0] || "";
  return {
    value,
    start: position - prefix.length,
    end: position + suffix.length,
    position,
    options,
    index: 0,
  };
}

export default function CodeEditor({
  code,
  onChange,
  language,
  editorRef,
  onCursor,
  onSave,
  onRun,
  onFind,
  onUndo,
  onRedo,
  autocompleteEnabled = false,
  fileKey = "",
  readOnly = false,
}) {
  const paint = useRef(),
    numbers = useRef();
  const [suggestion, setSuggestion] = useState(null);
  const [diagnostic, setDiagnostic] = useState(null);
  const canCheck = autocompleteEnabled && diagnosticLanguages.has(language);
  const checkable = canCheck && code.length <= diagnosticLimit && !!code.trim();
  const currentDiagnostic =
    checkable &&
    diagnostic?.code === code &&
    diagnostic?.language === language &&
    diagnostic?.fileKey === fileKey
      ? diagnostic
      : null;
  const issue = currentDiagnostic?.issue;
  const diagnosticId = useId();
  useEffect(() => {
    if (!checkable) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        // Parse via the existing Prettier formatter; discard the formatted result.
        await formatCode(code, language);
        if (!cancelled)
          setDiagnostic({ code, language, fileKey, status: "clean" });
      } catch (error) {
        if (cancelled) return;
        const problem = syntaxIssue(error, code);
        setDiagnostic({
          code,
          language,
          fileKey,
          status: problem ? "error" : "unavailable",
          issue: problem,
        });
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [checkable, code, language, fileKey]);
  const diagnosticText = !canCheck
    ? ""
    : code.length > diagnosticLimit
      ? "Live syntax check paused for large files."
      : !code.trim()
        ? "Ready to check syntax."
        : !currentDiagnostic
          ? "Checking syntax…"
          : issue
            ? `Line ${issue.line}${issue.column ? ", column " + issue.column : ""}: ${issue.message}`
            : currentDiagnostic.status === "clean"
              ? "No syntax errors detected by the formatter."
              : "Syntax check unavailable.";
  const suggestionId = useId();
  const suggestionList = useRef(null);
  const open =
    autocompleteEnabled && suggestion?.value === code ? suggestion : null;
  useLayoutEffect(() => {
    setSuggestion(null);
  }, [fileKey, language, autocompleteEnabled]);
  useLayoutEffect(() => {
    const list = suggestionList.current;
    const row = list?.querySelector(".selected");
    if (!row) return;
    const a = row.offsetTop,
      b = a + row.offsetHeight;
    if (a < list.scrollTop) list.scrollTop = a;
    else if (b > list.scrollTop + list.clientHeight)
      list.scrollTop = b - list.clientHeight;
  }, [open?.index]);
  function suggest(value, position, manual = false) {
    setSuggestion(
      autocompleteEnabled
        ? getCompletions(value, position, language, manual)
        : null,
    );
  }
  function acceptSuggestion(word) {
    const el = editorRef.current;
    if (
      !open ||
      !el ||
      el.selectionStart !== open.position ||
      el.selectionEnd !== open.position
    ) {
      setSuggestion(null);
      return;
    }
    setSuggestion(null);
    replace(word, open.start, open.end);
  }

  const scroll = () => {
    const e = editorRef.current;
    if (e && paint.current && numbers.current) {
      paint.current.scrollTop = e.scrollTop;
      paint.current.scrollLeft = e.scrollLeft;
      numbers.current.scrollTop = e.scrollTop;
    }
  };
  useLayoutEffect(scroll, [code, language]);
  function cursor() {
    const e = editorRef.current;
    if (!e) return;
    const rows = e.value.slice(0, e.selectionStart).split("\n");
    onCursor({ line: rows.length, column: rows.at(-1).length + 1 });
  }
  function replace(text, start, end, position = start + text.length) {
    const e = editorRef.current;
    onChange(code.slice(0, start) + text + code.slice(end));
    requestAnimationFrame(() => {
      e.setSelectionRange(position, position);
      cursor();
    });
  }
  function key(e) {
    const el = e.currentTarget,
      s = el.selectionStart,
      t = el.selectionEnd,
      mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase();
    if (e.nativeEvent?.isComposing || e.keyCode === 229) {
      setSuggestion(null);
      return;
    }
    if (autocompleteEnabled && mod && (e.code === "Space" || e.key === " ")) {
      e.preventDefault();
      if (s === t) suggest(code, s, true);
      else setSuggestion(null);
      return;
    }
    if (open && s === t && s === open.position && !mod && !e.altKey) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setSuggestion({
          ...open,
          index:
            (open.index + step + open.options.length) % open.options.length,
        });
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        e.preventDefault();
        acceptSuggestion(open.options[open.index]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSuggestion(null);
        return;
      }
    }
    if (
      mod ||
      [
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
        "PageUp",
        "PageDown",
        "Tab",
        "Enter",
        "Escape",
      ].includes(e.key)
    )
      setSuggestion(null);
    if (mod && ["s", "f", "z", "y"].includes(k)) {
      if (k === "s" && onSave) {
        e.preventDefault();
        onSave();
      }
      if (k === "f" && onFind) {
        e.preventDefault();
        onFind();
      }
      if (k === "z") {
        e.preventDefault();
        (e.shiftKey ? onRedo : onUndo)?.();
      }
      if (k === "y") {
        e.preventDefault();
        onRedo?.();
      }
      return;
    }
    if ((e.key === "F5" || (mod && e.key === "Enter")) && onRun) {
      e.preventDefault();
      onRun();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        const start = code.lastIndexOf("\n", s - 1) + 1;
        const n = code.slice(start).match(/^ {1,2}/)?.[0].length || 0;
        if (n) replace("", start, start + n, Math.max(start, s - n));
      } else replace("  ", s, t);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const line = code.slice(code.lastIndexOf("\n", s - 1) + 1, s),
        indent = line.match(/^\s*/)?.[0] || "";
      replace("\n" + indent + (/[{:[]\s*$/.test(line) ? "  " : ""), s, t);
      return;
    }
    const pairs = {
      "(": ")",
      "[": "]",
      "{": "}",
      '"': '"',
      "'": "'",
      "`": "`",
    };
    if (pairs[e.key] && !mod && !e.altKey) {
      if (s === t && code[s] === e.key && ['"', "'", "`"].includes(e.key)) {
        e.preventDefault();
        el.setSelectionRange(s + 1, s + 1);
        return;
      }
      e.preventDefault();
      replace(
        e.key + code.slice(s, t) + pairs[e.key],
        s,
        t,
        t === s ? s + 1 : t + 2,
      );
    }
  }
  return (
    <div className="cg-editor-with-diagnostics">
      <div className="code-editor-area painted-editor">
        <div className="line-number-column" ref={numbers} aria-hidden="true">
          {code.split("\n").map((_, i) => (
            <div
              key={i}
              className={issue?.line === i + 1 ? "cg-error-line" : undefined}
              title={issue?.line === i + 1 ? issue.message : undefined}
            >
              {i + 1}
            </div>
          ))}
        </div>
        <div className="editor-surface">
          <pre className="syntax-paint" ref={paint} aria-hidden="true">
            {highlight(code)}
            {"\n"}
          </pre>
          <textarea
            ref={editorRef}
            className="code-input"
            aria-label="Code editor"
            aria-describedby={canCheck ? diagnosticId : undefined}
            value={code}
            readOnly={readOnly}
            aria-readonly={readOnly}
            onChange={(e) => {
              onChange(e.target.value);
              cursor();
              if (
                !e.nativeEvent?.isComposing &&
                e.target.selectionStart === e.target.selectionEnd
              )
                suggest(e.target.value, e.target.selectionStart);
              else setSuggestion(null);
            }}
            onScroll={scroll}
            onClick={() => {
              setSuggestion(null);
              cursor();
            }}
            onBlur={() => setSuggestion(null)}
            onCompositionStart={() => setSuggestion(null)}
            aria-controls={open ? suggestionId : undefined}
            onKeyUp={cursor}
            onSelect={cursor}
            onKeyDown={key}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            wrap="off"
            placeholder="Start writing your code here..."
          />
          {open && (
            <div
              className="cg-completions"
              ref={suggestionList}
              id={suggestionId}
              role="listbox"
              aria-label="Code suggestions"
            >
              <div className="cg-completions-heading">
                Suggestions · ↑ ↓ · Enter / Tab
              </div>
              {open.options.map((word, index) => (
                <div
                  key={word}
                  role="option"
                  aria-selected={index === open.index}
                  className={
                    index === open.index
                      ? "cg-completion selected"
                      : "cg-completion"
                  }
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => acceptSuggestion(word)}
                >
                  {word}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {canCheck && (
        <div
          id={diagnosticId}
          role="status"
          className={`cg-diagnostic-status${issue ? " has-error" : ""}`}
          title={diagnosticText}
        >
          {diagnosticText}
        </div>
      )}
    </div>
  );
}
