import React from "react";

// Catches a crash in any screen so the user sees a way out instead of a blank white page.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Screen crashed:", error, info && info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <div style={{ maxWidth: 460, background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 28, textAlign: "center", boxShadow: "0 8px 24px rgba(15,23,42,.08)" }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 20, fontWeight: 800, color: "#0B2447" }}>Something went wrong on this page</h2>
          <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "#475569", lineHeight: 1.5 }}>Your data is safe. Reload the page, or go back and try again. If it keeps happening, please tell the Talentera team.</p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            <button type="button" onClick={() => window.location.reload()} style={{ border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 800, background: "#F5B41A", color: "#0A1F3D", cursor: "pointer" }}>Reload</button>
            <button type="button" onClick={() => { this.setState({ error: null }); window.history.back(); }} style={{ border: "1px solid #CBD5E1", borderRadius: 10, padding: "10px 18px", fontWeight: 700, background: "#fff", color: "#0B2447", cursor: "pointer" }}>Go back</button>
          </div>
        </div>
      </div>
    );
  }
}
