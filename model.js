(function (root) {
  "use strict";
  const agents = [
    { id: "orchestrator", name: "Orquestador", profile: "Miniverse Orchestrator", role: "Coordina el equipo", color: "#486b56", description: "Coordina las ocho especialidades y reúne sus entregables en carpetas.", example: "Ejemplo ficticio: una biblioteca recibe llamadas para consultar si un libro reservado está disponible. Queremos una web sencilla para consultar el estado de una reserva con un código. No conocemos el volumen de llamadas ni los sistemas actuales. Define una primera versión y señala qué debemos confirmar antes de construirla.", steps: ["Discovery", "Diseño UX", "QA", "Arquitectura", "Producto", "Jira", "Documentación", "Revisión crítica"] },
    { id: "discovery", name: "Discovery", profile: "Discovery Agent", role: "Entiende el problema", color: "#b2774f", description: "Ayuda a aclarar qué problema resolver y qué información falta.", example: "Quiero entender por qué cuesta reservar una cita." },
    { id: "ux", name: "Diseño UX", profile: "UX Designer Agent", role: "Simplifica la experiencia", color: "#557b98", description: "Piensa cómo hacer que un servicio sea fácil de usar.", example: "Quiero que reservar una cita sea más sencillo." },
    { id: "qa", name: "Calidad · QA", profile: "QA Agent", role: "Anticipa riesgos", color: "#997146", description: "Revisa requisitos y propone qué habría que comprobar.", example: "Quiero saber qué revisar antes de lanzar un formulario." },
    { id: "architecture", name: "Arquitectura", profile: "Technical Architect Agent", role: "Evalúa la viabilidad", color: "#6e668d", description: "Valora cómo construir una solución y sus límites técnicos.", example: "Quiero saber si mi idea es técnicamente viable." },
    { id: "product", name: "Producto", profile: "Product Owner Agent", role: "Concreta la propuesta", color: "#a15d62", description: "Convierte la propuesta en requisitos y prioridades.", example: "Quiero definir qué debe incluir una primera versión." },
    { id: "jira", name: "Entrega · Jira", profile: "Jira Delivery Agent", role: "Organiza las tareas", color: "#447f82", description: "Propone historias y tareas. No crea tickets en Jira.", example: "Quiero dividir una propuesta en tareas claras." },
    { id: "documentation", name: "Documentación", profile: "Documentation Agent", role: "Reúne los resultados", color: "#77754a", description: "Ordena los entregables en un documento fácil de compartir.", example: "Quiero reunir los requisitos en un documento." },
    { id: "review", name: "Revisión crítica", profile: "Critical Reviewer", role: "Cuestiona la propuesta", color: "#536a82", description: "Busca incoherencias y puntos que requieren una decisión.", example: "Quiero revisar los puntos débiles de una propuesta." }
  ];
  const STEP_MS = 4500;
  const MAX_TASKS = 30;
  const states = ["running", "paused", "completed", "cancelled"];
  function getAgent(id) { return agents.find(agent => agent.id === id); }
  function deskPosition(id) {
    const index = agents.findIndex(agent => agent.id === id);
    if (index < 0) throw new Error("Agente no válido.");
    return { x: 240 + (index % 3) * 240, y: 150 + Math.floor(index / 3) * 136 };
  }
  function handoffPath(fromId, toId) {
    const from = deskPosition(fromId), to = deskPosition(toId);
    return [
      { x: from.x, y: from.y + 43 },
      { x: from.x + 120, y: from.y + 43 },
      { x: from.x + 120, y: from.y + 105 },
      { x: to.x + 120, y: from.y + 105 },
      { x: to.x + 120, y: to.y + 105 },
      { x: to.x + 120, y: to.y + 43 },
      { x: to.x + 95, y: to.y + 43 }
    ];
  }
  function pointOnPath(path, fraction) {
    const lengths = path.slice(1).map((point, index) => Math.hypot(point.x - path[index].x, point.y - path[index].y));
    let remaining = Math.min(1, Math.max(0, fraction)) * lengths.reduce((sum, length) => sum + length, 0);
    for (let index = 0; index < lengths.length; index++) {
      if (remaining <= lengths[index] && lengths[index] > 0) {
        const ratio = remaining / lengths[index], start = path[index], end = path[index + 1];
        return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio };
      }
      remaining -= lengths[index];
    }
    return path[path.length - 1];
  }
  function stepsFor(id) {
    const agent = getAgent(id);
    if (!agent) throw new Error("Agente no válido.");
    return agent.steps || ["Recibir el encargo", `Mostrar la fase de ${agent.name}`, "Preparar el cierre de ejemplo"];
  }
  function createTask(agentId, request, tasks, now = Date.now()) {
    if (!getAgent(agentId)) throw new Error("Selecciona un agente del equipo.");
    if (typeof request !== "string" || !request.trim()) throw new Error("Escribe qué necesitas antes de enviar el encargo.");
    if (request.trim().length > 2000) throw new Error("El encargo no puede superar los 2.000 caracteres.");
    if (tasks.some(task => task.agentId === agentId && ["running", "paused"].includes(task.status))) throw new Error("Este agente ya tiene un encargo. Termínalo o cancélalo antes de enviar otro.");
    if (tasks.length >= MAX_TASKS) throw new Error("La mesa tiene 30 encargos. Borra los terminados para hacer sitio.");
    return { id: root.crypto.randomUUID(), agentId, request: request.trim(), status: "running", elapsed: 0, updatedAt: now, createdAt: now };
  }
  function duration(task) { return stepsFor(task.agentId).length * STEP_MS; }
  function advance(task, now = Date.now()) {
    if (task.status !== "running") return task;
    const elapsed = Math.min(duration(task), task.elapsed + Math.max(0, now - task.updatedAt));
    return { ...task, elapsed, updatedAt: now, status: elapsed === duration(task) ? "completed" : "running" };
  }
  function transition(task, action, now = Date.now()) {
    const current = advance(task, now);
    if (action === "pause" && current.status === "running") return { ...current, status: "paused" };
    if (action === "resume" && current.status === "paused") return { ...current, status: "running", updatedAt: now };
    if (action === "cancel" && ["running", "paused"].includes(current.status)) return { ...current, status: "cancelled" };
    return current;
  }
  function stage(task) {
    if (task.status === "completed") return "Demostración finalizada. No se ha generado un entregable real.";
    if (task.status === "cancelled") return "Demostración cancelada. No se ha ejecutado trabajo real.";
    const steps = stepsFor(task.agentId);
    const index = Math.min(steps.length - 1, Math.floor(task.elapsed / STEP_MS));
    return `Paso de ejemplo ${index + 1}/${steps.length}: ${steps[index]}`;
  }
  function result(task) {
    const agent = getAgent(task.agentId);
    const status = { running: "Simulando", paused: "En pausa", completed: "Finalizada", cancelled: "Cancelada" }[task.status];
    return `DEMOSTRACIÓN · SIN IA\n\nAgente: ${agent.profile}\nEstado: ${status}\nEncargo: ${task.request}\n\nEste texto es un registro de la simulación, no una respuesta a tu petición.\n\nFunción del agente:\n${agent.description}\n\nPasos previstos de ejemplo (no implica que se hayan completado):\n${stepsFor(task.agentId).map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\nPara obtener un entregable real, selecciona el perfil «${agent.profile}» en Copilot y aporta las entradas que indica el README. Esa ejecución puede consumir cuota de Copilot. Esta oficina no está conectada a Copilot ni a una IA local.`;
  }
  function restore(raw, now = Date.now()) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > MAX_TASKS) throw new Error("El historial guardado no tiene un formato válido.");
    const ids = new Set();
    const activeAgents = new Set();
    return parsed.map(task => {
      if (!task || typeof task.id !== "string" || !task.id || ids.has(task.id) || !getAgent(task.agentId) || typeof task.request !== "string" || !task.request.trim() || task.request.length > 2000 || !states.includes(task.status) || !Number.isFinite(task.elapsed) || task.elapsed < 0 || task.elapsed > duration(task) || !Number.isFinite(task.createdAt) || task.createdAt < 0 || !Number.isFinite(task.updatedAt) || task.updatedAt < 0 || (task.status === "completed" && task.elapsed !== duration(task))) throw new Error("Hay un encargo inválido en el historial guardado.");
      ids.add(task.id);
      if (["running", "paused"].includes(task.status)) {
        if (activeAgents.has(task.agentId)) throw new Error("Hay encargos activos duplicados para un agente.");
        activeAgents.add(task.agentId);
      }
      return { id: task.id, agentId: task.agentId, request: task.request, status: task.status === "running" ? "paused" : task.status, elapsed: task.elapsed, createdAt: task.createdAt, updatedAt: now };
    });
  }
  const model = { agents, STEP_MS, MAX_TASKS, getAgent, deskPosition, handoffPath, pointOnPath, stepsFor, createTask, duration, advance, transition, stage, result, restore };
  if (typeof module !== "undefined" && module.exports) module.exports = model;
  else root.OfficeModel = model;
})(globalThis);
