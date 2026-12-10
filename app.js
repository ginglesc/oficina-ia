"use strict";
const M = window.OfficeModel;
const $ = id => document.getElementById(id);
const storageKey = "product-factory-office-v1";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
let selected = "orchestrator";
let tasks = [];
let animationPaused = motionQuery.matches;
let storageBlocked = false;
let savedContent = "";
let aiAgent;
let handoff = null;
let flowRunning = false;
const stateLabels = { running: "Simulando", paused: "En pausa", completed: "Finalizada", cancelled: "Cancelada" };

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function announce(text) { $("announcements").textContent = text; }
function persist() {
  if (storageBlocked) return;
  const content = JSON.stringify(tasks);
  if (content === savedContent) return;
  try {
    localStorage.setItem(storageKey, content);
    savedContent = content;
  } catch (error) {
    storageBlocked = true;
    $("storage-warning").textContent = "No se pueden guardar los encargos en este navegador. Puedes seguir probando y descargar los registros antes de cerrar.";
    console.warn("No se pudo guardar el historial de demostración.", error);
  }
}
try {
  const raw = localStorage.getItem(storageKey);
  if (raw) tasks = M.restore(raw);
} catch (error) {
  storageBlocked = true;
  $("storage-warning").textContent = "No se pudo leer el historial. No se ha sobrescrito: esta prueba seguirá sin guardar cambios. Usa «Borrar terminados» para restablecer el historial; los encargos activos de esta prueba se conservarán.";
  console.warn("No se pudo leer el historial de demostración.", error);
}

const appearances = [
  { skin: "#ba805c", hair: "#303b38", style: "short", glasses: true },
  { skin: "#e0b88e", hair: "#754b33", style: "bob", accessory: "scarf" },
  { skin: "#86583e", hair: "#282e32", style: "bun", accessory: "earrings" },
  { skin: "#f1c4a0", hair: "#c7a057", style: "short", beard: true },
  { skin: "#c98d64", hair: "#40332e", style: "long", glasses: true },
  { skin: "#a87150", hair: "#323437", style: "curly", accessory: "tie" },
  { skin: "#e5b790", hair: "#a45438", style: "ponytail", accessory: "earrings" },
  { skin: "#8b624a", hair: "#ded8c2", style: "short", glasses: true, beard: true },
  { skin: "#eac9a2", hair: "#4e3b30", style: "bob", accessory: "scarf", glasses: true }
];
function drawPerson(ctx, x, y, agent, scale = 1, pose = 0) {
  const look = appearances[M.agents.findIndex(item => item.id === agent.id)];
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  const rect = (px, py, width, height, fill) => { ctx.fillStyle = fill; ctx.fillRect(px, py, width, height); };
  if (["long", "bob", "ponytail"].includes(look.style)) rect(-11, -21, 22, look.style === "long" ? 25 : 18, look.hair);
  if (look.style === "bun") rect(-4, -27, 9, 7, look.hair);
  if (look.style === "ponytail") rect(-14, -21, 5, 21, look.hair);
  rect(-7, -22, 14, 5, look.hair);
  if (look.style === "curly") { rect(-10, -23, 5, 7, look.hair); rect(5, -23, 5, 7, look.hair); }
  rect(-9, -17, 18, 10, look.skin);
  rect(-9, -17, 4, 5, look.hair);
  if (look.beard) rect(-5, -10, 12, 4, look.hair);
  rect(4, -15, 2, 2, "#35453d");
  if (look.glasses) { rect(-5, -16, 13, 4, "#243b3b"); rect(-3, -15, 3, 2, "#b9d7ce"); rect(4, -15, 2, 2, "#b9d7ce"); }
  rect(-8, -7, 16, 13, agent.color);
  if (look.accessory === "tie") rect(-1, -6, 3, 10, "#ebd6ac");
  if (look.accessory === "scarf") { rect(-8, -7, 16, 3, "#e6cea8"); rect(-4, -4, 3, 9, "#e6cea8"); }
  if (look.accessory === "earrings") { rect(-10, -10, 2, 3, "#e4bf53"); rect(9, -10, 2, 3, "#e4bf53"); }
  rect(-11, -4 + pose * 2, 3, 9 - pose * 2, look.skin);
  rect(8, -4, 3, pose ? 5 : 9, look.skin);
  rect(-7, 6, 5, pose ? 6 : 8, "#394942");
  rect(2, 6, 5, pose ? 10 : 8, "#394942");
  rect(-8, 13, 6, 3, "#253b38");
  rect(2, pose ? 11 : 13, 6, 3, "#253b38");
  ctx.restore();
}
function avatar(agent) {
  const canvas = element("canvas", "avatar");
  canvas.width = 34; canvas.height = 42;
  canvas.setAttribute("aria-hidden", "true");
  drawPerson(canvas.getContext("2d"), 17, 25, agent);
  return canvas;
}
function agentStatus(id) {
  if (aiAgent === id) return "running";
  if (handoff?.from === id) return "handoff";
  return tasks.find(task => task.agentId === id && ["running", "paused"].includes(task.status))?.status || "available";
}
function selectAgent(id) {
  selected = id;
  $("form-error").textContent = "";
  renderTeam();
  renderSelected();
  drawWorld(performance.now());
}
function renderTeam() {
  const focused = document.activeElement?.closest("[data-agent]")?.dataset.agent;
  const list = $("agent-list");
  list.replaceChildren();
  M.agents.forEach(agent => {
    const status = agentStatus(agent.id);
    const button = element("button", "agent-button");
    button.type = "button";
    button.dataset.agent = agent.id;
    button.dataset.status = status;
    button.setAttribute("aria-pressed", String(agent.id === selected));
    const label = status === "handoff" ? "Entregando documento" : aiAgent === agent.id ? "Trabajando con IA" : status === "available" ? "Disponible" : stateLabels[status];
    button.setAttribute("aria-label", `${agent.name}: ${agent.role}. ${label}`);
    const info = element("span", "agent-info");
    info.append(element("span", "agent-name", agent.name), element("span", "agent-role", agent.role));
    if (status !== "available") info.append(element("span", `agent-activity ${status}`, label));
    button.append(avatar(agent), info, element("span", `agent-state ${status}`));
    button.addEventListener("click", () => selectAgent(agent.id));
    list.append(button);
  });
  if (focused) list.querySelector(`[data-agent="${focused}"]`)?.focus();
}
function renderSelected() {
  const agent = M.getAgent(selected);
  const info = element("div");
  info.append(element("strong", "", agent.name), element("p", "", agent.description));
  $("selected-agent").replaceChildren(avatar(agent), info);
  const suggestion = element("button", "suggestion", agent.example);
  suggestion.type = "button";
  suggestion.addEventListener("click", () => { $("request").value = agent.example; $("request").focus(); });
  $("suggestions").replaceChildren(suggestion);
  $("submit-request").disabled = agentStatus(selected) !== "available" || tasks.length >= M.MAX_TASKS;
  $("submit-ai").disabled = flowRunning || agentStatus(selected) !== "available";
  $("submit-ai").textContent = flowRunning ? "Flujo de IA en curso" : selected === "orchestrator" ? "Crear todos los entregables" : "Crear entregable con IA";
}
function download(task) {
  const blob = new Blob([M.result(task)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url; link.download = `demostracion-${task.agentId}.txt`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function renderActivity() {
  const focused = document.activeElement;
  const focusKey = focused?.dataset.action && { id: focused.dataset.task, action: focused.dataset.action };
  const activity = $("activity");
  activity.hidden = !tasks.length && !$("ai-result").hidden;
  activity.replaceChildren();
  $("task-count").textContent = String(tasks.length);
  $("clear-history").disabled = !storageBlocked && !tasks.some(task => ["completed", "cancelled"].includes(task.status));
  if (!tasks.length) {
    const empty = element("div", "empty-state");
    empty.append(element("div", "empty-desk"), element("h3", "", "Aquí empieza tu primera idea."), element("p", "", "Elige un agente y prueba un encargo. Aquí verás el recorrido y podrás controlar la demostración."));
    activity.append(empty);
  }
  [...tasks].reverse().forEach(task => {
    const article = element("article", "task");
    article.dataset.taskId = task.id;
    const header = element("div", "task-header");
    const title = element("div");
    title.append(element("h3", "", task.request), element("p", "task-meta", `${M.getAgent(task.agentId).name} · demostración sin IA`));
    header.append(title, element("span", `task-status ${task.status}`, stateLabels[task.status]));
    article.append(header, element("p", "task-stage", M.stage(task)));
    const progress = element("progress");
    progress.max = M.duration(task); progress.value = task.elapsed;
    progress.setAttribute("aria-label", `Avance de la demostración de ${M.getAgent(task.agentId).name}`);
    article.append(progress);
    const controls = element("div", "task-actions");
    const addAction = (action, label, callback) => {
      const button = element("button", "button subtle", label);
      button.type = "button"; button.dataset.action = action; button.dataset.task = task.id;
      button.addEventListener("click", callback);
      controls.append(button);
    };
    if (["running", "paused"].includes(task.status)) {
      const action = task.status === "running" ? "pause" : "resume";
      addAction(action, action === "pause" ? "Pausar" : "Continuar", () => changeTask(task.id, action));
      addAction("cancel", "Cancelar", () => changeTask(task.id, "cancel"));
    } else {
      addAction("download", "Descargar registro", () => download(task));
      const details = element("details");
      details.append(element("summary", "", "Ver registro de demostración"), element("pre", "", M.result(task)));
      article.append(details);
    }
    article.append(controls); activity.append(article);
  });
  if (focusKey) {
    const buttons = [...activity.querySelectorAll("button")];
    const target = buttons.find(button => button.dataset.task === focusKey.id && button.dataset.action === focusKey.action)
      || buttons.find(button => button.dataset.task === focusKey.id);
    target?.focus();
  }
  updateSummary();
}
function updateSummary() {
  const active = tasks.filter(task => task.status === "running").length;
  const paused = tasks.filter(task => task.status === "paused").length;
  const simulation = active ? `${active} ${active === 1 ? "agente simulando" : "agentes simulando"}` : "";
  const transfer = handoff && `${M.getAgent(handoff.from).name} entrega a ${M.getAgent(handoff.to).name}`;
  const parts = [aiAgent && `IA activa: ${M.getAgent(aiAgent).name}`, transfer, simulation, paused && `${paused} en pausa`].filter(Boolean);
  $("office-summary").textContent = parts.join(" · ") || "El equipo está disponible";
}
function refreshAgents() {
  renderTeam(); renderSelected(); updateSummary(); drawWorld(performance.now());
}
function startAI(request) {
  if (flowRunning || tasks.some(task => ["running", "paused"].includes(task.status))) throw new Error("Termina o cancela las simulaciones activas antes de iniciar el flujo de IA.");
  window.OfficeFlow.start(selected, request);
}
window.addEventListener("office-flow", ({ detail }) => {
  aiAgent = detail.agentId;
  handoff = detail.handoff || null;
  flowRunning = detail.running;
  refreshAgents();
  $("activity").hidden = !tasks.length && !$("ai-result").hidden;
});
function changeTask(id, action) {
  tasks = tasks.map(task => task.id === id ? M.transition(task, action) : task);
  persist(); renderTeam(); renderSelected(); renderActivity();
  const current = tasks.find(task => task.id === id);
  announce(current.status === "completed" ? "La demostración ya ha finalizado." : action === "cancel" ? "Demostración cancelada." : action === "pause" ? "Demostración en pausa." : "Demostración reanudada.");
}
$("request-form").addEventListener("submit", event => {
  event.preventDefault();
  try {
    if (event.submitter !== $("submit-request")) {
      const request = $("request").value.trim();
      if (!request || request.length > 2000) throw new Error("Escribe un encargo de entre 1 y 2.000 caracteres.");
      startAI(request);
      $("form-error").textContent = "";
      return;
    }
    if (flowRunning) throw new Error("Detén el flujo de IA antes de iniciar una simulación.");
    const task = M.createTask(selected, $("request").value, tasks);
    tasks.push(task); persist(); renderTeam(); renderSelected(); renderActivity();
    $("form-error").textContent = ""; $("request").value = "";
    announce(`Demostración iniciada para ${M.getAgent(selected).name}. No se ejecuta IA.`);
    $("activity").querySelector(`[data-task-id="${task.id}"] button`)?.focus();
  } catch (error) { $("form-error").textContent = error.message; }
});
$("help-toggle").addEventListener("click", () => {
  const open = $("help").hidden;
  $("help").hidden = !open; $("help-toggle").setAttribute("aria-expanded", String(open));
});
$("clear-history").addEventListener("click", () => {
  if (!window.confirm("¿Borrar los registros terminados y cancelados de este navegador? Los encargos activos se conservarán.")) return;
  tasks = tasks.filter(task => ["running", "paused"].includes(task.status));
  storageBlocked = false; savedContent = ""; $("storage-warning").textContent = "";
  persist(); renderActivity(); renderSelected(); announce("Registros terminados borrados.");
});
function renderMotionControl() {
  $("motion-toggle").setAttribute("aria-pressed", String(animationPaused));
  $("motion-toggle").textContent = animationPaused ? "Activar animación" : "Pausar animación";
  document.body.classList.toggle("motion-paused", animationPaused);
}
$("motion-toggle").addEventListener("click", () => { animationPaused = !animationPaused; renderMotionControl(); drawWorld(performance.now()); });
motionQuery.addEventListener("change", event => { animationPaused = event.matches; renderMotionControl(); drawWorld(performance.now()); });

const ctx = $("world").getContext("2d");
const positions = M.agents.map(agent => M.deskPosition(agent.id));
function drawWorld(time) {
  const rect = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  ctx.imageSmoothingEnabled = false;
  rect(0, 0, 960, 600, "#e0e8d9");
  rect(72, 62, 816, 475, "#8ca396"); rect(84, 74, 792, 451, "#c6d4ba");
  for (let y = 84; y < 520; y += 30) for (let x = 90; x < 868; x += 30) {
    rect(x, y, 28, 28, ((x + y) / 30) % 2 ? "#dbe1c9" : "#d6ddc4");
    rect(x + 3, y + 18, 9, 2, "#ced6bd");
  }
  rect(84, 62, 792, 26, "#aec4ad"); rect(84, 86, 792, 6, "#809989");
  [166, 422, 678].forEach(x => {
    rect(x, 46, 115, 44, "#58776b"); rect(x + 5, 50, 105, 31, "#e9efe0");
    rect(x + 7, 53, 49, 26, "#b4d6d0"); rect(x + 61, 53, 46, 26, "#c4e0d6");
    rect(x + 8, 76, 98, 3, "#f7f7e7");
  });
  function plant(x, y) {
    rect(x - 10, y, 20, 19, "#aa805f"); rect(x - 12, y, 24, 5, "#c19a6b");
    rect(x - 2, y - 27, 4, 29, "#56784f");
    rect(x - 18, y - 25, 16, 12, "#69905c"); rect(x + 2, y - 33, 15, 15, "#537b52");
    rect(x - 13, y - 39, 13, 15, "#81a66c"); rect(x + 2, y - 13, 19, 9, "#799b61");
  }
  plant(120, 125); plant(836, 126); plant(119, 465); plant(837, 465);
  rect(98, 226, 43, 113, "#718b71"); rect(102, 230, 35, 105, "#adc3a1");
  rect(102, 280, 35, 5, "#718b71"); rect(113, 238, 13, 34, "#e0e6c8");
  rect(818, 238, 42, 99, "#718b71"); rect(824, 244, 30, 85, "#d5d7b7");
  rect(830, 253, 18, 14, "#b18660"); rect(830, 283, 18, 25, "#e7e9d2");
  positions.forEach((position, index) => {
    const agent = M.agents[index], state = agentStatus(agent.id);
    const { x, y } = position;
    if (selected === agent.id) {
      rect(x - 75, y - 37, 151, 118, "#9ab499"); rect(x - 71, y - 33, 143, 110, "#e5e9cf");
    }
    if (state === "running") {
      ctx.strokeStyle = "#236ea0"; ctx.lineWidth = 4;
      ctx.strokeRect(x - 75, y - 44, 150, 119);
      rect(x - 48, y - 62, 96, 17, "#236ea0");
      ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
      ctx.fillText(aiAgent === agent.id ? "TRABAJANDO" : "SIMULANDO", x, y - 50);
    }
    rect(x - 61, y - 14, 132, 42, "#b5b997");
    rect(x - 66, y - 22, 132, 39, "#8d7256"); rect(x - 62, y - 18, 124, 31, "#c7a67b");
    rect(x - 57, y + 17, 8, 16, "#816b53"); rect(x + 49, y + 17, 8, 16, "#816b53");
    rect(x - 25, y - 38, 50, 31, "#425b51"); rect(x - 21, y - 34, 42, 23, state === "running" ? "#8ebcae" : "#b9cdc0");
    rect(x - 3, y - 7, 6, 6, "#425b51"); rect(x - 13, y - 1, 26, 4, "#425b51");
    rect(x - 23, y + 6, 43, 7, "#ded6b9");
    rect(x + 36, y - 10, 8, 11, "#f4efd8"); rect(x + 44, y - 8, 4, 6, "#a18b6b");
    rect(x - 17, y + 43, 34, 25, "#7b8d77"); rect(x - 21, y + 38, 42, 13, "#99ae8c");
    const active = state === "running";
    const pose = !animationPaused && active ? Math.floor(time / 220) % 2 : 0;
    const sway = !animationPaused && active ? Math.sin(time / 210) * 4 : 0;
    const walking = handoff?.from === agent.id || (!handoff && flowRunning && agent.id === "orchestrator");
    if (!walking) drawPerson(ctx, x + sway, y + 43, agent, 1.35, pose);
    if (active) {
      rect(x - 19, y - 30, 24, 3, "#e6f3df");
      rect(x - 19, y - 24, animationPaused ? 20 : 6 + Math.floor(time / 150) % 28, 3, "#e6f3df");
    }
    ctx.font = "12px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#30483f";
    ctx.fillText(agent.name, x, y + 94);
    if (state === "running" || state === "paused") {
      rect(x + 27, y + 28, 25, 19, state === "running" ? "#e8f3ed" : "#fff1d9");
      rect(x + 27, y + 47, 6, 4, state === "running" ? "#e8f3ed" : "#fff1d9");
      ctx.fillStyle = state === "running" ? "#245b46" : "#80501d";
      ctx.fillText(state === "running" ? "···" : "Ⅱ", x + 39, y + 41);
    }
  });
  if (handoff) {
    const path = M.handoffPath(handoff.from, handoff.to);
    const fraction = animationPaused ? .5 : Math.min(1, Math.max(0, (time - handoff.startedAt) / 2000));
    ctx.strokeStyle = "#456750"; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
    path.slice(1).forEach(point => ctx.lineTo(point.x, point.y));
    ctx.stroke(); ctx.setLineDash([]);
    const { x: px, y: py } = M.pointOnPath(path, fraction);
    drawPerson(ctx, px, py, M.getAgent(handoff.from), 1.35, animationPaused ? 0 : Math.floor(time / 140) % 2);
    rect(px + 12, py - 4, 14, 18, "#f7f5df"); rect(px + 15, py, 8, 2, "#567558");
  } else if (aiAgent === "orchestrator" || flowRunning) {
    const coordinator = M.agents[0];
    const walkX = animationPaused ? 450 : 450 + Math.sin(time / 950) * 110;
    drawPerson(ctx, walkX, 565, coordinator, 1.35, animationPaused ? 0 : Math.floor(time / 160) % 2);
    ctx.font = "12px sans-serif"; ctx.fillStyle = "#30483f"; ctx.fillText("Coordinando el flujo", 480, 592);
  }
  rect(392, 537, 176, 10, "#607d68"); rect(397, 547, 166, 5, "#90a38a");
}
let lastFrame = 0;
function frame(time) {
  if (!document.hidden && !animationPaused && time - lastFrame > 100) { drawWorld(time); lastFrame = time; }
  requestAnimationFrame(frame);
}
setInterval(() => {
  const now = Date.now();
  let changed = false, stateChanged = false;
  tasks = tasks.map(task => {
    const next = M.advance(task, now);
    if (next !== task) {
      changed = true;
      if (next.status !== task.status || M.stage(next) !== M.stage(task)) stateChanged = true;
      if (next.status === "completed") announce(`Demostración de ${M.getAgent(task.agentId).name} finalizada. No se ha generado un entregable real.`);
    }
    return next;
  });
  if (changed) {
    persist();
    if (stateChanged) { renderTeam(); renderSelected(); renderActivity(); }
    else tasks.forEach(task => {
      const bar = $("activity").querySelector(`[data-task-id="${task.id}"] progress`);
      if (bar) bar.value = task.elapsed;
    });
    drawWorld(performance.now());
  }
}, 500);
renderTeam(); renderSelected(); renderActivity(); renderMotionControl(); drawWorld(0);
if (tasks.some(task => task.status === "paused")) announce("Los encargos guardados están en pausa. Pulsa Continuar para reanudarlos.");
requestAnimationFrame(frame);
