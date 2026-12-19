import { useEffect } from "react";

/**
 * Adds a staggered reveal-on-scroll animation to existing landing-page
 * blocks WITHOUT editing their components: elements are found by class
 * name, tagged with `cg-reveal`, and get `cg-in` once they scroll into view.
 * Re-scans (cheaply) when React swaps pages.
 */
const SELECTOR = [
  ".section-heading",
  ".why-section-heading",
  ".feature-card",
  ".step-card",
  ".why-footer",
  ".cta-content",
  ".hero-info",
].join(",");

export default function useScrollReveal() {
  useEffect(() => {
    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const seen = new WeakSet();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("cg-in");
          io.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );

    const scan = () => {
      document.querySelectorAll(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const siblings = el.parentElement ? Array.from(el.parentElement.children) : [el];
        el.style.setProperty("--cg-delay", `${Math.min(siblings.indexOf(el), 6) * 70}ms`);
        el.classList.add("cg-reveal");
        io.observe(el);
      });
    };

    scan();
    const mo = new MutationObserver(() => scan());
    mo.observe(document.getElementById("root") || document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, []);
}
