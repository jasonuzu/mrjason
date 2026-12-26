import { configFromHash, DIFFICULTIES, formatTime } from "./config.js";
import { SoundEngine } from "./audio.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const TAU = Math.PI * 2;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const config = configFromHash();
const tuning = DIFFICULTIES[config.difficulty];
const ui = {
  shell: $("#gameShell"), lock: $("#lockStage"), tilt: $("#lockTilt"), hotspots: $("#hotspots"), spark: $("#orbitSpark"),
  trail: $$("#orbitTrail i"), energy: $$("#energyWeb path"), electric: $$("#electricWeb path"), chapter: $("#chapterCard"), breach: $("#breachProgress"),
  flash: $("#lockFlash"), whiteout: $("#finalWhiteout"), title: $("#titleScreen"), pause: $("#pauseScreen"), result: $("#resultScreen"),
  start: $("#startBtn"), pauseBtn: $("#pauseBtn"), restartBtn: $("#restartBtn"), soundBtn: $("#soundBtn"),
  resume: $("#resumeBtn"), pauseRestart: $("#pauseRestartBtn"), resultPrimary: $("#resultPrimary"),
  resultSecondary: $("#resultSecondary"), hint: $("#hintBtn"), toast: $("#toast"), eventLog: $("#eventLog")
};

let seed = (config.seed || (Date.now() ^ 0x5f3759df)) >>> 0;
function random() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function angleDistance(a, b) { return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); }
function setScreen(element, visible) {
  element.classList.toggle("is-visible", visible);
  element.setAttribute("aria-hidden", String(!visible));
}

const sound = new SoundEngine();

class ParticleField {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.pool = []; this.sprites = new Map();
    this.width = 0; this.height = 0; this.hasDrawn = false;
    for (let i = 0; i < 220; i += 1) this.pool.push({ alive: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: "#e7bd62" });
    this.resize(); window.addEventListener("resize", () => this.resize());
  }
  resize() {
    this.width = window.innerWidth; this.height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(this.width * dpr); this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sprite(color) {
    if (this.sprites.has(color)) return this.sprites.get(color);
    const sprite = document.createElement("canvas"); sprite.width = 48; sprite.height = 48;
    const ctx = sprite.getContext("2d"); const gradient = ctx.createRadialGradient(24, 24, 0, 24, 24, 23);
    gradient.addColorStop(0, "#ffffff"); gradient.addColorStop(0.12, color); gradient.addColorStop(0.35, `${color}88`); gradient.addColorStop(1, `${color}00`);
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 48, 48);
    ctx.strokeStyle = color; ctx.globalAlpha = 0.65; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(24, 8); ctx.lineTo(24, 40); ctx.moveTo(8, 24); ctx.lineTo(40, 24); ctx.stroke();
    this.sprites.set(color, sprite); return sprite;
  }
  emit(x, y, color = "#e7bd62", count = 14, force = 1) {
    if (reducedMotion) return;
    let made = 0;
    for (let i = 0; i < this.pool.length && made < count; i += 1) {
      const p = this.pool[i]; if (p.alive) continue;
      const angle = random() * TAU; const speed = (45 + random() * 185) * force;
      p.alive = true; p.x = x; p.y = y; p.px = x; p.py = y;
      p.vx = Math.cos(angle) * speed; p.vy = Math.sin(angle) * speed - 42;
      p.life = 0; p.max = 0.45 + random() * 0.9; p.size = 0.7 + random() * 2.8; p.color = color; made += 1;
    }
  }
  emitSocket(index, color, count = 16) {
    const socket = socketElements[index]; if (!socket) return;
    const rect = socket.getBoundingClientRect(); this.emit(rect.left + rect.width / 2, rect.top + rect.height / 2, color, count);
  }
  update(dt) {
    let hasLiveParticles = false;
    for (let i = 0; i < this.pool.length; i += 1) {
      if (this.pool[i].alive) { hasLiveParticles = true; break; }
    }
    if (!hasLiveParticles) {
      if (this.hasDrawn) this.ctx.clearRect(0, 0, this.width, this.height);
      this.hasDrawn = false; return;
    }
    this.hasDrawn = true;
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < this.pool.length; i += 1) {
      const p = this.pool[i]; if (!p.alive) continue;
      p.life += dt; if (p.life >= p.max) { p.alive = false; continue; }
      p.px = p.x; p.py = p.y; p.vx *= 1 - dt * 0.65; p.vy += 68 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const alpha = 1 - p.life / p.max;
      this.ctx.globalAlpha = alpha * 0.72; this.ctx.strokeStyle = p.color; this.ctx.lineWidth = Math.max(0.5, p.size * 0.65);
      this.ctx.beginPath(); this.ctx.moveTo(p.px, p.py); this.ctx.lineTo(p.x, p.y); this.ctx.stroke();
      this.ctx.globalAlpha = alpha;
      const size = 9 + p.size * 7;
      this.ctx.drawImage(this.sprite(p.color), p.x - size / 2, p.y - size / 2, size, size);
    }
    this.ctx.globalAlpha = 1; this.ctx.globalCompositeOperation = "source-over";
  }
}
const particles = new ParticleField($("#particleCanvas"));
const socketColors = ["#4aa8ff", "#bd72ff", "#ffe66b", "#48efe4", "#ff5266", "#52f59b"];
const wirePoints = [[43, 44], [59, 44], [69, 59], [62, 74], [39, 74], [32, 57]];
function emitLockPoint(x, y, color, count = 8, force = 1) {
  const rect = ui.lock.getBoundingClientRect();
  particles.emit(rect.left + rect.width * x / 100, rect.top + rect.height * y / 100, color, count, force);
}
if (!reducedMotion) {
  const motes = $("#motes");
  for (let i = 0; i < 16; i += 1) {
    const mote = document.createElement("i");
    mote.style.left = `${random() * 100}%`; mote.style.top = `${random() * 100}%`;
    mote.style.setProperty("--drift", `${(random() - 0.5) * 90}px`);
    mote.style.animationDuration = `${7 + random() * 10}s`; mote.style.animationDelay = `${-random() * 12}s`;
    motes.appendChild(mote);
  }
}

const roman = ["I", "II", "III", "IV", "V", "VI"];
const nodeNames = ["crown", "upper-right", "lower-right", "base", "lower-left", "upper-left"];
const socketElements = [];
for (let i = 0; i < 6; i += 1) {
  const angle = -Math.PI / 2 + i * TAU / 6;
  const button = document.createElement("button");
  button.type = "button"; button.className = "socket"; button.dataset.index = String(i);
  button.setAttribute("aria-label", `Socket ${i + 1}: ${nodeNames[i]}`);
  button.style.setProperty("--x", `${50 + Math.cos(angle) * 20.5}%`);
  button.style.setProperty("--y", `${60 + Math.sin(angle) * 23}%`);
  button.style.setProperty("--base", `${angle * 180 / Math.PI - 90}deg`);
  button.style.setProperty("--socket-color", socketColors[i]);
  button.innerHTML = `<span class="socket-ripple"></span><span class="socket-glint"></span><span class="hold-ring"></span><span class="rune">${roman[i]}</span><span class="dial-ring"><i class="dial-hand"></i></span><span class="target-notch"></span>`;
  button.addEventListener("click", () => playerSocket(i));
  button.addEventListener("pointerdown", (event) => beginGemHold(i, event));
  button.addEventListener("pointerup", () => endGemHold(i));
  button.addEventListener("pointercancel", () => endGemHold(i));
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  button.addEventListener("keydown", (event) => {
    if ([" ", "Enter"].includes(event.key) && !event.repeat) { event.preventDefault(); beginGemHold(i); }
  });
  button.addEventListener("keyup", (event) => {
    if ([" ", "Enter"].includes(event.key)) { event.preventDefault(); endGemHold(i); }
  });
  ui.hotspots.appendChild(button); socketElements.push(button);
}

const electricSparks = ui.electric.map((path, index) => {
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.setAttribute("r", index % 2 ? "0.9" : "1.15"); circle.setAttribute("class", "travelling-charge");
  path.parentNode.appendChild(circle);
  const length = path.getTotalLength();
  return { path, circle, start: path.getPointAtLength(0), end: path.getPointAtLength(length), length };
});
let nextArcRegeneration = 0;
function regenerateElectricArc(arc) {
  const segments = 6; let d = `M${arc.start.x} ${arc.start.y}`;
  const dx = arc.end.x - arc.start.x; const dy = arc.end.y - arc.start.y;
  const magnitude = Math.max(1, Math.hypot(dx, dy));
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments; const jitter = (random() - 0.5) * 4.8;
    const x = arc.start.x + dx * t - dy / magnitude * jitter;
    const y = arc.start.y + dy * t + dx / magnitude * jitter;
    d += ` L${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  d += ` L${arc.end.x} ${arc.end.y}`; arc.path.setAttribute("d", d);
  arc.length = arc.path.getTotalLength();
}
function updateElectricity() {
  if (gameTime >= nextArcRegeneration) {
    electricSparks.forEach(regenerateElectricArc); nextArcRegeneration = gameTime + 115;
  }
  electricSparks.forEach((arc, index) => {
    let progress = (gameTime / 1000 * (0.82 + index * 0.065) + index * 0.16) % 1;
    if (index % 2) progress = 1 - progress;
    const point = arc.path.getPointAtLength(progress * arc.length);
    arc.circle.setAttribute("cx", point.x.toFixed(2)); arc.circle.setAttribute("cy", point.y.toFixed(2));
  });
}

let mode = "title";
let phase = 1;
let score = 1000;
let moves = 0;
let streak = 0;
let hintsLeft = config.hints;
let hintsUsed = 0;
let timeLeft = config.minutes ? config.minutes * 60 : Infinity;
let gameTime = 0;
let sequence = [];
let breachRound = 0;
let inputIndex = 0;
let sequencePlaying = false;
let playbackStart = 0;
let playbackLit = -2;
let dials = [0, 0, 0, 0, 0, 0];
let attuneMode = "power";
let powerOrder = [];
let powered = [false, false, false, false, false, false];
let powerPlayback = false;
let powerPlaybackStart = 0;
let powerDemoLit = -2;
let holdingGem = -1;
let holdStart = 0;
let holdProgress = 0;
let holdCompleted = false;
let suppressClickUntil = 0;
let sealed = [false, false, false, false, false, false];
let orbitAngle = -Math.PI / 2;
let orbitDirection = 1;
let orbitDirectionTarget = 1;
let orbitSpeedNow = 0;
let nextOrbitReverse = Infinity;
let nextWireSpark = 0;
let orbitProfile = null;
let tempoCurrent = 1;
let tempoTarget = 1;
let nextTempoShift = 0;
let pendingAction = "";
let pendingAt = 0;
let finaleStart = 0;
let whiteoutTriggered = false;
let redirectRemaining = 5;
let redirected = false;
let toastTimer = 0;
let lastFrame = performance.now();

function makeOrbitProfile() {
  const spreads = { easy: 0.08, medium: 0.18, hard: 0.25, difficult: 0.32 };
  const spread = spreads[config.difficulty];
  return {
    speedScale: 1 - spread + random() * spread * 2,
    reverseScale: 0.76 + random() * 0.5,
    waveRate: 1.4 + random() * 2.1,
    wavePhase: random() * TAU,
    hueRate: 48 + random() * 70,
    hueOffset: random() * 360
  };
}
function reverseDelay(quick = false) {
  if (!tuning.reverseMin) return Infinity;
  const progress = sealed.filter(Boolean).length / 6;
  if (quick) return (600 + random() * 650) * Math.max(0.55, 1 - progress * 0.4);
  const acceleration = Math.max(0.38, 1 - progress * 0.58);
  return (tuning.reverseMin + random() * (tuning.reverseMax - tuning.reverseMin)) * orbitProfile.reverseScale * acceleration;
}
function scheduleTempoTarget() {
  const progress = sealed.filter(Boolean).length / 6;
  const surge = random() < 0.2 + progress * 0.25 ? tuning.tempo * (0.65 + progress * 0.45) : 0;
  tempoTarget = Math.max(0.28, 1 + (random() * 2 - 1) * tuning.tempo * (1 + progress * 0.5) + surge);
  const intervalScale = Math.max(0.42, 1 - progress * 0.56);
  nextTempoShift = gameTime + (tuning.shiftMin + random() * (tuning.shiftMax - tuning.shiftMin)) * intervalScale;
}

const phaseContent = {
  1: {
    overline: "TRIAL I · THE FACE", title: "Wake the runes",
    instruction: "Watch the six sockets. Repeat their awakening sequence to release the face.",
    tip: "A mistake replays the sequence and costs four seconds.", caption: "LISTEN. WATCH. REPEAT.", mechanism: "FACE BOUND"
  },
  2: {
    overline: "TRIAL II · THE HEART", title: "Attune the conduits",
    instruction: "Turn every glowing hand inward. Each collar also turns its two neighbouring collars.",
    tip: "Cyan hands are aligned. Every scramble has a solution.", caption: "SIX COLLARS. ONE CIRCUIT.", mechanism: "CORE EXPOSED"
  },
  3: {
    overline: "TRIAL III · THE SEAL", title: "Catch the light",
    instruction: "The face is restored. Strike each socket as the travelling spark crosses its ring.",
    tip: "The spark surges, slows, and may reverse. Follow its rhythm, not its speed.", caption: "SEAL ALL SIX SOCKETS", mechanism: "ASCENDING"
  }
};

function applyConfig() {
  document.title = `${config.title} — Clockwork Puzzle`;
  $("#gameTitle").textContent = config.title;
  $("#difficultyLabel").textContent = tuning.label;
  $("#titleTime").textContent = "";
  ui.soundBtn.classList.toggle("is-muted", sound.muted);
  ui.soundBtn.setAttribute("aria-label", sound.muted ? "Unmute sound" : "Mute sound");
  updateSoundIcon();
  updateAllUI();
}

function updateSoundIcon() {
  ui.soundBtn.classList.toggle("is-muted", sound.muted);
  ui.soundBtn.setAttribute("aria-label", sound.muted ? "Unmute sound" : "Mute sound");
  ui.soundBtn.title = sound.muted ? "Unmute (M)" : "Mute (M)";
  $("#ambientSound").classList.toggle("is-muted", sound.muted);
  $("#ambientSound").setAttribute("aria-label", sound.muted ? "Unmute sound" : "Mute sound");
}

function updateBreachProgress() {
  ui.breach.classList.toggle("is-hidden", phase !== 1);
  [...ui.breach.children].forEach((pip, index) => {
    pip.classList.toggle("is-complete", index < breachRound || (index === breachRound && inputIndex >= sequence.length && sequence.length > 0));
    pip.classList.toggle("is-current", index === breachRound && inputIndex < sequence.length);
  });
}

function updateAllUI() {
  $("#scoreDisplay").textContent = String(Math.max(0, Math.round(score)));
  $("#movesDisplay").textContent = String(moves);
  $("#hintsDisplay").textContent = String(hintsUsed);
  $("#hintCount").textContent = String(hintsLeft);
  $("#streakDisplay").textContent = streak ? `${streak}×` : "—";
  const timeDisplay = $("#timeDisplay");
  timeDisplay.textContent = formatTime(timeLeft);
  timeDisplay.classList.toggle("is-low", Number.isFinite(timeLeft) && timeLeft <= 30 && mode === "playing");
  ui.hint.disabled = mode !== "playing" || hintsLeft <= 0 || Boolean(pendingAction) || (phase === 1 && sequencePlaying);
  updateCharge(); updateBreachProgress();
}

function updatePhaseUI() {
  const content = phaseContent[phase];
  $("#stageOverline").textContent = content.overline;
  $("#stageTitle").textContent = content.title;
  $("#instruction").textContent = content.instruction;
  $("#stageTip").textContent = content.tip;
  $("#captionText").textContent = content.caption;
  $("#mechanismLabel").textContent = content.mechanism;
  ui.lock.className = `lock-stage stage-${phase}`;
  const brief = $(".brief-panel"); brief.classList.remove("stage-enter"); void brief.offsetWidth; brief.classList.add("stage-enter");
  $$(".phase").forEach((element) => {
    const value = Number(element.dataset.phase);
    element.classList.toggle("is-current", value === phase);
    element.classList.toggle("is-complete", value < phase || mode === "victory");
  });
  $$(".phase-track>i").forEach((line, index) => line.classList.toggle("is-complete", index + 1 < phase || mode === "victory"));
  updateInputLabel(); updateCharge();
}

function updateInputLabel() {
  if (phase === 1) {
    $("#inputLabel").textContent = sequencePlaying ? "REMEMBER THE SEQUENCE" : pendingAction ? "FACE RELEASED" : "REPEAT THE SEQUENCE";
    $("#inputProgress").textContent = sequencePlaying ? `${sequence.length} RUNES` : `${inputIndex} / ${sequence.length}`;
  } else if (phase === 2) {
    const aligned = dials.filter((value) => value === 0).length;
    $("#inputLabel").textContent = pendingAction ? "CIRCUIT COMPLETE" : "COLLARS ALIGNED";
    $("#inputProgress").textContent = `${aligned} / 6`;
  } else {
    const count = sealed.filter(Boolean).length;
    $("#inputLabel").textContent = pendingAction ? "SEAL RESTORED" : "SOCKETS SEALED";
    $("#inputProgress").textContent = `${count} / 6`;
  }
}

function updateCharge() {
  let count = 0;
  let label = "Sockets silent";
  if (phase === 1) { count = inputIndex; label = sequencePlaying ? "Runes awakening" : "Runes remembered"; }
  if (phase === 2) { count = dials.filter((value) => value === 0).length; label = "Collars aligned"; }
  if (phase === 3) { count = sealed.filter(Boolean).length; label = "Sockets sealed"; }
  $$("#chargeMeter i").forEach((bar, index) => bar.classList.toggle("is-charged", index < count));
  $("#chargeValue").textContent = `${count} / 6`;
  $("#chargeLabel").textContent = label;
}

function logEvent(message) { ui.eventLog.textContent = message; }
function toast(message) {
  clearTimeout(toastTimer); ui.toast.textContent = message; ui.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => ui.toast.classList.remove("is-visible"), 1900);
}
function flashLock() {
  ui.flash.classList.remove("fire"); void ui.flash.offsetWidth; ui.flash.classList.add("fire");
}
function shakeLock() {
  ui.lock.classList.remove("shake"); void ui.lock.offsetWidth; ui.lock.classList.add("shake");
}
function pulseSocket(index, className, duration = 260) {
  const socket = socketElements[index]; socket.classList.remove(className); void socket.offsetWidth;
  socket.classList.add(className); window.setTimeout(() => socket.classList.remove(className), duration);
}

function startSequence(delay = 700) {
  sequencePlaying = true; inputIndex = 0; playbackStart = gameTime + delay; playbackLit = -2;
  updateAllUI(); updateInputLabel();
}

function setPlaybackLight(active) {
  if (active === playbackLit) return;
  playbackLit = active;
  socketElements.forEach((socket, index) => socket.classList.toggle("is-lit", index === active));
  if (active >= 0) {
    sound.rune(active, true);
    if (mode === "playing") particles.emitSocket(active, socketColors[active], 9);
  }
}

function updateSequencePlayback() {
  if (!sequencePlaying || phase !== 1) return;
  const elapsed = gameTime - playbackStart;
  const step = { easy: 760, medium: 660, hard: 570, difficult: 500 }[config.difficulty];
  let active = -1;
  if (elapsed >= 0) {
    const index = Math.floor(elapsed / step);
    if (index < sequence.length && elapsed % step < 430) active = sequence[index];
  }
  setPlaybackLight(active);
  if (elapsed >= sequence.length * step + 180) {
    sequencePlaying = false; setPlaybackLight(-1);
    logEvent("The runes are yours to command."); updateAllUI(); updateInputLabel();
  }
}

function gemHoldDuration() {
  return { easy: 500, medium: 700, hard: 850, difficult: 1000 }[config.difficulty];
}
function startPowerDemo(delay = 900) {
  powerPlayback = true; powerPlaybackStart = gameTime + delay; powerDemoLit = -2;
  holdingGem = -1; holdProgress = 0; holdCompleted = false;
  socketElements.forEach((socket) => { socket.classList.remove("is-holding"); socket.style.setProperty("--hold-progress", "0"); });
}
function beginPowerSequence() {
  attuneMode = "power"; powered = [false, false, false, false, false, false];
  powerOrder = [0, 1, 2, 3, 4, 5];
  for (let i = 5; i > 0; i -= 1) {
    const other = Math.floor(random() * (i + 1)); [powerOrder[i], powerOrder[other]] = [powerOrder[other], powerOrder[i]];
  }
  startPowerDemo(1700);
}
function setPowerDemoLight(active) {
  if (active === powerDemoLit) return;
  powerDemoLit = active;
  socketElements.forEach((socket, index) => socket.classList.toggle("is-power-demo", index === active));
  if (active >= 0) { sound.rune(active, true); particles.emitSocket(active, socketColors[active], 10); }
}
function beginGemHold(index, event) {
  if (mode !== "playing" || phase !== 2 || attuneMode !== "power" || powerPlayback || powered[index] || holdingGem >= 0) return;
  if (event) {
    event.preventDefault();
    try { socketElements[index].setPointerCapture(event.pointerId); } catch (_) { /* pointer capture is optional */ }
  }
  holdingGem = index; holdStart = gameTime; holdProgress = 0; holdCompleted = false;
  socketElements[index].classList.add("is-holding");
  socketElements[index].style.setProperty("--hold-progress", "0");
  sound.charge(index, gemHoldDuration() / 1000);
}
function clearGemHold() {
  if (holdingGem >= 0) {
    socketElements[holdingGem].classList.remove("is-holding");
    socketElements[holdingGem].style.setProperty("--hold-progress", "0");
  }
  holdingGem = -1; holdProgress = 0;
}
function endGemHold(index) {
  if (holdingGem !== index) return;
  suppressClickUntil = performance.now() + 350;
  clearGemHold();
}
function completeGemHold(index) {
  holdCompleted = true; suppressClickUntil = performance.now() + 450;
  const expected = powerOrder[powered.filter(Boolean).length];
  if (index === expected) {
    powered[index] = true; socketElements[index].classList.add("is-powered");
    sound.seal(index, powered.filter(Boolean).length); particles.emitSocket(index, socketColors[index], 30); flashLock();
    if (powered.every(Boolean)) {
      attuneMode = "align"; ui.lock.classList.add("attune-align"); sound.success(); renderDials();
    }
  } else {
    powered = [false, false, false, false, false, false];
    socketElements.forEach((socket) => socket.classList.remove("is-powered"));
    sound.error(); pulseSocket(index, "is-wrong", 450); shakeLock(); startPowerDemo(1000);
  }
  clearGemHold();
}
function updateAttunePower() {
  if (phase !== 2 || attuneMode !== "power") return;
  if (powerPlayback) {
    const elapsed = gameTime - powerPlaybackStart; const step = 570;
    let active = -1;
    if (elapsed >= 0) {
      const index = Math.floor(elapsed / step);
      if (index < powerOrder.length && elapsed % step < 350) active = powerOrder[index];
    }
    setPowerDemoLight(active);
    if (elapsed >= powerOrder.length * step + 200) { powerPlayback = false; setPowerDemoLight(-1); }
  }
  if (holdingGem >= 0 && !holdCompleted && !powerPlayback) {
    holdProgress = Math.min(1, (gameTime - holdStart) / gemHoldDuration());
    socketElements[holdingGem].style.setProperty("--hold-progress", String(holdProgress));
    if (holdProgress >= 1) completeGemHold(holdingGem);
  }
}

function scrambleDials() {
  dials = [0, 0, 0, 0, 0, 0];
  const activeCount = { easy: 3, medium: 4, hard: 5, difficult: 6 }[config.difficulty];
  const indices = [0, 1, 2, 3, 4, 5];
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const other = Math.floor(random() * (i + 1)); [indices[i], indices[other]] = [indices[other], indices[i]];
  }
  for (let i = 0; i < activeCount; i += 1) dials[indices[i]] = 1 + Math.floor(random() * 3);
  renderDials();
}

function rotateCollar(index) {
  dials[index] = (dials[index] + 1) % 4;
}

function renderDials() {
  socketElements.forEach((socket, index) => {
    socket.querySelector(".dial-hand").style.setProperty("--turn", `${dials[index] * 90}deg`);
    socket.classList.toggle("is-aligned", dials[index] === 0);
    ui.energy[index].classList.toggle("is-active", attuneMode === "align" && dials[index] === 0);
  });
  ui.lock.style.setProperty("--charge", String(dials.filter((value) => value === 0).length / 6));
  updateAllUI(); updateInputLabel();
}

function playerSocket(index) {
  if (mode !== "playing" || pendingAction || index < 0 || index > 5 || performance.now() < suppressClickUntil) return;
  sound.ensure();
  if (phase === 1) {
    if (sequencePlaying) return;
    moves += 1;
    if (sequence[inputIndex] === index) {
      inputIndex += 1; streak += 1; score += 90 + streak * 12;
      sound.rune(index); pulseSocket(index, "is-correct", 420); particles.emitSocket(index, socketColors[index], 24);
      logEvent(`${roman[index]} answers the call.`);
      if (inputIndex >= sequence.length) {
        if (breachRound < 2) {
          breachRound += 1; score += 350; sound.success(); flashLock();
          sequence = Array.from({ length: 4 + breachRound }, () => Math.floor(random() * 6));
          startSequence(1250);
        } else completePhase(2);
      }
    } else {
      score = Math.max(0, score - 120); streak = 0;
      if (Number.isFinite(timeLeft)) timeLeft = Math.max(0, timeLeft - 4);
      sound.error(); pulseSocket(index, "is-wrong"); shakeLock();
      logEvent("Discord. The awakening pattern returns."); startSequence(550);
    }
  } else if (phase === 2) {
    if (attuneMode !== "align") return;
    moves += 1; rotateCollar(index);
    const aligned = dials.filter((value) => value === 0).length;
    sound.ratchet(index, dials[index] === 0); particles.emitSocket(index, socketColors[index], dials[index] === 0 ? 22 : 10);
    score = Math.max(0, score - 4); streak = aligned;
    logEvent(aligned === 6 ? "The circuit sings as one." : `${aligned} of 6 conduits now face the heart.`);
    renderDials();
    if (aligned === 6) completePhase(3);
  } else {
    if (sealed[index]) return;
    moves += 1;
    const nodeAngle = -Math.PI / 2 + index * TAU / 6;
    if (angleDistance(orbitAngle, nodeAngle) <= tuning.window) {
      sealed[index] = true; streak += 1; score += 220 + streak * 25;
      socketElements[index].classList.add("is-sealed");
      ui.energy[index].classList.add("is-active");
      sound.seal(index, sealed.filter(Boolean).length);
      particles.emitSocket(index, socketColors[index], 42); flashLock();
      logEvent(`${roman[index]} is sealed. The spark quickens.`);
      if (sealed.every(Boolean)) {
        pendingAction = "win"; pendingAt = gameTime + 2400; finaleStart = gameTime; whiteoutTriggered = false;
        ui.lock.classList.add("is-opening");
        for (let i = 0; i < 6; i += 1) particles.emitSocket(i, socketColors[i], 18);
      }
    } else {
      score = Math.max(0, score - 90); streak = 0;
      if (Number.isFinite(timeLeft)) timeLeft = Math.max(0, timeLeft - 3);
      sound.error(); pulseSocket(index, "is-wrong"); shakeLock();
      logEvent("Too far from the light. Wait for the crossing.");
    }
  }
  updateAllUI(); updateInputLabel();
}

function completePhase(next) {
  score += 650; pendingAction = `phase-${next}`; pendingAt = gameTime + 950;
  sound.success(); flashLock(); ui.lock.classList.add("is-releasing");
  logEvent(next === 2 ? "The face releases its hold." : "The heart is attuned. Restore the face.");
  for (let i = 0; i < 6; i += 1) particles.emitSocket(i, socketColors[i], 22);
  updateAllUI(); updateInputLabel();
}

function showChapter() {
  $("#chapterNumber").textContent = `TRIAL ${roman[phase - 1]}`;
  $("#chapterTitle").textContent = phase === 2 ? "ATTUNE THE HEART" : "RESTORE THE SEAL";
  ui.chapter.classList.remove("is-visible"); void ui.chapter.offsetWidth; ui.chapter.classList.add("is-visible");
  window.setTimeout(() => ui.chapter.classList.remove("is-visible"), 1350);
}

function releasePressure() {
  ui.lock.classList.add("is-steaming");
  sound.steamRelease(); flashLock();
  wirePoints.forEach((point, index) => emitLockPoint(point[0], point[1], index % 2 ? "#c9fbff" : socketColors[index], 14, 1.35));
  nextWireSpark = gameTime + 160;
}

function setPhase(next) {
  phase = next; pendingAction = ""; streak = 0;
  sound.setScene("playing", phase);
  if (phase === 2) window.setTimeout(() => { if (phase === 2 && mode === "playing") showChapter(); }, 1600);
  else showChapter();
  socketElements.forEach((socket) => socket.classList.remove("is-lit", "is-correct", "is-wrong", "is-hinted"));
  if (phase === 2) {
    scrambleDials(); beginPowerSequence(); sound.stage();
    logEvent("Power the gems in the demonstrated order.");
  } else if (phase === 3) {
    sealed = [false, false, false, false, false, false]; orbitAngle = -Math.PI / 2;
    orbitDirection = 1; orbitDirectionTarget = 1; orbitProfile = makeOrbitProfile();
    tempoCurrent = 1; tempoTarget = 1; nextTempoShift = gameTime + 450;
    nextOrbitReverse = gameTime + reverseDelay();
    socketElements.forEach((socket) => socket.classList.remove("is-sealed", "is-aligned", "is-powered", "is-power-demo", "is-holding"));
    ui.energy.forEach((line) => line.classList.remove("is-active"));
    sound.stage(); logEvent("The spark is moving. Strike at each crossing.");
  }
  updatePhaseUI(); updateAllUI();
  if (phase === 2) releasePressure();
}

function solveDialHint() {
  return dials.findIndex((value) => value !== 0);
}

function useHint() {
  if (mode !== "playing" || hintsLeft <= 0 || pendingAction || (phase === 1 && sequencePlaying)) return;
  hintsLeft -= 1; hintsUsed += 1; score = Math.max(0, score - 200);
  let index = -1;
  if (phase === 1) {
    startSequence(300); logEvent("The face repeats its secret."); toast("Sequence replayed");
  } else {
    if (phase === 2) index = solveDialHint();
    else {
      let nearest = Infinity;
      sealed.forEach((isSealed, i) => {
        if (isSealed) return;
        const node = -Math.PI / 2 + i * TAU / 6;
        const distance = (node - orbitAngle + TAU * 2) % TAU;
        if (distance < nearest) { nearest = distance; index = i; }
      });
    }
    if (index >= 0) {
      socketElements[index].classList.add("is-hinted");
      window.setTimeout(() => socketElements[index].classList.remove("is-hinted"), 1800);
      logEvent(phase === 2 ? `Turn the ${nodeNames[index]} collar next.` : `Watch the ${nodeNames[index]} socket.`);
      toast(phase === 2 ? `Try the ${nodeNames[index]} collar` : `Next: ${nodeNames[index]} socket`);
    }
  }
  updateAllUI();
}

function startGame() {
  mode = "playing"; document.body.classList.add("is-playing"); phase = 1; score = 1000; moves = 0; streak = 0;
  hintsLeft = config.hints; hintsUsed = 0; timeLeft = config.minutes ? config.minutes * 60 : Infinity;
  gameTime = 0; inputIndex = 0; sequencePlaying = false; pendingAction = ""; redirected = false;
  breachRound = 0;
  sequence = Array.from({ length: 4 }, () => Math.floor(random() * 6));
  dials = [0, 0, 0, 0, 0, 0]; sealed = [false, false, false, false, false, false];
  attuneMode = "power"; powerOrder = []; powered = [false, false, false, false, false, false];
  powerPlayback = false; holdingGem = -1; holdProgress = 0; holdCompleted = false; suppressClickUntil = 0;
  orbitDirection = 1; orbitDirectionTarget = 1; orbitSpeedNow = 0; nextOrbitReverse = Infinity; nextWireSpark = 0;
  orbitProfile = null; tempoCurrent = 1; tempoTarget = 1; nextTempoShift = 0; nextArcRegeneration = 0;
  socketElements.forEach((socket) => socket.classList.remove("is-lit", "is-correct", "is-wrong", "is-hinted", "is-aligned", "is-sealed", "is-near", "is-hot", "is-powered", "is-power-demo", "is-holding"));
  ui.energy.forEach((line) => line.classList.remove("is-active"));
  ui.chapter.classList.remove("is-visible"); ui.result.classList.remove("is-victory", "is-failure");
  ui.whiteout.classList.remove("is-active"); finaleStart = 0; whiteoutTriggered = false;
  ui.spark.style.opacity = "1"; ui.trail.forEach((trail) => { trail.style.opacity = ""; });
  setScreen(ui.title, false); setScreen(ui.pause, false); setScreen(ui.result, false);
  ui.pauseBtn.disabled = false; ui.restartBtn.disabled = false;
  sound.startRitual(); logEvent("The first pattern is forming.");
  updatePhaseUI(); startSequence(900); updateAllUI(); lastFrame = performance.now();
}

function togglePause(forcePause = false) {
  if (mode === "playing") {
    mode = "paused"; sound.setScene("paused", phase); document.body.classList.add("is-paused"); setScreen(ui.pause, true);
    ui.resume.focus(); updateAllUI();
  } else if (mode === "paused" && !forcePause) {
    mode = "playing"; sound.setScene("playing", phase); document.body.classList.remove("is-paused"); setScreen(ui.pause, false);
    lastFrame = performance.now(); ui.pauseBtn.focus(); updateAllUI();
  }
}

function returnToTitle() {
  mode = "title"; pendingAction = ""; sound.setScene("title", 1); document.body.classList.remove("is-paused", "is-playing");
  setScreen(ui.result, false); setScreen(ui.pause, false); setScreen(ui.title, true);
  ui.pauseBtn.disabled = true; ui.restartBtn.disabled = true; ui.start.focus();
}

function winGame() {
  mode = "victory"; pendingAction = ""; score += Number.isFinite(timeLeft) ? Math.round(timeLeft * 20) : 1500;
  redirectRemaining = 5; redirected = false; sound.win(); flashLock(); ui.result.classList.add("is-victory");
  const rect = ui.lock.getBoundingClientRect();
  particles.emit(rect.left + rect.width / 2, rect.top + rect.height * 0.6, "#73e7dd", 100, 2.2);
  ui.pauseBtn.disabled = true; ui.restartBtn.disabled = false;
  $("#resultOverline").textContent = "THE SIXFOLD SEAL IS WHOLE";
  $("#resultTitle").textContent = "The relic answers.";
  $("#resultCopy").textContent = "Every rune burns as one. The way beyond is opening.";
  $("#resultStats").style.display = "grid";
  $("#finalScore").textContent = String(Math.round(score));
  $("#finalTime").textContent = formatTime(timeLeft);
  $("#finalMoves").textContent = String(moves);
  ui.resultPrimary.querySelector("span").textContent = "CONTINUE";
  $("#redirectNote").textContent = "Continuing in 5 seconds…";
  $("#redirectNote").style.display = "block";
  ui.resultSecondary.textContent = "Play again";
  updatePhaseUI(); updateAllUI(); redirectNow();
}

function loseGame() {
  mode = "gameover"; pendingAction = ""; sound.lose(); ui.result.classList.add("is-failure"); ui.pauseBtn.disabled = true;
  $("#resultOverline").textContent = "THE RITUAL HAS COLLAPSED";
  $("#resultTitle").textContent = "The seal resets.";
  $("#resultCopy").textContent = "The last ember fades, but the relic will let you try again.";
  $("#resultStats").style.display = "grid";
  $("#finalScore").textContent = String(Math.round(score)); $("#finalTime").textContent = "00:00"; $("#finalMoves").textContent = String(moves);
  ui.resultPrimary.querySelector("span").textContent = "TRY AGAIN";
  $("#redirectNote").style.display = "none"; ui.resultSecondary.textContent = "Return to title";
  setScreen(ui.result, true); updateAllUI(); ui.resultPrimary.focus();
}

function redirectNow() {
  if (redirected) return; redirected = true; $("#redirectNote").textContent = "Opening the way…";
  window.location.assign(config.destination);
}

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (mode === "playing") {
    gameTime += dt * 1000;
    if (Number.isFinite(timeLeft)) {
      timeLeft = Math.max(0, timeLeft - dt);
      if (timeLeft <= 0) loseGame();
    }
    if (mode === "playing") {
      updateSequencePlayback(); updateAttunePower();
      if (pendingAction && gameTime >= pendingAt) {
        const action = pendingAction; pendingAction = "";
        if (action === "win") winGame();
        else setPhase(Number(action.split("-")[1]));
      }
      if (phase === 2) updateElectricity();
      if (phase === 2 && !pendingAction && gameTime >= nextWireSpark) {
        const point = wirePoints[Math.floor(random() * wirePoints.length)];
        emitLockPoint(point[0], point[1], "#c9fbff", 5, 0.7);
        if (random() > 0.38) sound.electric(undefined, (point[0] - 50) / 40);
        nextWireSpark = gameTime + 220 + random() * 360;
      }
      if (phase === 3 && !pendingAction) {
        if (gameTime >= nextOrbitReverse) {
          const sealedProgress = sealed.filter(Boolean).length / 6;
          const quickDoubleReverse = random() < Math.min(0.65, tuning.doubleReverse + sealedProgress * 0.25);
          orbitDirectionTarget *= -1;
          sound.reverse(orbitDirectionTarget); logEvent(orbitDirectionTarget < 0 ? "The spark reverses against the clock." : "The spark surges clockwise again.");
          ui.lock.classList.remove("is-reversing"); void ui.lock.offsetWidth; ui.lock.classList.add("is-reversing");
          window.setTimeout(() => ui.lock.classList.remove("is-reversing"), 650);
          emitLockPoint(50 + Math.cos(orbitAngle) * 20.5, 60 + Math.sin(orbitAngle) * 23, "#ffe66b", 24, 1.2);
          nextOrbitReverse = gameTime + reverseDelay(quickDoubleReverse);
        }
        if (gameTime >= nextTempoShift) scheduleTempoTarget();
        tempoCurrent += (tempoTarget - tempoCurrent) * Math.min(1, dt * 4.5);
        orbitDirection += (orbitDirectionTarget - orbitDirection) * Math.min(1, dt * 9.5);
        const seconds = gameTime / 1000;
        const tempoWave = Math.sin(seconds * orbitProfile.waveRate + orbitProfile.wavePhase) * tuning.tempo * 0.16;
        const tempoFactor = Math.max(0.28, tempoCurrent + tempoWave);
        const sealedCount = sealed.filter(Boolean).length;
        const sealedProgress = sealedCount / 6;
        const escalation = 1 + Math.pow(sealedProgress, 1.55) * 1.2;
        const baseCeiling = { easy: 0.9, medium: 1.65, hard: 2.2, difficult: 2.65 }[config.difficulty];
        const speedCeiling = baseCeiling * (1 + sealedProgress * 0.3);
        const rawSpeed = tuning.orbitSpeed * escalation * orbitProfile.speedScale * tempoFactor * orbitDirection;
        orbitSpeedNow = Math.sign(rawSpeed) * Math.min(speedCeiling, Math.abs(rawSpeed));
        orbitAngle = (orbitAngle + orbitSpeedNow * dt + TAU) % TAU;
      }
      if (phase === 3) {
        const radius = ui.lock.clientWidth;
        let x = Math.cos(orbitAngle) * radius * 0.205;
        let y = Math.sin(orbitAngle) * radius * 0.23;
        let sparkScale = 1;
        if (pendingAction === "win") {
          const finaleProgress = Math.min(1, (gameTime - finaleStart) / 1400);
          const inward = 1 - Math.pow(1 - finaleProgress, 3);
          x *= 1 - inward; y *= 1 - inward; sparkScale = 1 + finaleProgress * 2.6;
          ui.trail.forEach((trail) => { trail.style.opacity = String(1 - finaleProgress); });
          if (finaleProgress > 0.25) ui.lock.style.setProperty("--spark-color", "#ffffff");
          if (finaleProgress > 0.56 && !whiteoutTriggered) {
            whiteoutTriggered = true; ui.whiteout.classList.add("is-active");
            emitLockPoint(50, 60, "#ffffff", 140, 2.8); sound.success(); flashLock();
          }
        } else {
          const colorEscalation = 1 + sealed.filter(Boolean).length / 6 * 1.6;
          const sparkHue = (orbitProfile.hueOffset + gameTime / 1000 * orbitProfile.hueRate * colorEscalation) % 360;
          ui.lock.style.setProperty("--spark-color", `hsl(${sparkHue} 96% 69%)`);
        }
        ui.spark.style.transform = `translate(${x}px, ${y}px) scale(${sparkScale})`;
        const motionDirection = orbitDirectionTarget < 0 ? -1 : 1;
        ui.spark.style.setProperty("--tangent", `${Math.atan2(motionDirection * 0.23 * Math.cos(orbitAngle), motionDirection * -0.205 * Math.sin(orbitAngle))}rad`);
        ui.trail.forEach((trail, index) => {
          const past = orbitAngle - motionDirection * (index + 1) * 0.065;
          trail.style.transform = `translate(${Math.cos(past) * radius * 0.205}px, ${Math.sin(past) * radius * 0.23}px)`;
        });
        socketElements.forEach((socket, index) => {
          if (sealed[index]) { socket.classList.remove("is-near", "is-hot"); return; }
          const distance = angleDistance(orbitAngle, -Math.PI / 2 + index * TAU / 6);
          socket.classList.toggle("is-near", distance < tuning.window * 2.5);
          socket.classList.toggle("is-hot", distance < tuning.window);
        });
      }
      $("#timeDisplay").textContent = formatTime(timeLeft);
      $("#timeDisplay").classList.toggle("is-low", Number.isFinite(timeLeft) && timeLeft <= 30);
    }
  } else if (mode === "victory" && !redirected) {
    redirectRemaining -= dt;
    $("#redirectNote").textContent = `Continuing in ${Math.max(0, Math.ceil(redirectRemaining))} seconds…`;
    if (redirectRemaining <= 0) redirectNow();
  }
  particles.update(dt);
  requestAnimationFrame(frame);
}

ui.start.addEventListener("click", startGame);
$("#keyholeStart").addEventListener("click", startGame);
$("#ambientSound").addEventListener("click", () => { sound.toggle(); updateSoundIcon(); });
ui.pauseBtn.addEventListener("click", () => togglePause());
ui.restartBtn.addEventListener("click", startGame);
ui.resume.addEventListener("click", () => togglePause());
ui.pauseRestart.addEventListener("click", startGame);
ui.hint.addEventListener("click", useHint);
ui.resultPrimary.addEventListener("click", () => {
  if (mode === "victory") redirectNow();
  else if (mode === "gameover") startGame();
});
ui.resultSecondary.addEventListener("click", () => {
  if (mode === "victory") startGame();
  else returnToTitle();
});
ui.soundBtn.addEventListener("click", () => { sound.toggle(); updateSoundIcon(); });

if (!reducedMotion && window.matchMedia("(pointer: fine)").matches) {
  const lockColumn = $(".lock-column");
  lockColumn.addEventListener("pointermove", (event) => {
    const rect = lockColumn.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    ui.tilt.style.transform = `perspective(1100px) rotateX(${-y * 3.5}deg) rotateY(${x * 4.5}deg)`;
  });
  lockColumn.addEventListener("pointerleave", () => { ui.tilt.style.transform = "perspective(1100px) rotateX(0deg) rotateY(0deg)"; });
}
document.addEventListener("pointerover", (event) => {
  if (event.target.closest(".primary-button,.text-button,.icon-button")) sound.hover();
});

window.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const tag = event.target.tagName;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
  if (/^[1-6]$/.test(event.key) && mode === "playing") {
    event.preventDefault(); playerSocket(Number(event.key) - 1); return;
  }
  if (event.key.toLowerCase() === "p" || event.key === "Escape") {
    if (["playing", "paused"].includes(mode)) { event.preventDefault(); togglePause(); }
  } else if (event.key.toLowerCase() === "m") {
    sound.toggle(); updateSoundIcon();
  } else if (event.key.toLowerCase() === "r" && ["playing", "paused", "victory", "gameover"].includes(mode)) {
    startGame();
  } else if (event.code === "Space" && mode === "title" && event.target === document.body) {
    event.preventDefault(); startGame();
  }
});

document.addEventListener("selectstart", (event) => {
  if (!document.body.classList.contains("admin-body")) event.preventDefault();
});
document.addEventListener("contextmenu", (event) => {
  if (!document.body.classList.contains("admin-body")) event.preventDefault();
});
document.addEventListener("dragstart", (event) => {
  if (!document.body.classList.contains("admin-body")) event.preventDefault();
});
document.addEventListener("selectionchange", () => {
  if (document.body.classList.contains("admin-body")) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) selection.removeAllRanges();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && mode === "playing") togglePause(true);
});

window.__sealProbe = () => ({
  ready: true, mode, phase, breachRound, sequence: [...sequence], inputIndex, sequencePlaying,
  dials: [...dials], attuneMode, powerOrder: [...powerOrder], powered: [...powered], powerPlayback, holdProgress,
  sealed: [...sealed], orbitAngle, orbitDirection, orbitDirectionTarget, orbitSpeedNow, moves, score, hintsLeft,
  difficulty: config.difficulty, timeLeft, pendingAction, windowSize: tuning.window,
  audio: { state: sound.context?.state || "not-started", scene: sound.scene, beat: sound.beat, muted: sound.muted }
});
window.__SEAL_READY__ = true;
applyConfig(); updatePhaseUI(); requestAnimationFrame(frame);
