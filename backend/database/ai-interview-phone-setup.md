# Phone interviews

Apply migration 081 after the existing AI interview migrations. Configure the backend with the Twilio account SID, auth token, and a voice-enabled Twilio number in international format. Set `PHONE_INTERVIEW_PUBLIC_ORIGIN` to the exact public HTTPS origin that reaches the backend, without a trailing slash. For example, use `https://hr-api.example.com` and expose `/api/recruitment/public/phone-interview/` through the proxy. Twilio callbacks use the configured URL and must retain the original path.

Store the candidate's number in international format. For a deployment where ten-digit local numbers share a country code, optionally set `PHONE_INTERVIEW_DEFAULT_COUNTRY_CODE`. With Twilio trial accounts, verify the test recipient in Twilio before placing a test call.

Recruiters and HR Managers open **Recruitment → Phone Interview → Schedule Call** and select the scheduled time in their browser's local timezone. A backend worker checks due calls every 30 seconds. Calls more than 15 minutes past their scheduled time are marked missed. An uncertain provider response appears in **Call History** without automatically retrying the call.

The candidate presses 1 to consent before the first question. Twilio transcribes each response and advances after five seconds of silence. The app stores the transcript and call outcome. Phone interviews use the configured question count and built-in question flow. The recruiter reviews the transcript and can schedule a new call after a failed, missed, or disconnected attempt.

[Twilio Programmable Voice calls](https://www.twilio.com/docs/voice/api/call-resource)

[Twilio speech gathering](https://www.twilio.com/docs/voice/twiml/gather)
