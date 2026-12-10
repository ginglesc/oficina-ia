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
let aiWorker;
let aiAgent;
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

function drawPerson(ctx, x, y, color, scale = 1, pose = 0) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  const rect = (px, py, width, height, fill) => { ctx.fillStyle = fill; ctx.fillRect(px, py, width, height); };
  rect(-7, -22, 14, 5, "#35453d");
  rect(-9, -17, 18, 10, "#dab58f");
  rect(-9, -17, 4, 5, "#35453d");
  rect(4, -15, 2, 2, "#35453d");
  rect(-8, -7, 16, 13, color);
  rect(-11, -4, 3, 9, "#dab58f");
  rect(8, -4, 3, pose ? 5 : 9, "#dab58f");
  rect(-7, 6, 5, 8, "#394942");
  rect(2, 6, 5, pose ? 6 : 8, "#394942");
  rect(-8, 13, 6, 3, "#253b38");
  rect(2, pose ? 11 : 13, 6, 3, "#253b38");
  ctx.restore();
}
function avatar(agent) {
  const canvas = element("canvas", "avatar");
  canvas.width = 34; canvas.height = 42;
  canvas.setAttribute("aria-hidden", "true");
  drawPerson(canvas.getContext("2d"), 17, 24, agent.color);
  return canvas;
}
function agentStatus(id) {
  if (aiAgent === id) return "running";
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
    button.setAttribute("aria-pressed", String(agent.id === selected));
    button.setAttribute("aria-label", `${agent.name}: ${agent.role}. ${aiAgent === agent.id ? "IA activa" : status === "available" ? "Disponible" : stateLabels[status]}`);
    const info = element("span", "agent-info");
    info.append(element("span", "agent-name", agent.name), element("span", "agent-role", agent.role));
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
  $("submit-ai").disabled = Boolean(aiAgent) || agentStatus(selected) !== "available";
  $("submit-ai").textContent = aiAgent ? "Prueba de IA en curso" : "Probar con IA";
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
  const parts = [aiAgent && `IA activa: ${M.getAgent(aiAgent).name}`, simulation, paused && `${paused} en pausa`].filter(Boolean);
  $("office-summary").textContent = parts.join(" · ") || "El equipo está disponible";
}
function refreshAgents() {
  renderTeam(); renderSelected(); updateSummary(); drawWorld(performance.now());
}
function finishAI(message, failed = false) {
  aiAgent = undefined;
  $("ai-progress").hidden = true;
  $("ai-status").textContent = message;
  $("ai-status").classList.toggle("error", failed);
  if (document.activeElement === $("stop-ai")) $("ai-title").focus();
  $("stop-ai").hidden = true;
  refreshAgents();
}
function resetWorker() {
  aiWorker?.terminate();
  aiWorker = undefined;
}
function startAI(request) {
  if (aiAgent || agentStatus(selected) !== "available") throw new Error("Espera a que termine el encargo activo.");
  if (!/^https?:$/.test(location.protocol) || !window.isSecureContext || !window.Worker || !window.WebAssembly) {
    throw new Error("Para usar IA, abre la oficina publicada en un navegador actualizado. Desde un archivo puedes simular sin IA.");
  }
  const agent = M.getAgent(selected);
  aiWorker ||= new Worker(new URL("ai-worker.mjs", location.href), { type: "module" });
  aiWorker.onmessage = ({ data }) => {
    if (data.type === "loading") {
      $("ai-status").textContent = "Preparando el modelo. La primera descarga puede tardar varios minutos.";
      $("ai-progress").hidden = false;
      $("ai-progress").removeAttribute("value");
    } else if (data.type === "download") {
      $("ai-progress").max = 100;
      $("ai-progress").value = data.percent;
    } else if (data.type === "generating") {
      $("ai-progress").hidden = true;
      $("ai-status").textContent = "El agente está redactando en tu navegador.";
    } else if (data.type === "chunk") {
      $("ai-answer").hidden = false;
      $("ai-answer").append(document.createTextNode(data.text));
    } else if (data.type === "done") {
      $("ai-answer").textContent = data.text;
      $("ai-answer").hidden = false;
      finishAI("Respuesta generada. Revísala antes de usarla.");
    } else if (data.type === "error") {
      resetWorker();
      finishAI("No se pudo completar la respuesta. Comprueba tu conexión para descargar el modelo y prueba de nuevo en un navegador actualizado. También puedes simular sin IA.", true);
    }
  };
  aiWorker.onerror = error => {
    console.warn("No se pudo iniciar la IA local.", error.message);
    resetWorker();
    finishAI("No se pudo abrir el motor de IA. Vuelve a intentarlo en Chrome o Edge actualizados.", true);
  };
  aiWorker.postMessage({ agent: { name: agent.name, description: agent.description }, request });
  aiAgent = selected;
  $("ai-result").hidden = false;
  $("ai-title").textContent = `Respuesta de IA · ${agent.name}`;
  $("ai-answer").textContent = "";
  $("ai-answer").hidden = true;
  $("ai-status").classList.remove("error");
  $("ai-status").textContent = "Iniciando la prueba de IA…";
  $("stop-ai").hidden = false;
  refreshAgents();
  $("ai-title").focus();
}
$("stop-ai").addEventListener("click", () => {
  resetWorker();
  finishAI("Prueba detenida. Si hay texto visible, es una respuesta parcial.");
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
}
$("motion-toggle").addEventListener("click", () => { animationPaused = !animationPaused; renderMotionControl(); drawWorld(performance.now()); });
motionQuery.addEventListener("change", event => { animationPaused = event.matches; renderMotionControl(); drawWorld(performance.now()); });

const ctx = $("world").getContext("2d");
const positions = M.agents.map((_, index) => ({ x: 240 + (index % 3) * 240, y: 150 + Math.floor(index / 3) * 136 }));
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
    rect(x - 61, y - 14, 132, 42, "#b5b997");
    rect(x - 66, y - 22, 132, 39, "#8d7256"); rect(x - 62, y - 18, 124, 31, "#c7a67b");
    rect(x - 57, y + 17, 8, 16, "#816b53"); rect(x + 49, y + 17, 8, 16, "#816b53");
    rect(x - 25, y - 38, 50, 31, "#425b51"); rect(x - 21, y - 34, 42, 23, state === "running" ? "#8ebcae" : "#b9cdc0");
    rect(x - 3, y - 7, 6, 6, "#425b51"); rect(x - 13, y - 1, 26, 4, "#425b51");
    rect(x - 23, y + 6, 43, 7, "#ded6b9");
    rect(x + 36, y - 10, 8, 11, "#f4efd8"); rect(x + 44, y - 8, 4, 6, "#a18b6b");
    rect(x - 17, y + 43, 34, 25, "#7b8d77"); rect(x - 21, y + 38, 42, 13, "#99ae8c");
    const pose = !animationPaused && state === "running" ? Math.floor(time / 320) % 2 : 0;
    drawPerson(ctx, x, y + 43, agent.color, 1.35, pose);
    ctx.font = "12px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#30483f";
    ctx.fillText(agent.name, x, y + 94);
    if (state !== "available") {
      rect(x + 27, y + 28, 25, 19, state === "running" ? "#e8f3ed" : "#fff1d9");
      rect(x + 27, y + 47, 6, 4, state === "running" ? "#e8f3ed" : "#fff1d9");
      ctx.fillStyle = state === "running" ? "#245b46" : "#80501d";
      ctx.fillText(state === "running" ? "···" : "Ⅱ", x + 39, y + 41);
    }
  });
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
