# Digio identity verification for AI interviews

Apply migrations 078 and 079 in order. The online option appears when all five backend settings are present.

| Setting | Value |
| --- | --- |
| `DIGIO_IDENTITY_ENV` | `sandbox` or `production` |
| `DIGIO_IDENTITY_CLIENT_ID` | Digio client ID for the selected environment |
| `DIGIO_IDENTITY_CLIENT_SECRET` | Digio client secret for the selected environment |
| `DIGIO_IDENTITY_TEMPLATE` | Approved DigiStudio recruitment workflow name |
| `DIGIO_IDENTITY_STATUS_PATH` | Digio's status-only API path under `/client/kyc/`, with `{id}` in place of the request ID |

Configure the provider workflow for the recruitment use case. Require offline Aadhaar verification, applicant identity matching against the supplied candidate name, live camera capture, liveness detection, and a face match against the verified identity. Digio must issue final approval only after all required checks pass. Configure Digio to email the verification link and confirm that the status-only response returns the request `id` and final `status` or `approval_status` without documents or images. The HRMS keeps the request ID, consent timestamp, provider environment, and verification timestamp.

In sandbox, test a successful match, Aadhaar refusal, failed face or liveness checks, a pending decision, an expired invitation, and recruiter verification. The interview start endpoint should open after final provider approval or recruiter approval. Review provider eligibility for recruitment, the candidate notice, and provider data retention before enabling production.

[DigiStudio integration guide](https://documentation.digio.in/digistudio/integration/)

[DigiStudio workflow configuration](https://documentation.digio.in/digistudio/defining_user_journeys/)
