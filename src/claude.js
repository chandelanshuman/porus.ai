const video = document.querySelector("video");
const languages = document.querySelectorAll("[data-language]");
for (const button of languages) {
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    const playing = !video.paused;
    const time = video.currentTime;
    const language = button.dataset.language;
    const media = "/media/porus-revoice-" + language;
    video.poster = media + "-poster.jpg";
    video.src = media + ".mp4";
    video.setAttribute("aria-label", button.textContent);
    const track = video.querySelector("track");
    track.srclang = language === "english" ? "en" : "hi";
    track.label = language === "english" ? "English" : "Hindi";
    track.src = media + ".vtt";
    video.currentTime = time;
    for (const option of languages) option.setAttribute("aria-pressed", String(option === button));
    if (playing) video.play().catch(() => {});
  });
}

const minutes = document.querySelector("#minutes");
const output = document.querySelector("output");
const form = document.querySelector("form");
const status = form.querySelector("[role=status]");
const api = import.meta.env.VITE_BETA_API || "/api/beta";
let pending;
async function updateQuote() {
  pending?.abort();
  if (!minutes.validity.valid) {
    output.textContent = "Enter 1–600 whole minutes.";
    return;
  }
  pending = new AbortController();
  output.textContent = "Calculating…";
  try {
    const response = await fetch(api + "/quote?minutes=" + minutes.valueAsNumber, {
      signal: pending.signal,
    });
    if (!response.ok) throw new Error();
    const quote = await response.json();
    output.textContent =
      "₹" + quote.total.toLocaleString("en-IN") + " at ₹" + quote.rate + " per minute";
  } catch (error) {
    if (error.name !== "AbortError")
      output.textContent = "Estimates unavailable. Email hello@porus.ai.";
  }
}
minutes.addEventListener("input", updateQuote);
updateQuote();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = form.querySelector("button");
  submit.disabled = true;
  status.textContent = "Submitting…";
  try {
    const response = await fetch(api + "/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.querySelector("#email").value,
        minutes: minutes.valueAsNumber,
        purpose: form.querySelector("select").value,
        consent: form.querySelector("#consent").checked,
      }),
    });
    if (!response.ok || !(await response.json()).registered) throw new Error();
    status.textContent = "You’re on the waitlist. We’ll email you if selected.";
    submit.hidden = true;
  } catch {
    status.textContent = "Couldn’t save your request. Please retry or email hello@porus.ai.";
    submit.disabled = false;
  }
});
