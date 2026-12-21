import React, { useEffect } from "react";

/**
 * Phone-sized navigation helpers for the portals that have a left sidebar (Academy, College).
 * The sidebar stays exactly as it is on a computer; on a phone it slides in from the left when the menu
 * button is pressed. The matching styles are in styles/mobile.css (.mnav-*).
 */
export function MobileNavButton({ open, setOpen, label = "Open menu" }) {
  return (
    <button
      type="button"
      className="mnav-burger"
      aria-label={open ? "Close menu" : label}
      aria-expanded={!!open}
      onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
      </svg>
    </button>
  );
}

export function MobileNavBackdrop({ setOpen }) {
  return <div className="mnav-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />;
}

/** Closes the drawer on Escape and when the window grows back to desktop size. */
export function useCloseOnDesktop(open, setOpen) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const onResize = () => { if (window.innerWidth > 900) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); };
  }, [open, setOpen]);
}
