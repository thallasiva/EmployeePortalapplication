import { REQUIRED_FIELDS } from "../constants";
export function scoreTextCls(v) {
  return v >= 80 ? "text-green-600" : v >= 65 ? "text-[#e87500]" : v >= 45 ? "text-amber-600" : "text-red-600";
}
export function scoreBgCls(v) {
  return v >= 80 ? "bg-green-600" : v >= 65 ? "bg-blue-700" : v >= 45 ? "bg-amber-600" : "bg-red-600";
}
export function safeArr(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch {}
  return String(v).split(",").map((s) => s.trim()).filter(Boolean);
}
export function missingFields(form) {
  return REQUIRED_FIELDS.filter((f) => !form[f] && form[f] !== 0);
}

export function resumeFormFields(parsed) {
  const updates = {};
  const text = { name: parsed.name, email: parsed.email, mobile: parsed.phone };
  for (const [field, value] of Object.entries(text)) {
    if (typeof value === "string" && value.trim()) updates[field] = value.trim();
  }
  const numbers = {
    totalExperience: parsed.experience,
    relevantExperience: parsed.relevant_experience,
    currentCtc: parsed.current_ctc_annual,
    expectedCtc: parsed.expected_ctc_annual,
  };
  for (const [field, value] of Object.entries(numbers)) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) updates[field] = String(value);
  }
  const gender = ["Male", "Female", "Other"].find(value => value.toLowerCase() === String(parsed.gender).toLowerCase());
  if (gender) updates.gender = gender;
  if (typeof parsed.notice_period_serving === "boolean") updates.noticePeriodServing = parsed.notice_period_serving;
  if (typeof parsed.last_working_day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.last_working_day)) {
    updates.lastWorkingDay = parsed.last_working_day;
  }
  const skills = Array.isArray(parsed.skills) ? parsed.skills.filter(skill => typeof skill === "string" && skill.trim()) : [];
  if (skills.length) updates.skillSet = skills.join(", ");
  return updates;
}
