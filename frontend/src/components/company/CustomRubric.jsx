import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";
import OnboardingField from "./OnboardingField.jsx";
import { CUSTOM_RUBRIC_STAGES, stageDoneFields, stageTotalFields } from "../../data/companyOnboardingStages";
import { effectivePlan } from "../../utils/billing";

// Main dashboard "Custom Rubric": the old onboarding sections "Custom Rubric" (stage6) and
// "Pre-Candidate Action" (stage7) in one place, next to Job Posts. Everything here is optional
// and saves field-by-field to the same stage data as before.
export default function CustomRubric({ isHead = true }) {
  const toast = useToast();
  const [company, setCompany] = useState(null);
  const [part, setPart] = useState(CUSTOM_RUBRIC_STAGES[0].id);

  useEffect(() => {
    let live = true;
    companyApi.get("/company/me").then((r) => { if (live) setCompany(r.data.company); }).catch(() => { if (live) setCompany({}); });
    return () => { live = false; };
  }, []);

  if (!company) return <div style={{ padding: 20, color: "#64748B" }}>Loading…</div>;

  const stage = CUSTOM_RUBRIC_STAGES.find((s) => s.id === part) || CUSTOM_RUBRIC_STAGES[0];
  const data = company[`stage${stage.id}`] || {};

  const saveField = async (itemId, value) => {
    try {
      const res = await companyApi.put(`/company/stage/${stage.id}`, { [itemId]: value });
      setCompany(res.data.company);
    } catch (err) {
      toast(err.response?.data?.message || "Could not save. Please try again.", "!");
      throw err;
    }
  };

  return (
    <div className="crb">
      <div className="crb-intro">
        Optional settings that decide how Talentera scores and handles candidates for your job posts. Every change saves as you go.
      </div>
      <div className="ac-seg" role="tablist">
        {CUSTOM_RUBRIC_STAGES.map((s) => (
          <button key={s.id} type="button" className={part === s.id ? "on" : ""} onClick={() => setPart(s.id)}>
            {s.name} · {stageDoneFields(s.id, company[`stage${s.id}`])}/{stageTotalFields(s.id)}
          </button>
        ))}
      </div>
      <div className="crb-card">
        <h3>{stage.name}</h3>
        <p>{stage.sub}</p>
        {!isHead && <div className="crb-note">Only the person who runs the hiring can change these settings.</div>}
        <fieldset disabled={!isHead} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="conb-field-list">
            {stage.items.map((item) => (
              <OnboardingField
                key={`${stage.id}-${item.id}`}
                item={{ ...item, tag: item.tag === "must" ? "opt" : item.tag }}
                value={data[item.id]}
                stageValues={data}
                stageId={stage.id}
                companyPlan={effectivePlan(company.plan)}
                onSave={saveField}
                showStageErrors={false}
              />
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
