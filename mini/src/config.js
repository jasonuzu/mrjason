export const DEFAULT_CONFIG = Object.freeze({
  v: 1,
  title: "Sixfold Seal",
  destination: "https://www.google.com/",
  difficulty: "medium",
  seed: 0,
  minutes: 0,
  hints: 3
});

export const DIFFICULTIES = Object.freeze({
  easy: { label: "EASY RITUAL", sequence: 3, scramble: 4, orbitSpeed: 0.58, window: 0.42, tempo: 0.16, shiftMin: 1600, shiftMax: 2400, reverseMin: 0, reverseMax: 0, doubleReverse: 0 },
  medium: { label: "MEDIUM RITUAL", sequence: 4, scramble: 7, orbitSpeed: 0.80, window: 0.34, tempo: 0.42, shiftMin: 900, shiftMax: 1600, reverseMin: 5200, reverseMax: 8000, doubleReverse: 0.06 },
  hard: { label: "HARD RITUAL", sequence: 5, scramble: 9, orbitSpeed: 1.02, window: 0.27, tempo: 0.68, shiftMin: 550, shiftMax: 1150, reverseMin: 2900, reverseMax: 4800, doubleReverse: 0.16 },
  difficult: { label: "DIFFICULT RITUAL", sequence: 6, scramble: 12, orbitSpeed: 1.20, window: 0.22, tempo: 0.92, shiftMin: 320, shiftMax: 750, reverseMin: 1700, reverseMax: 3200, doubleReverse: 0.27 }
});

export function normalizeDifficulty(value) {
  const aliases = { relaxed: "easy", standard: "medium", master: "hard" };
  const difficulty = aliases[value] || value;
  return Object.hasOwn(DIFFICULTIES, difficulty) ? difficulty : DEFAULT_CONFIG.difficulty;
}

export function normalizeConfig(value = {}) {
  const config = { ...DEFAULT_CONFIG };
  if (typeof value.title === "string" && value.title.trim()) {
    config.title = value.title.trim().slice(0, 42);
  }
  config.difficulty = normalizeDifficulty(value.difficulty);
  const seed = Number(value.seed);
  if (Number.isFinite(seed) && seed > 0) config.seed = Math.floor(seed) >>> 0;
  if (Number.isFinite(Number(value.hints))) {
    config.hints = Math.max(0, Math.min(5, Math.round(Number(value.hints))));
  }
  try {
    const url = new URL(value.destination || DEFAULT_CONFIG.destination);
    if (["http:", "https:"].includes(url.protocol)) {
      config.destination = url.href.slice(0, 2048);
    }
  } catch (_) {
    // The safe default remains in force when a shared blueprint is malformed.
  }
  return config;
}

export function encodeConfig(config) {
  const bytes = new TextEncoder().encode(JSON.stringify(normalizeConfig(config)));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decodeConfig(encoded) {
  try {
    const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return normalizeConfig(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (_) {
    return { ...DEFAULT_CONFIG };
  }
}

export function configFromHash(hash = window.location.hash) {
  return hash.startsWith("#g=") ? decodeConfig(hash.slice(3)) : { ...DEFAULT_CONFIG };
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "∞";
  const safe = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}
