/**
 * Consent shown to user-testing participants before recording starts. The version is stored
 * with each recording (ut_recordings.consent_version), so bump it whenever the text changes.
 * DRAFT: have this reviewed (legal / IRB as applicable) before running real sessions.
 */
export const CONSENT_VERSION = "ut-consent-v2-draft";

export type ConsentPointId = "records" | "messages" | "excluded" | "access" | "control";

export const CONSENT_POINTS: { id: ConsentPointId; title: string; body: string }[] = [
  {
    id: "records",
    title: "What we record",
    body:
      "While the session is active we record what happens inside TrialChat in this browser tab — pages, clicks, scrolling and the text shown on screen — and your voice through the microphone so you can think aloud.",
  },
  {
    id: "messages",
    title: "Messages you send are recorded",
    body:
      "Text you are typing is hidden, but once you send a message it appears on screen and becomes part of the recording. Please don't share real health details, your full name or contact information — made-up examples are fine.",
  },
  {
    id: "excluded",
    title: "What we don't record",
    body: "Other tabs, other apps, your camera, or anything outside TrialChat.",
  },
  {
    id: "access",
    title: "Who sees it",
    body:
      "Only the S-3 research team, to improve TrialChat. To turn your voice into text, the audio is processed by our transcription provider, OpenAI. Recordings are stored privately and deleted on request.",
  },
  {
    id: "control",
    title: "You're in control",
    body:
      "You can pause or end the session at any time with the control in the bottom-left corner. Closing the tab also stops recording.",
  },
];
