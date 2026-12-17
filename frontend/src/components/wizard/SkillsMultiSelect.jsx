import React, { useEffect, useMemo, useRef, useState } from "react";
import { parseSkillList } from "../../utils/resumeSkills.js";

/**
 * Searchable multi-select dropdown for Technical & Soft Skills.
 * Reads/writes a comma-separated string so existing Stage 2 / Stage 7 data stays compatible.
 */
export default function SkillsMultiSelect({
  value = "",
  onChange,
  options = [],
  placeholder = "Select skills from dropdown...",
  searchPlaceholder = "Search skills...",
  allowCustom = true,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [customInput, setCustomInput] = useState("");
  const wrapRef = useRef(null);

  const selected = useMemo(() => parseSkillList(value), [value]);
  const selectedLower = useMemo(
    () => new Set(selected.map((s) => s.toLowerCase())),
    [selected]
  );

  // Combine predefined domain options with any custom skills already saved on the profile
  const allOptions = useMemo(() => {
    const merged = [...options];
    const seen = new Set(options.map((o) => o.toLowerCase()));
    for (const s of selected) {
      if (!seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        merged.push(s);
      }
    }
    return merged;
  }, [options, selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const emit = (nextList) => {
    if (onChange) onChange(nextList.join(", "));
  };

  const toggleSkill = (skill) => {
    const exists = selectedLower.has(skill.toLowerCase());
    if (exists) {
      emit(selected.filter((s) => s.toLowerCase() !== skill.toLowerCase()));
    } else {
      emit([...selected, skill].slice(0, 20));
    }
  };

  const removeSkill = (skill, e) => {
    if (e) e.stopPropagation();
    emit(selected.filter((s) => s.toLowerCase() !== skill.toLowerCase()));
  };

  const addCustomSkill = () => {
    const clean = customInput.replace(/[,;\n]/g, " ").trim();
    if (!clean) return;
    if (!selectedLower.has(clean.toLowerCase())) {
      emit([...selected, clean].slice(0, 20));
    }
    setCustomInput("");
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        style={{
          width: "100%",
          minHeight: 42,
          padding: "8px 12px",
          borderRadius: 10,
          border: open ? "1.5px solid #E5A82E" : "1.5px solid #CBD5E1",
          background: "#FFFFFF",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          textAlign: "left",
          cursor: "pointer",
          boxSizing: "border-box",
          boxShadow: open ? "0 0 0 3px rgba(229, 168, 46, 0.16)" : "none",
        }}
      >
        <span
          style={{
            fontSize: 13,
            color: selected.length > 0 ? "#0F172A" : "#64748B",
            fontWeight: selected.length > 0 ? 600 : 400,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {selected.length > 0
            ? `${selected.length} skill${selected.length === 1 ? "" : "s"} selected`
            : placeholder}
        </span>
        <i
          className={`fa-solid fa-chevron-${open ? "up" : "down"}`}
          style={{ fontSize: 11, color: "#64748B", flexShrink: 0 }}
        />
      </button>

      {selected.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {selected.map((sk) => (
            <span
              key={sk}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "#F1F5F9",
                border: "1px solid #CBD5E1",
                color: "#0A1F3D",
                fontSize: 12,
                fontWeight: 600,
                padding: "4px 9px",
                borderRadius: 999,
              }}
            >
              <span>{sk}</span>
              <button
                type="button"
                onClick={(e) => removeSkill(sk, e)}
                aria-label={`Remove ${sk}`}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "#64748B",
                  fontSize: 13,
                  lineHeight: 1,
                }}
              >
                &times;
              </button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div
          style={{
            position: "absolute",
            top: 46,
            left: 0,
            right: 0,
            zIndex: 400,
            background: "#FFFFFF",
            border: "1px solid #CBD5E1",
            borderRadius: 12,
            boxShadow: "0 14px 32px rgba(15, 23, 42, 0.16)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "8px 10px",
              borderBottom: "1px solid #E2E8F0",
              background: "#F8FAFC",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              style={{
                flex: 1,
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid #CBD5E1",
                fontSize: 12.5,
                outline: "none",
                background: "#FFFFFF",
              }}
            />
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => emit([])}
                style={{
                  background: "none",
                  border: "none",
                  color: "#B91C1C",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                Clear ({selected.length})
              </button>
            )}
          </div>

          <div style={{ maxHeight: 230, overflowY: "auto", padding: "6px" }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: "14px 10px", textAlign: "center", fontSize: 12, color: "#64748B" }}>
                No matching skills found.
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedLower.has(opt.toLowerCase());
                return (
                  <label
                    key={opt}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      padding: "7px 10px",
                      borderRadius: 8,
                      cursor: "pointer",
                      fontSize: 13,
                      fontWeight: checked ? 700 : 500,
                      color: checked ? "#0A1F3D" : "#334155",
                      background: checked ? "#FEF9E7" : "transparent",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSkill(opt)}
                      style={{ width: 15, height: 15, accentColor: "#0A1F3D", cursor: "pointer" }}
                    />
                    <span style={{ flex: 1 }}>{opt}</span>
                  </label>
                );
              })
            )}
          </div>

          {allowCustom && (
            <div
              style={{
                padding: "8px 10px",
                borderTop: "1px solid #E2E8F0",
                background: "#F8FAFC",
                display: "flex",
                gap: 6,
                alignItems: "center",
              }}
            >
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomSkill();
                  }
                }}
                placeholder="Other skill (optional)..."
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: "1px solid #CBD5E1",
                  fontSize: 12,
                  background: "#FFFFFF",
                }}
              />
              <button
                type="button"
                onClick={addCustomSkill}
                disabled={!customInput.trim()}
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: "none",
                  background: customInput.trim() ? "#0A1F3D" : "#CBD5E1",
                  color: "#FFFFFF",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: customInput.trim() ? "pointer" : "default",
                }}
              >
                Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
