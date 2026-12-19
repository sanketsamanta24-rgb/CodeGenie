import { useEffect, useRef, useState } from "react";
import { Monitor, Sun, Moon } from "lucide-react";
import "./ThemeSwitcher.css";

const choices = [
  {
    id: "default",
    label: "Default",
    icon: Monitor
  },
  {
    id: "light",
    label: "Light Mode",
    icon: Sun
  },
  {
    id: "dark",
    label: "Dark Mode",
    icon: Moon
  }
];

export default function ThemeSwitcher({ theme, setTheme }) {

  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const selected =
    choices.find((c) => c.id === theme) || choices[0];

  const SelectedIcon = selected.icon;

  useEffect(() => {

    const outside = (e) => {
      if (!ref.current?.contains(e.target)) {
        setOpen(false);
      }
    };

    const key = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);

    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };

  }, []);

  return (
    <div
      ref={ref}
      className={`theme-switcher theme-menu ${
        open ? "is-open" : ""
      }`}
    >

      {/* CURRENT THEME */}

      <button
        type="button"
        className="active theme-trigger"
        aria-label={`Theme: ${selected.label}`}
        aria-expanded={open}
        title={selected.label}
        onClick={() => setOpen(!open)}
      >
        <span key={theme} className="theme-symbol">
          <SelectedIcon size={18} strokeWidth={1.75} />
        </span>
      </button>

      {/* THEME OPTIONS */}

      <div
        className="theme-choices"
        inert={!open ? true : undefined}
        aria-hidden={!open}
      >

        {choices.map((c) => {

          const Icon = c.icon;

          return (
            <button
              type="button"
              key={c.id}
              title={c.label}
              aria-label={c.label}
              aria-pressed={theme === c.id}
              className={theme === c.id ? "active" : ""}
              onClick={() => {
                setTheme(c.id);
                setOpen(false);
              }}
            >
              <span>
                <Icon size={18} strokeWidth={1.75} />
              </span>
            </button>
          );

        })}

      </div>

    </div>
  );
}