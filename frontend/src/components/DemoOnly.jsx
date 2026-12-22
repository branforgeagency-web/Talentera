import React, { useEffect, useState } from "react";

let asked = null; // one request per page load, shared by every login page
export const demoOn = () => {
  if (!asked) asked = fetch("/api/public/features").then((r) => (r.ok ? r.json() : {})).then((d) => d.demoLogin === true).catch(() => { asked = null; return false; });
  return asked;
};

/** Shows the demo-login buttons only where the server allows demo logins (on while testing, off in production). */
export default function DemoOnly({ children }) {
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; demoOn().then((v) => live && setOn(v)); return () => { live = false; }; }, []);
  return on ? <>{children}</> : null;
}
