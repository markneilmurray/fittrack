// Turns a raw Firebase AI Logic error into a short, user-facing message.
// Shared by every feature that calls Gemini (food estimate/lookup, insights).
export function friendlyAiError(err, fallback) {
  const msg = err.message || "";
  // Order matters: several of these errors (overloaded, quota) still mention
  // the firebasevertexai.googleapis.com request URL in their text, which would
  // false-match the "not enabled" check at the bottom and show a misleading
  // message. So the specific causes are checked first.
  // Google-side capacity problem (HTTP 429/503) — not our quota, not our setup.
  if (/overloaded|UNAVAILABLE|\b503\b|GEMINI_DEVELOPER_OVERLOADED/i.test(msg)) {
    return "The AI is busy right now — try again in a minute";
  }
  if (/App Check/i.test(msg)) {
    return "Couldn't verify this app with Google — reload and try again";
  }
  if (err.code === "resource-exhausted" || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return "Hit today's free AI usage limit — try again later";
  }
  if (err.code === "api-not-enabled" || /firebasevertexai\.googleapis\.com/.test(msg)) {
    return "AI features aren't turned on yet for this project";
  }
  if (err.code === "AI/permission-denied" || err.code === "permission-denied") {
    return "Not allowed to use AI features right now";
  }
  if (/network/i.test(msg)) {
    return "Couldn't reach the AI — check your connection";
  }
  if (msg && msg.length < 80) return msg;
  return fallback;
}
