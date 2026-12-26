import { DEFAULT_CONFIG, DIFFICULTIES, encodeConfig, normalizeConfig, normalizeDifficulty } from "./config.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#gameForm");
const titleInput = $("#titleInput");
const destinationInput = $("#destinationInput");
const difficultyInput = $("#difficultyInput");
const shareResult = $("#shareResult");
const shareLink = $("#shareLink");
const formError = $("#formError");
const recentList = $("#recentList");
const storageKey = "sixfold-blueprints-v1";
let currentLink = "";
let entries = loadEntries();
let toastTimer = 0;

titleInput.value = DEFAULT_CONFIG.title;
destinationInput.value = DEFAULT_CONFIG.destination;
difficultyInput.value = DEFAULT_CONFIG.difficulty;
$("#nativeShareBtn").hidden = !navigator.share;

function loadEntries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry.url === "string" && typeof entry.title === "string" && typeof entry.id === "string").slice(0, 10);
  } catch (_) { return []; }
}
function saveEntries() {
  try { localStorage.setItem(storageKey, JSON.stringify(entries)); }
  catch (_) { toast("Link created; browser history could not be saved"); }
}
function readConfig() {
  return normalizeConfig({
    title: titleInput.value,
    destination: destinationInput.value,
    difficulty: difficultyInput.value
  });
}
function makeLink(config) {
  const url = new URL("./index.html", window.location.href);
  url.hash = `g=${encodeConfig(config)}`;
  return url.href;
}
function updatePreview() {
  const config = readConfig();
  $("#previewTitle").textContent = config.title;
  $("#previewDifficulty").textContent = DIFFICULTIES[config.difficulty].label.replace(" RITUAL", "");
}
function validate() {
  formError.textContent = "";
  titleInput.removeAttribute("aria-invalid"); destinationInput.removeAttribute("aria-invalid");
  if (!titleInput.value.trim()) {
    titleInput.setAttribute("aria-invalid", "true"); formError.textContent = "Give your game a title before forging the link."; titleInput.focus(); return false;
  }
  try {
    const url = new URL(destinationInput.value.trim());
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsupported protocol");
  } catch (_) {
    destinationInput.setAttribute("aria-invalid", "true"); formError.textContent = "Enter a complete destination beginning with http:// or https://."; destinationInput.focus(); return false;
  }
  return true;
}
function toast(message) {
  clearTimeout(toastTimer); $("#toast").textContent = message; $("#toast").classList.add("is-visible");
  toastTimer = window.setTimeout(() => $("#toast").classList.remove("is-visible"), 1800);
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      shareLink.value = text; shareLink.select();
      if (!document.execCommand("copy")) throw new Error("Copy unavailable");
    }
    $("#copyBtn").querySelector("span").textContent = "Copied";
    window.setTimeout(() => { $("#copyBtn").querySelector("span").textContent = "Copy"; }, 1400);
    toast("Shared game link copied");
  } catch (_) {
    shareLink.value = text; shareLink.focus(); shareLink.select(); toast("Select and copy the highlighted link");
  }
}
function icon(path) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}
function renderEntries() {
  recentList.replaceChildren();
  $("#emptyRecent").hidden = entries.length > 0;
  $("#clearRecentBtn").hidden = entries.length === 0;
  entries.forEach((entry) => {
    const row = document.createElement("article"); row.className = "recent-item";
    const info = document.createElement("div"); info.className = "recent-info";
    const name = document.createElement("strong"); name.textContent = entry.title;
    const meta = document.createElement("small");
    const date = new Date(entry.created);
    const dateLabel = Number.isNaN(date.getTime()) ? "Saved blueprint" : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
    const difficulty = DIFFICULTIES[normalizeDifficulty(entry.difficulty)].label.replace(" RITUAL", "");
    meta.textContent = `${dateLabel} · ${difficulty}`;
    info.append(name, meta);
    const actions = document.createElement("div"); actions.className = "recent-actions";
    const open = document.createElement("a"); open.href = entry.url; open.target = "_blank"; open.rel = "noopener";
    open.setAttribute("aria-label", `Open ${entry.title}`); open.title = "Open game"; open.innerHTML = icon("M5 12h14M14 7l5 5-5 5");
    const copy = document.createElement("button"); copy.type = "button"; copy.setAttribute("aria-label", `Copy link for ${entry.title}`); copy.title = "Copy link";
    copy.innerHTML = icon("M9 8h10v12H9zM5 16V4h10v4"); copy.addEventListener("click", () => copyText(entry.url));
    const remove = document.createElement("button"); remove.type = "button"; remove.setAttribute("aria-label", `Delete ${entry.title} from recent blueprints`); remove.title = "Remove from history";
    remove.innerHTML = icon("M5 7h14M9 7V4h6v3M8 7l1 13h6l1-13M10 11v5M14 11v5");
    remove.addEventListener("click", () => { entries = entries.filter((item) => item.id !== entry.id); saveEntries(); renderEntries(); toast("Blueprint removed from this browser"); });
    actions.append(open, copy, remove); row.append(info, actions); recentList.appendChild(row);
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validate()) return;
  const config = readConfig();
  if (window.crypto?.getRandomValues) {
    const values = new Uint32Array(1); window.crypto.getRandomValues(values); config.seed = values[0] || Date.now();
  } else config.seed = Math.floor(Math.random() * 4294967295) || Date.now();
  currentLink = makeLink(config);
  shareLink.value = currentLink; $("#openGameBtn").href = currentLink; shareResult.hidden = false;
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: config.title, url: currentLink, difficulty: config.difficulty,
    minutes: config.minutes, created: new Date().toISOString()
  };
  entries = [entry, ...entries.filter((item) => item.url !== currentLink)].slice(0, 10);
  saveEntries(); renderEntries();
  toast("Your shared game is ready");
  shareResult.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
});
[titleInput, destinationInput, difficultyInput].forEach((control) => control.addEventListener("input", updatePreview));
$("#copyBtn").addEventListener("click", () => { if (currentLink) copyText(currentLink); });
$("#nativeShareBtn").addEventListener("click", async () => {
  if (!currentLink || !navigator.share) return;
  try { await navigator.share({ title: titleInput.value.trim(), text: "A clockwork puzzle awaits.", url: currentLink }); }
  catch (error) { if (error.name !== "AbortError") copyText(currentLink); }
});
$("#clearRecentBtn").addEventListener("click", () => { entries = []; saveEntries(); renderEntries(); toast("Recent blueprint history cleared"); });
updatePreview(); renderEntries();
window.__FORGE_READY__ = true;
