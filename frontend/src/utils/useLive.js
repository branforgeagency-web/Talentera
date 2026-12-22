import { useEffect, useRef } from "react";

/** Keeps a dashboard up to date: runs `refresh` every `ms` while the page is visible, and at once when the person comes back to it. */
export default function useLive(refresh, { ms = 30000, on = true } = {}) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!on) return undefined;
    let last = Date.now();
    const run = () => { if (document.visibilityState === "visible") { last = Date.now(); latest.current(); } };
    const back = () => { if (Date.now() - last > 5000) run(); }; // focus and visibilitychange fire together
    const id = setInterval(run, ms);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(id); window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [ms, on]);
}
