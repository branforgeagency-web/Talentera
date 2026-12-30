import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";
import EditableNameList from "./EditableNameList.jsx";
import AddressListField from "./AddressListField.jsx";
import CityMultiSelect from "./CityMultiSelect.jsx";
import RubricField from "./RubricField.jsx";
import DeptGroupField from "./DeptGroupField.jsx";
import ProjectsField from "./ProjectsField.jsx";
import SignatureListField, { signaturesOf } from "./SignatureListField.jsx";
import { indiaSizeOptions, indiaSizeProblem, indiaSizeValue } from "../../utils/companySize.js";
import { multiHasOther, multiOtherText, multiToggleOther, multiSetOther } from "../../utils/otherOption.js";

import Icon from "../Icon.jsx";
// Option renamed after some companies had saved it
const RENAMED = { "Medical Coding (CPC)": "Medical Coding" };
const withNewNames = (list) => [...new Set(list.map((v) => RENAMED[v] || v))];

const TAG_LABEL = { must: "MUST", opt: "OPT", cond: "COND" };

const VALIDATORS = {
  gstin: { re: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, msg: "Enter a valid GSTIN (e.g. 33AAAAA0000A1Z5)." },
  pan: { re: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, msg: "Enter a valid 10-character PAN (e.g. AAAAA0000A)." },
  email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, msg: "Enter a valid email address." },
  url: { re: /^https?:\/\/.+/, msg: "URL must start with http:// or https://" },
  phone: { re: /^\d{10}$/, msg: "Enter a valid 10-digit mobile number." },
  year: { re: /^(18|19|20)\d{2}$/, msg: "Enter a valid 4-digit year (e.g. 2012)." },
};

function badgeStyle(tag) {
  if (tag === "must") return { background: "#FEE2E2", color: "#DC2626" };
  if (tag === "cond") return { background: "var(--t-line, #E2E8F0)", color: "#475569" };
  return { background: "#FEF3C7", color: "#D97706" };
}

const MANUAL_ENTRY_PREFIX = "Manual Entry: ";
const OTHER_PREFIX = "Other: ";
function isManualEntrySelected(val, trigger = "Manual Entry") {
  return val === trigger || (typeof val === "string" && (val.startsWith(MANUAL_ENTRY_PREFIX) || val.startsWith(OTHER_PREFIX)));
}
function manualEntryDesignation(val) {
  if (typeof val !== "string") return "";
  if (val.startsWith(MANUAL_ENTRY_PREFIX)) return val.slice(MANUAL_ENTRY_PREFIX.length);
  if (val.startsWith(OTHER_PREFIX)) return val.slice(OTHER_PREFIX.length);
  return "";
}

function isFieldEmpty(input, val) {
  if (val === undefined || val === null) return true;
  if (typeof val === "string") return val.trim() === "";
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === "object") {
    if (input === "name-email") return !val.name || !String(val.name).trim() || !val.email || !String(val.email).trim();
    if (input === "file") return !val.docName && !val.docUrl && !val.url && !val.fileUrl && !val.name;
  }
  return false;
}

export default function OnboardingField({ item, value, onSave, stageId, showStageErrors, isRejectedField, companyPlan = "free", stageValues = {}, registeredAddress = "", uploadDoc = null }) {
  const toast = useToast();
  const isUpperType = item.input === "gstin" || item.input === "pan";
  const [text, setText] = useState(() => (typeof value === "string" ? value : ""));
  const [nameEmail, setNameEmail] = useState(() => (value && typeof value === "object" && !Array.isArray(value) ? value : { name: "", email: "" }));
  const [multiVal, setMultiVal] = useState(() => (Array.isArray(value) ? withNewNames(value) : []));
  const [manualDesignation, setManualDesignation] = useState(() => manualEntryDesignation(typeof value === "string" ? value : ""));
  const [fileInfo, setFileInfo] = useState(() => {
    if (!value) return null;
    if (typeof value === "string" && value.trim() !== "") return { docUrl: value, docName: item.name };
    if (typeof value === "object" && (value.docName || value.docUrl || value.url || value.fileUrl)) return value;
    return null;
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [optQuery, setOptQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  React.useEffect(() => {
    if (typeof value === "string") {
      setText(value);
      setManualDesignation(manualEntryDesignation(value));
    } else if (typeof value === "number") {
      setText(String(value));
    } else {
      setText("");
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
      setNameEmail(value);
      if (value.docName || value.docUrl || value.url || value.fileUrl) {
        setFileInfo(value);
      } else {
        setFileInfo(null);
      }
    } else if (typeof value === "string" && value.trim() !== "") {
      setFileInfo({ docUrl: value, docName: item.name });
    } else {
      setFileInfo(null);
    }

    if (Array.isArray(value)) {
      setMultiVal(withNewNames(value));
    } else {
      setMultiVal([]);
    }
  }, [value, item.name]);

  const isMissingMust = item.tag === "must" && isFieldEmpty(item.input, value);
  const isRequiredError = showStageErrors && isMissingMust;

  async function commit(nextValue) {
    setSaving(true);
    try {
      await onSave(item.id, nextValue);
    } catch (err) {
      console.error(err);
      toast(`Failed to save ${item.name}`, "!");
    } finally {
      setSaving(false);
    }
  }

  function handleTextBlur() {
    const val = typeof text === "string" ? text.trim() : text;
    let err = "";
    if (item.tag === "must" && isFieldEmpty(item.input, val)) {
      err = `"${item.name}" is a required field.`;
    } else if (val && VALIDATORS[item.input] && !VALIDATORS[item.input].re.test(val)) {
      err = VALIDATORS[item.input].msg;
    } else if (item.input === "year" && val && Number(val) > new Date().getFullYear()) {
      err = "Year established cannot be in the future.";
    }
    setError(err);
    if (err) {
      toast(err, "!");
    } else {
      commit(val);
    }
  }

  function handleNameEmailBlur() {
    let err = "";
    if (item.tag === "must" && isFieldEmpty(item.input, nameEmail)) {
      err = `Both Name and Email are required for ${item.name}.`;
    }
    setError(err);
    if (err) {
      toast(err, "!");
    } else {
      commit(nameEmail);
    }
  }

  function toggleMultiOption(opt) {
    const next = multiVal.includes(opt) ? multiVal.filter((x) => x !== opt) : [...multiVal, opt];
    setMultiVal(next);
    commit(next);
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (item.accept && !item.accept.split(",").includes(file.type)) {
      const msg = "Please upload an image file (PNG, JPG or WEBP).";
      setError(msg);
      toast(msg, "!");
      e.target.value = "";
      return;
    }
    setError("");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("doc", file);
      // uploadDoc: used by Talentera staff, who have no company login
      const res = uploadDoc ? { data: await uploadDoc(file) } : await companyApi.post(`/company/upload/doc/${stageId}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const info = { docUrl: res.data.docUrl, docName: res.data.docName };
      setFileInfo(info);
      await commit(info);
      toast(`File "${res.data.docName}" uploaded successfully!`, "✓");
    } catch (err) {
      const uploadErrMsg = err.response?.data?.message || (uploadDoc && err.message) || "Upload failed.";
      setError(uploadErrMsg);
      toast(`Upload error for ${item.name}: ${uploadErrMsg}`, "!");
    } finally {
      setUploading(false);
    }
  }

  const isFilled =
    (typeof text === "string" && text.trim().length > 0) ||
    (typeof text === "number") ||
    (item.input === "multi" && Array.isArray(multiVal) && multiVal.length > 0) ||
    (item.input === "signature-list" && signaturesOf(value).length > 0) ||
    (item.input === "projects-list" && typeof value === "string" && value.trim().length > 0) ||
    (item.input === "people-list" && Array.isArray(multiVal) && multiVal.length > 0) ||
    (item.input === "file" && Boolean(fileInfo && (fileInfo.docUrl || fileInfo.docName || fileInfo.url || fileInfo.fileUrl))) ||
    (item.input === "name-email" && Boolean(nameEmail?.name && String(nameEmail.name).trim() && nameEmail?.email && String(nameEmail.email).trim()));

  // No onboarding field is locked behind a paid plan any more (question bank, rubric, ATS/webhook).
  const isLockedByPlan = false;

  return (
    <div
      className={`conb-field ${isFilled ? "conb-field-filled" : ""}`}
      style={
        isRejectedField
          ? { border: "2px solid #EF4444", background: "#FEF2F2", borderRadius: 14, padding: 18, marginBottom: 12 }
          : isLockedByPlan
          ? { border: "1.5px dashed #CBD5E1", background: "var(--t-tint, #F8FAFC)", borderRadius: 14, padding: 18, marginBottom: 12 }
          : {}
      }
    >
      {isRejectedField && (
        <div style={{ fontSize: 11, color: "#DC2626", fontWeight: 800, background: "#FEE2E2", padding: "6px 10px", borderRadius: 6, marginBottom: 8, border: "1px solid #FCA5A5" }}>
          <Icon name="dot-red" gap />REVISION REQUIRED BY AUDITOR: Uploaded document image was marked invalid. Please re-upload a clear file.
        </div>
      )}
      <div className="conb-field-head">
        <label className="conb-field-label">
          {item.name}
          {item.tag === "must" && <span style={{ color: "#DC2626", fontWeight: 800, marginLeft: 4 }} title="Required">*</span>}
        </label>
        {isLockedByPlan ? (
          <span className="conb-field-tag" style={{ background: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A", fontWeight: 800 }}>
            <Icon name="gem" gap />ENTERPRISE TIER
          </span>
        ) : isFilled ? (
          <div className="conb-field-check">✓</div>
        ) : item.tag === "cond" ? (
          <span className="conb-field-tag" style={badgeStyle(item.tag)}>{TAG_LABEL[item.tag]}</span>
        ) : null /* mandatory fields show the red * beside the label; optional fields show nothing */}
      </div>

      {isLockedByPlan ? (
        <div style={{ background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: "14px 16px", marginTop: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#1E293B", display: "flex", alignItems: "center", gap: 6 }}>
                <span><Icon name="lock" /></span> Locked on {companyPlan === "growth" ? "Growth Tier" : "Free Tier"}
              </div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 3, lineHeight: 1.4 }}>
                {stageId === "5"
                  ? "Custom question bank uploads are exclusively available on Enterprise Tier (₹19,999/mo)."
                  : stageId === "6"
                  ? "Custom per-role rubric weights and policies are available on Enterprise Tier (₹19,999/mo)."
                  : "ATS integrations (Workday, Greenhouse, etc.) and webhooks are available on Enterprise Tier (₹19,999/mo)."}
              </div>
            </div>
            <Link
              to="/companies/billing"
              style={{
                background: "var(--navy)",
                color: "var(--gold)",
                textDecoration: "none",
                padding: "8px 16px",
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 800,
                whiteSpace: "nowrap",
                display: "inline-block",
              }}
            >
              Upgrade to Enterprise →
            </Link>
          </div>
        </div>
      ) : (
        <>
          {["text", "gstin", "pan", "email", "url", "number", "decimal", "year", "digits"].includes(item.input) && (
            <div>
              <input
            type={item.input === "number" ? "number" : item.input === "email" ? "email" : item.input === "url" ? "url" : "text"}
            inputMode={item.input === "decimal" ? "decimal" : item.input === "year" || item.input === "digits" ? "numeric" : undefined}
            className="conb-input"
            value={text}
            placeholder={item.placeholder}
            min={item.input === "number" ? 0 : undefined}
            maxLength={item.input === "gstin" ? 15 : item.input === "pan" ? 10 : item.input === "year" ? 4 : item.input === "digits" ? 3 : undefined}
            onKeyDown={item.input === "number" ? (e) => { if (["-", "+", "e", "E"].includes(e.key)) e.preventDefault(); } : undefined}
            onChange={(e) => setText(item.input === "number" || item.input === "decimal" ? e.target.value.replace(/[^0-9.]/g, "") : item.input === "year" || item.input === "digits" ? e.target.value.replace(/\D/g, "") : isUpperType ? e.target.value.toUpperCase() : e.target.value)}
            onBlur={handleTextBlur}
          />
          {item.input === "gstin" && text.length === 15 && !error && (
            <div style={{ fontSize: 11, color: "#16A34A", fontWeight: 700, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
              <span>✓ Valid 15-digit GSTIN Format</span>
            </div>
          )}
          {item.input === "pan" && text.length === 10 && !error && (
            <div style={{ fontSize: 11, color: "#16A34A", fontWeight: 700, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
              <span>✓ Valid 10-digit PAN Format</span>
            </div>
          )}
        </div>
      )}

      {item.input === "phone" && (
        <div className="conb-input-prefix-wrap">
          <span className="conb-input-prefix">+91</span>
          <input
            type="tel"
            className="conb-input"
            value={text}
            placeholder="10-digit mobile"
            maxLength={10}
            onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 10))}
            onBlur={handleTextBlur}
          />
        </div>
      )}

      {item.input === "date" && (
        <input
          type="date"
          className="conb-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            commit(e.target.value);
          }}
        />
      )}

      {item.input === "datetime" && (
        <input
          type="datetime-local"
          className="conb-input"
          value={/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? text : ""}
          onChange={(e) => {
            setText(e.target.value);
            commit(e.target.value);
          }}
        />
      )}

      {item.input === "select" && (() => {
        const hasOther = (item.options || []).includes("Other");
        const allowManual = item.allowManualEntry || hasOther;
        const manualTrigger = item.manualEntryOption || (hasOther ? "Other" : "Manual Entry");
        const manualPrefix = manualTrigger === "Other" ? OTHER_PREFIX : MANUAL_ENTRY_PREFIX;
        const manualSelected = allowManual && isManualEntrySelected(text, manualTrigger);
        const isIndiaSize = item.id === "indiastrength";
        const shown = isIndiaSize ? indiaSizeValue(text) : text;
        const baseOptions = isIndiaSize ? indiaSizeOptions(stageValues.cosizeglobal) : item.options || [];
        // Keep a saved value visible even if it is no longer offered, instead of showing an empty box
        const options = isIndiaSize && shown && !baseOptions.includes(shown) ? [...baseOptions, shown] : baseOptions;
        const sizeProblem = isIndiaSize ? indiaSizeProblem(stageValues.cosizeglobal, shown) : "";
        return (
        <div>
          <select
            className="conb-input"
            value={manualSelected ? manualTrigger : shown}
            onChange={(e) => {
              const val = e.target.value;
              if (allowManual && val === manualTrigger) {
                const trimmed = manualDesignation.trim();
                const combined = trimmed ? `${manualPrefix}${trimmed}` : manualTrigger;
                setText(combined);
                commit(combined);
              } else {
                setText(val);
                commit(val);
              }
            }}
          >
            <option value="">Select…</option>
            {options.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
          {sizeProblem && <div className="error-text">{sizeProblem}</div>}
          {manualSelected && (
            <input
              type="text"
              className="conb-input"
              style={{ marginTop: 8 }}
              placeholder={item.manualEntryPlaceholder || "Enter details"}
              value={manualDesignation}
              onChange={(e) => setManualDesignation(e.target.value)}
              onBlur={() => {
                const trimmed = manualDesignation.trim();
                const combined = trimmed ? `${manualPrefix}${trimmed}` : manualTrigger;
                setText(combined);
                commit(combined);
              }}
            />
          )}
        </div>
        );
      })()}

      {item.input === "city-multi" && (
        <CityMultiSelect value={value} onCommit={commit} placeholder={item.placeholder} />
      )}

      {item.input === "dept-groups" && (
        <DeptGroupField value={value} onCommit={commit} />
      )}

      {item.input === "projects-list" && (
        <ProjectsField value={value} onCommit={commit} />
      )}

      {item.input === "signature-list" && (
        <SignatureListField value={value} onCommit={commit} maxLength={item.maxlength} placeholder={item.placeholder} />
      )}

      {item.input === "rubric" && (
        <RubricField value={value} roles={stageValues.rroles} onCommit={commit} />
      )}

      {item.input === "address-list" && (
        <AddressListField
          value={value}
          onCommit={commit}
          registeredAddress={registeredAddress}
          sameLabel={item.id === "opaddress" ? "Same as Registered Address" : "Same as Head Office / Registered Address"}
          headOffice={item.id === "branchlocs"}
        />
      )}

      {item.input === "textarea" && (
        <>
          <textarea
            className="conb-input conb-textarea"
            rows={3}
            value={text}
            placeholder={item.placeholder}
            maxLength={item.maxlength}
            onChange={(e) => setText(e.target.value)}
            onBlur={handleTextBlur}
          />
          {item.maxlength && (
            <div className="conb-charcount">{text.length} / {item.maxlength}</div>
          )}
        </>
      )}

      {item.input === "multi" && item.id === "panel" && (
        <EditableNameList
          value={multiVal}
          onChange={setMultiVal}
          onCommit={commit}
          suggestions={item.options || []}
        />
      )}

      {item.input === "multi" && item.id !== "panel" && (
        <>
        {item.searchable && (
          <input
            type="text"
            className="conb-input"
            style={{ marginBottom: 8 }}
            placeholder={`Search ${item.name.toLowerCase()}…`}
            value={optQuery}
            onChange={(e) => setOptQuery(e.target.value)}
          />
        )}
        {item.searchable && multiVal.filter((v) => (item.options || []).includes(v)).length > 0 && (
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 6 }}>
            {multiVal.filter((v) => (item.options || []).includes(v)).length} selected
          </div>
        )}
        <div className="conb-chip-grid" style={item.searchable ? { maxHeight: 240, overflowY: "auto", paddingRight: 4 } : undefined}>
          {(item.options || []).filter((opt) => !item.searchable || !optQuery.trim() || opt === "Other" || multiVal.includes(opt) || opt.toLowerCase().includes(optQuery.trim().toLowerCase())).map((opt) => {
            const isOther = opt === "Other";
            const active = isOther ? multiHasOther(multiVal) : multiVal.includes(opt);
            return (
              <button
                type="button"
                key={opt}
                className={`conb-chip ${active ? "conb-chip-active" : ""}`}
                onClick={() => {
                  if (!isOther) return toggleMultiOption(opt);
                  const next = multiToggleOther(multiVal);
                  setMultiVal(next);
                  commit(next);
                }}
              >
                {opt}
              </button>
            );
          })}
        </div>
        </>
      )}

      {item.input === "multi" && item.id !== "panel" && (item.options || []).includes("Other") && multiHasOther(multiVal) && (
        <input
          type="text"
          className="conb-input"
          style={{ marginTop: 8 }}
          placeholder="Please specify (other)"
          value={multiOtherText(multiVal)}
          onChange={(e) => setMultiVal(multiSetOther(multiVal, e.target.value))}
          onBlur={(e) => commit(multiSetOther(multiVal, e.target.value.trim()))}
        />
      )}

      {item.input === "people-list" && (
        <EditableNameList
          value={multiVal}
          onChange={setMultiVal}
          onCommit={commit}
          rolePlaceholder="Designation (e.g. Talent Acquisition Lead)"
          otherLists={item.id === "thiringmanagers"
            ? [{ label: "Recruiters", items: stageValues.trecruiters }]
            : [{ label: "Hiring Managers", items: stageValues.thiringmanagers }]}
          withContact
          addLabel={`+ Add ${item.id === "thiringmanagers" ? "hiring manager" : "recruiter"}`}
        />
      )}

      {item.input === "file" && (
        <div className={`conb-dropzone ${fileInfo ? "conb-dropzone-done" : ""}`}>
          {fileInfo ? (
            <div className="conb-file-done">
              {item.accept && item.accept.includes("image/") && fileInfo.docUrl ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <img src={fileInfo.docUrl} alt="" style={{ maxHeight: 44, maxWidth: 120, objectFit: "contain", borderRadius: 6, background: "#fff", border: "1px solid var(--t-line, #E2E8F0)" }} />
                  {fileInfo.docName}
                </span>
              ) : (
                <span><i className="fa-solid fa-file-lines" style={{ marginRight: 6 }}></i> {fileInfo.docName}</span>
              )}
              <button type="button" className="conb-file-replace" onClick={() => fileInputRef.current?.click()}>
                Replace
              </button>
            </div>
          ) : (
            <button type="button" className="conb-upload-btn" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? "Uploading…" : <span><i className="fa-solid fa-cloud-arrow-up" style={{ marginRight: 6 }}></i> Click to upload</span>}
            </button>
          )}
          <input ref={fileInputRef} type="file" accept={item.accept} style={{ display: "none" }} onChange={handleFileChange} />
        </div>
      )}

      {item.id === "bsignaturelogo" && (fileInfo?.docUrl || signaturesOf(stageValues.bsignature).length > 0) && (
        <div style={{ marginTop: 12, border: "1.5px dashed #CBD5E1", borderRadius: 10, padding: 14, background: "#fff" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", letterSpacing: 0.4, marginBottom: 8 }}>SIGNATURE PREVIEW</div>
          {fileInfo?.docUrl && <img src={fileInfo.docUrl} alt="Company logo" style={{ maxHeight: 60, maxWidth: 200, objectFit: "contain", display: "block", marginBottom: 8 }} />}
          {signaturesOf(stageValues.bsignature).map((s, i) => (
            <div key={i} style={i ? { borderTop: "1px solid var(--t-line, #E2E8F0)", marginTop: 10, paddingTop: 10 } : undefined}>
              {s.label && <div style={{ fontSize: 11.5, fontWeight: 700, color: "#64748B", marginBottom: 2 }}>{s.label}</div>}
              <div style={{ whiteSpace: "pre-line", fontSize: 13.5, color: "#334155", lineHeight: 1.5 }}>{s.text}</div>
            </div>
          ))}
        </div>
      )}

      {item.input === "name-email" && (
        <div className="conb-name-email">
          <input
            type="text"
            className="conb-input"
            placeholder="Full name"
            value={nameEmail.name || ""}
            onChange={(e) => setNameEmail({ ...nameEmail, name: e.target.value })}
            onBlur={() => commit(nameEmail)}
          />
          <input
            type="email"
            className="conb-input"
            placeholder="Email address"
            value={nameEmail.email || ""}
            onChange={(e) => setNameEmail({ ...nameEmail, email: e.target.value })}
            onBlur={() => commit(nameEmail)}
          />
        </div>
      )}

      {item.desc && <div className="conb-field-desc">{item.desc}</div>}
      {isRequiredError && (
        <div className="error-text" style={{ color: "#EF4444", fontWeight: 700, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
          <span><Icon name="alert" gap />Required input: Please fill out {item.name} in this section.</span>
        </div>
      )}
      {error && <div className="error-text">{error}</div>}
      {saving && <div className="conb-field-saving">Saving…</div>}
        </>
      )}
    </div>
  );
}
