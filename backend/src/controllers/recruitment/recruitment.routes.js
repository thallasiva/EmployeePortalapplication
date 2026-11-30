const express = require("express");
const router = express.Router();
const { authenticate, authorizeRoles } = require("../../middleware/auth");
const jobCtrl = require("./jobRequest.controller");
const candidateCtrl = require("./candidate.controller");
const interviewCtrl = require("./interview.controller");
const offerCtrl = require("./offer.controller");
const onboardingCtrl = require("./onboarding.controller");
const dashboardCtrl = require("./dashboard.controller");
const resumeMatchCtrl = require("./resumeMatch.controller");
const aiInterviewCtrl = require("./aiInterview.controller");
const availabilityCtrl = require("./interviewerAvailability.controller");
const bulkResumeCtrl = require("./bulkResume.controller");
const V = require("./recruitment.validator");
const { callProcedure } = require("../../config/db");
const { requirePermission } = require("../../middleware/rbac");
// ── PUBLIC routes (no auth required) ─────────────────────────────────────────
router.post("/public/phone-interview/:token/:action/:turn?", aiInterviewCtrl.phoneWebhook);
router.use("/public/ai-interview/:token", aiInterviewCtrl.requireWebSession);
router.get("/public/ai-interview/:token",         aiInterviewCtrl.getSession);
router.post("/public/ai-interview/:token/otp",    aiInterviewCtrl.sendOtp);
router.post("/public/ai-interview/:token/verify-otp", aiInterviewCtrl.verifyOtp);
router.post("/public/ai-interview/:token/identity-review", aiInterviewCtrl.requestIdentityReview);
router.post("/public/ai-interview/:token/online-identity", aiInterviewCtrl.onlineIdentity);
router.post("/public/ai-interview/:token/start",   aiInterviewCtrl.start);
router.post("/public/ai-interview/:token/answer",  aiInterviewCtrl.answer);
router.post("/public/ai-interview/:token/submit",  aiInterviewCtrl.submit);
router.post("/public/ai-interview/:token/complete",    aiInterviewCtrl.submit);
router.post("/public/ai-interview/:token/proctoring", aiInterviewCtrl.logProctoring);
router.post("/public/ai-interview/:token/draft",      aiInterviewCtrl.saveDraft);
router.use(authenticate);
const ADMIN_TL = [authorizeRoles(
  "Admin", "Recruiter Team Lead", "HR Manager",
  "SUPER_ADMIN", "COMPANY_ADMIN", "HR_HEAD", "HR_MANAGER", "RECRUITMENT_HEAD"
) , requirePermission("recruitment", "edit")];
const ALL_REC_ROLES = authorizeRoles(
  "Admin", "Recruiter Team Lead", "HR Manager", "Recruiter",
  "SUPER_ADMIN", "COMPANY_ADMIN", "HR_HEAD", "HR_MANAGER", "RECRUITMENT_HEAD", "RECRUITER"
);
const ALL_REC = [ALL_REC_ROLES, requirePermission("recruitment", "view")];
const REC_TEAM = [ALL_REC_ROLES, requirePermission("recruitment", "edit")];
const ADMIN_ONLY = [authorizeRoles(
  "Admin", "SUPER_ADMIN", "COMPANY_ADMIN", "HR_HEAD", "HR_MANAGER", "RECRUITMENT_HEAD"
), requirePermission("recruitment", "edit")];
router.get("/recruiters", ADMIN_TL, async (req, res, next) => {
  try {
    const results = await callProcedure("sp_rec_list_active_recruiters()");
    const rows = results[0] ?? [];
    res.json({ success: true, data: rows });
  } catch (err) {next(err);}
});
router.get("/dashboard",
ALL_REC,
(req, res, next) =>
{
  if (req.user.roleId === 5 || req.user.roleKeys?.includes("RECRUITER")) return dashboardCtrl.recruiterDashboard(req, res, next);
  return dashboardCtrl.adminDashboard(req, res, next);
}
);
router.get("/dashboard/report", ADMIN_TL, dashboardCtrl.pipelineReport);
router.route("/jobs").
get(ALL_REC, jobCtrl.list).
post(ADMIN_TL, V.validateCreateJob, jobCtrl.create);
router.route("/jobs/:id").
get(ALL_REC, jobCtrl.getOne).
put(ADMIN_TL, V.validateUpdateJob, jobCtrl.update).
delete(ADMIN_TL, jobCtrl.remove);
router.put("/jobs/:id/assign-recruiters",
ADMIN_TL,
V.validateAssignRecruiters,
jobCtrl.assignRecruiters
);
router.route("/candidates").
get(ALL_REC, candidateCtrl.list).
post(REC_TEAM, V.validateCreateCandidate, candidateCtrl.create);
router.route("/candidates/:id").
get(ALL_REC, candidateCtrl.getOne);
router.get("/candidates/:id/history", ALL_REC, candidateCtrl.getHistory);
router.route("/candidates/:id/followups").
get(ALL_REC, candidateCtrl.listFollowups).
post(REC_TEAM, V.validateCreateFollowup, candidateCtrl.createFollowup);
router.put("/candidates/:id/followups/:followupId", REC_TEAM, V.validateUpdateFollowup, candidateCtrl.updateFollowup);
router.put("/candidates/:id/status",
REC_TEAM,
V.validateUpdateCandidateStatus,
candidateCtrl.updateStatus
);
router.get("/candidates/:id/skills", ALL_REC, candidateCtrl.getSkills);
router.get("/candidates/:id/education", ALL_REC, candidateCtrl.getEducation);
router.get("/candidates/:id/experience", ALL_REC, candidateCtrl.getExperience);
router.get("/parser-logs", ADMIN_TL, candidateCtrl.getParserLogs);
router.route("/interviews").
get(ALL_REC, interviewCtrl.list).
post(REC_TEAM, V.validateScheduleInterview, interviewCtrl.schedule);
router.route("/interviews/availability").
get(ALL_REC, availabilityCtrl.list).
post(REC_TEAM, V.validateCreateAvailability, availabilityCtrl.create);
router.post("/interviews/availability/weekly", REC_TEAM, V.validateCreateWeeklyAvailability, availabilityCtrl.createWeekly);
router.delete("/interviews/availability/weekly/:id", REC_TEAM, availabilityCtrl.removeWeekly);
router.delete("/interviews/availability/:id", REC_TEAM, availabilityCtrl.remove);
router.route("/interviews/:id").
get(ALL_REC, interviewCtrl.getOne);
router.put("/interviews/:id/feedback",
ADMIN_TL,
V.validateFeedback,
interviewCtrl.submitFeedback
);
router.put("/interviews/:id/recruiter-feedback",
ALL_REC,
interviewCtrl.submitRecruiterFeedback
);
router.put("/interviews/:id/cancel",
REC_TEAM,
interviewCtrl.cancel
);
router.route("/offers").
get(ADMIN_ONLY, offerCtrl.list).
post(ADMIN_ONLY, V.validateCreateOffer, offerCtrl.create);
router.route("/offers/:id").
get(ADMIN_ONLY, offerCtrl.getOne);
router.put("/offers/:id/release", ADMIN_ONLY, offerCtrl.release);
router.put("/offers/:id/respond", ADMIN_ONLY, V.validateOfferResponse, offerCtrl.respond);
router.get("/offers/:id/download-docx", ADMIN_ONLY, offerCtrl.downloadDocx);
router.route("/onboarding").
get(ADMIN_ONLY, onboardingCtrl.list).
post(ADMIN_ONLY, V.validateCreateOnboarding, onboardingCtrl.create);
router.route("/onboarding/:id").
get(ADMIN_ONLY, onboardingCtrl.getOne);
router.put("/onboarding/:id/task",
ADMIN_ONLY,
V.validateUpdateTask,
onboardingCtrl.updateTask
);
router.put("/onboarding/:id/finalize", ADMIN_ONLY, onboardingCtrl.finalize);
router.post("/resume-match/parse", ALL_REC, resumeMatchCtrl.parseOnly);
router.get("/bulk-resumes", REC_TEAM, bulkResumeCtrl.list);
router.post("/bulk-resumes", REC_TEAM, bulkResumeCtrl.create);
router.use("/bulk-resumes/:batchId", REC_TEAM, bulkResumeCtrl.loadBatch);
router.get("/bulk-resumes/:batchId", bulkResumeCtrl.results);
router.get("/bulk-resumes/:batchId/manifest", bulkResumeCtrl.manifest);
router.put("/bulk-resumes/:batchId/files/:slot", bulkResumeCtrl.addFile);
router.patch("/bulk-resumes/:batchId/files/:slot", bulkResumeCtrl.review);
router.post("/bulk-resumes/:batchId/files/:slot/retry", bulkResumeCtrl.retry);
router.post("/resume-match/quick", ALL_REC, resumeMatchCtrl.quickMatch);
router.post("/resume-match/upload", ALL_REC, resumeMatchCtrl.uploadAndMatch);
router.get("/resume-match/candidate/:candidateId/job/:jobReqId", ALL_REC, resumeMatchCtrl.getMatch);
router.post("/resume-match/candidate/:candidateId/job/:jobReqId", ALL_REC, resumeMatchCtrl.computeMatch);
router.get("/resume-match/job/:jobReqId", ALL_REC, resumeMatchCtrl.listByJob);
// ── AI Interview routes (protected) ──────────────────────────────────────────
router.post("/ai-interviews",             REC_TEAM, aiInterviewCtrl.create);
router.get("/ai-interviews",              ALL_REC,  aiInterviewCtrl.list);
router.get("/ai-interviews/phone-readiness", REC_TEAM, aiInterviewCtrl.phoneReadiness);
router.get("/ai-interviews/report/:id",   ALL_REC,  aiInterviewCtrl.getReport);
router.post("/ai-interviews/:id/identity-review/approve", REC_TEAM, aiInterviewCtrl.approveIdentityReview);
module.exports = router;
