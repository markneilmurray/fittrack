// Backup bookkeeping + the "you haven't backed up" nudge. All data lives in
// this browser's localStorage, so clearing site data / losing the phone loses
// it unless it's been exported or cloud-synced. Kept in its own localStorage
// key (not the profile data) so ticking a backup doesn't itself trigger a sync.
import { exportAllData, getCurrentProfileId, getData, getProfileCloudInfo } from "./store.js";

const DAY = 24 * 60 * 60 * 1000;
const key = () => `fittrack:backup:${getCurrentProfileId()}`;

function read() {
  try {
    return JSON.parse(localStorage.getItem(key())) || {};
  } catch {
    return {};
  }
}
function write(patch) {
  localStorage.setItem(key(), JSON.stringify({ ...read(), ...patch }));
}

export function downloadBackup() {
  const blob = new Blob([JSON.stringify(exportAllData(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `fittrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  write({ lastAt: Date.now() });
}

export function snoozeBackupNudge(days = 3) {
  write({ snoozeUntil: Date.now() + days * DAY });
}

// Returns null (no nudge) or { neverBackedUp, daysSince }.
export function backupNudge() {
  const id = getCurrentProfileId();
  if (!id || getProfileCloudInfo(id)) return null; // cloud-synced = already backed up
  const d = getData();
  // Don't nag someone who has barely used the app.
  if (d.sessions.length + d.food.length + d.bodyWeight.length < 5) return null;
  const { lastAt, snoozeUntil } = read();
  if (snoozeUntil && snoozeUntil > Date.now()) return null;
  if (lastAt && Date.now() - lastAt < 14 * DAY) return null;
  return { neverBackedUp: !lastAt, daysSince: lastAt ? Math.floor((Date.now() - lastAt) / DAY) : null };
}
