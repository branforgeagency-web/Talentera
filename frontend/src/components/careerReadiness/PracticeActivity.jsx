import React, { useState } from 'react';

// Domain practice for roles where Live Chart coding does not apply (billing, AR calling, eligibility).
// Optional for job access; it is there to help the candidate prepare for real work in their domain.
const PRACTICE = {
  billing: {
    title: 'Medical Billing practice',
    intro: 'Work through these everyday billing situations. Think first, then reveal the model answer.',
    items: [
      { q: 'A claim is rejected for "missing or invalid subscriber ID". What do you check first and what is the fix?', a: 'Check the patient registration and insurance card against the claim. Correct the subscriber/member ID (and group number if needed), then resubmit as a corrected claim before the timely-filing limit.' },
      { q: 'What is the difference between a rejected claim and a denied claim?', a: 'A rejected claim failed front-end edits and never entered the payer\'s adjudication, so it is fixed and resubmitted. A denied claim was processed and refused, so it needs an appeal or a corrected claim with the right reason code.' },
      { q: 'The payer paid $80 on a $120 allowed amount. The patient has a $20 copay already collected. How do you post it?', a: 'Post the $80 payment, record the contractual write-off from the charged amount, and check that the $20 copay matches the allowed amount split. Any remaining difference is patient responsibility or a payer underpayment to follow up.' },
      { q: 'When do you bill the secondary insurance?', a: 'After the primary has adjudicated. Send the secondary claim with the primary EOB/ERA attached or its adjustment data in the 837, showing what the primary paid and what remains.' },
    ],
  },
  ar: {
    title: 'AR Calling practice',
    intro: 'Practise the questions and call flow you will use with payers. Reveal the model answer after you try.',
    items: [
      { q: 'You call a payer about a claim unpaid for 45 days. What do you confirm before asking for the status?', a: 'Verify yourself and the provider (NPI/TIN), then the patient name, member ID, date of service and claim number so you are looking at the right claim.' },
      { q: 'The representative says "claim is in process". What should you ask next?', a: 'Ask for the exact status and date received, the expected finalisation date, a call reference number and the representative\'s name, and whether anything is pending from the provider.' },
      { q: 'A claim was denied for "timely filing". What are your options?', a: 'Check the proof of timely filing (clearinghouse acceptance report or earlier submission). If it exists, request reconsideration with that proof. If not, the denial is usually a write-off per policy.' },
      { q: 'How should you document a call in the account notes?', a: 'Date and time, who you spoke with, call reference number, status given, promised action and follow-up date, so the next person can continue without calling again.' },
    ],
  },
  elig: {
    title: 'Eligibility & Verification practice',
    intro: 'Practise what to confirm before a visit so claims are not denied later.',
    items: [
      { q: 'List five things to verify in an eligibility check.', a: 'Active coverage on the date of service, plan type, copay/coinsurance, deductible met and remaining, and any referral or pre-authorisation requirement. Also check primary vs secondary coverage.' },
      { q: 'The patient has two insurances. How do you decide which is primary?', a: 'Use coordination of benefits rules: the policy holder\'s own employer plan is primary; for a child, the parent whose birthday falls earlier in the year is primary (birthday rule), unless a court order says otherwise.' },
      { q: 'When is prior authorisation needed and what do you collect?', a: 'When the plan requires it for that service (often imaging, surgery, high-cost drugs). Collect the CPT/ICD codes, provider details, clinical notes and the date range, then record the authorisation number and validity.' },
      { q: 'Coverage shows as terminated. What do you do?', a: 'Contact the patient for new insurance or ask about cobra/other coverage, re-verify the new plan, update registration, and flag the account if the visit falls in the gap period.' },
    ],
  },
};

function pickSet(domain = '') {
  const d = String(domain);
  if (/eligib|verif/i.test(d)) return PRACTICE.elig;
  if (/ar call|accounts? receivable/i.test(d)) return PRACTICE.ar;
  return PRACTICE.billing;
}

export default function PracticeActivity({ domain }) {
  const set = pickSet(domain);
  const [open, setOpen] = useState({});
  return (
    <div className="cr-practice">
      <div className="cr-practice-head">
        <div className="cr-practice-title"><i className="fa-solid fa-dumbbell" /> {set.title}</div>
        <p>{set.intro}</p>
        <div className="cr-practice-note">Live Chart coding is for coders, so your domain uses this practice tab instead. It is optional and does not block job access.</div>
      </div>
      {set.items.map((it, i) => (
        <div key={i} className="cr-practice-card">
          <div className="cr-practice-q"><span>{i + 1}</span>{it.q}</div>
          <button type="button" className="cr-practice-btn" onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}>
            {open[i] ? 'Hide answer' : 'Show model answer'}
          </button>
          {open[i] && <div className="cr-practice-a">{it.a}</div>}
        </div>
      ))}
    </div>
  );
}
