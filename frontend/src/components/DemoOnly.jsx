import React, { useEffect, useState } from "react";

let asked = null; // one request per page load, shared by every login page
const features = () => {
  if (!asked) asked = fetch("/api/public/features").then((r) => (r.ok ? r.json() : {})).catch(() => { asked = null; return {}; });
  return asked;
};
const demoOn = () => features().then((f) => f.demoLogin === true);
/** True where the server lets people register without the email OTP (development only). */
export const otpOptional = () => features().then((f) => f.otpOptional === true);

/** Shows the demo-login buttons only where the server allows demo logins (on until DEMO_LOGIN=false is set there). */
export default function DemoOnly({ children }) {
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; demoOn().then((v) => live && setOn(v)); return () => { live = false; }; }, []);
  return on ? <>{children}</> : null;
}
