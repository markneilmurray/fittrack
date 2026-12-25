// Rest countdown that appears between sets. Uses a wall-clock end time (not a
// decrementing counter) so it stays correct when the phone is locked or the
// PWA is backgrounded — it just catches up when you come back.
import { icons } from "./icons.js";

export function createRestTimer() {
  let endAt = 0;
  let bar = null;
  let tick = null;
  let audio = null;
  let hideTimer = null;

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "rest-bar";
    bar.innerHTML = `
      <div class="rest-bar-label">Rest</div>
      <div class="rest-bar-time" data-rest-time>0:00</div>
      <button type="button" class="rest-bar-btn" data-rest-add="-15">−15</button>
      <button type="button" class="rest-bar-btn" data-rest-add="15">+15</button>
      <button type="button" class="rest-bar-btn rest-bar-skip" data-rest-skip>Skip</button>`;
    bar.querySelectorAll("[data-rest-add]").forEach((b) =>
      b.addEventListener("click", () => {
        endAt = Math.max(Date.now() + 1000, endAt + Number(b.dataset.restAdd) * 1000);
        render();
      })
    );
    bar.querySelector("[data-rest-skip]").addEventListener("click", stop);
    document.body.appendChild(bar);
    return bar;
  }

  function beep() {
    try {
      if (!audio) return;
      for (let i = 0; i < 3; i++) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.value = 0.15;
        osc.connect(gain);
        gain.connect(audio.destination);
        const t = audio.currentTime + i * 0.25;
        osc.start(t);
        osc.stop(t + 0.15);
      }
    } catch {}
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {}
  }

  function render() {
    if (!bar) return;
    const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    const timeEl = bar.querySelector("[data-rest-time]");
    timeEl.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left <= 0 && endAt) {
      endAt = 0;
      clearInterval(tick);
      tick = null;
      bar.classList.add("done");
      bar.querySelector(".rest-bar-label").textContent = "Go!";
      timeEl.textContent = "Rest over";
      beep();
      hideTimer = setTimeout(stop, 4000);
    }
  }

  // Call from a tap handler: browsers only let audio start after a gesture.
  function start(seconds) {
    if (!seconds || seconds <= 0) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume?.();
    } catch {}
    clearTimeout(hideTimer);
    ensureBar();
    bar.classList.remove("done");
    bar.querySelector(".rest-bar-label").textContent = "Rest";
    endAt = Date.now() + seconds * 1000;
    clearInterval(tick);
    tick = setInterval(render, 250);
    render();
  }

  function stop() {
    clearInterval(tick);
    clearTimeout(hideTimer);
    tick = null;
    endAt = 0;
    bar?.remove();
    bar = null;
  }

  return { start, stop };
}
