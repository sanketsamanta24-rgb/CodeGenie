import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, X, MonitorDown } from "lucide-react";
import "./PWAControls.css";

export default function PWAControls() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
  const [registration, setRegistration] = useState(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const applyingUpdate = useRef(false);

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
      setInstallHelp(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js")
        .then((reg) => {
          setRegistration(reg);
          if (reg.waiting && navigator.serviceWorker.controller) {
            setUpdateReady(true);
          }
          reg.addEventListener("updatefound", () => {
            const worker = reg.installing;
            if (!worker) return;
            worker.addEventListener("statechange", () => {
              if (worker.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateReady(true);
                setDismissed(false);
              }
            });
          });
          // Check for a newly deployed version whenever the app is opened.
          reg.update().catch(() => {});
          // Re-check periodically while the app remains open.
          const updateTimer = window.setInterval(() => {
            reg.update().catch(() => {});
          }, 60 * 60 * 1000);
          reg.__codeGenieUpdateTimer = updateTimer;
        })
        .catch((error) => console.error("Code Genie service worker registration failed:", error));
    }

    const onControllerChange = () => {
      if (applyingUpdate.current) window.location.reload();
    };
    navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) {
      setInstallHelp(true);
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const applyUpdate = () => {
    const waitingWorker = registration?.waiting;
    if (waitingWorker) {
      applyingUpdate.current = true;
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    }
  };

  return (
    <>
      {!installed && (
        <div className="pwa-install-card" role="region" aria-label="Install Code Genie">
          <div className="pwa-install-icon"><MonitorDown size={19} /></div>
          <div className="pwa-install-copy">
            <strong>Get Code Genie for Desktop</strong>
            <span>Install the app for a dedicated workspace.</span>
          </div>
          <button className="pwa-install-button" onClick={installApp}>
            <Download size={15} /> Install
          </button>
          {installHelp && (
            <div className="pwa-install-help">
              In Chrome or Edge, open the browser menu and choose
              <b> Install Code Genie</b> or <b>Apps → Install this site as an app</b>.
              <button aria-label="Close install help" onClick={() => setInstallHelp(false)}><X size={14} /></button>
            </div>
          )}
        </div>
      )}

      {installed && (
        <div className="pwa-installed-label">
          <span className="pwa-live-dot" /> Desktop app
        </div>
      )}

      {updateReady && !dismissed && (
        <div className="pwa-update-card" role="status" aria-live="polite">
          <div className="pwa-update-copy">
            <strong>Code Genie update available</strong>
            <span>A newer version is ready. Save your work before updating.</span>
          </div>
          <button className="pwa-update-button" onClick={applyUpdate}>
            <RefreshCw size={15} /> Update now
          </button>
          <button className="pwa-dismiss-button" aria-label="Dismiss update notice" onClick={() => setDismissed(true)}>
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
}
