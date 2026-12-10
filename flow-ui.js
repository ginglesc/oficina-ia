"use strict";
(function () {
  const F = window.FlowModel;
  const storageKey = "product-factory-flow-v1";
  let run = null, worker = null, pending = null, epoch = 0, handoffTimer = null, resumeHandoff = null;
  let storageBlocked = false;
  const $ = id => document.getElementById(id);
  const node = (tag, text, className) => {
    const result = document.createElement(tag);
    if (text !== undefined) result.textContent = text;
    if (className) result.className = className;
    return result;
  };
  function save() {
    if (storageBlocked) return;
    try { localStorage.setItem(storageKey, JSON.stringify(run)); }
    catch (error) {
      console.warn("No se pudo guardar el flujo.", error);
      storageBlocked = true;
      $("flow-storage").textContent = "No se puede guardar el flujo en este navegador. Descarga los entregables antes de cerrar.";
    }
  }
  function state(agentId, handoff) {
    window.dispatchEvent(new CustomEvent("office-flow", { detail: { agentId, handoff, running: run?.status === "running" } }));
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = node("a");
    link.href = url; link.download = name;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render() {
    if (!run) return;
    $("ai-result").hidden = false;
    $("ai-title").textContent = run.agentId === "orchestrator" ? "Flujo de producto · Orquestador" : `Entregable · ${window.OfficeModel.getAgent(run.agentId).name}`;
    $("stop-ai").hidden = run.status !== "running";
    $("resume-ai").hidden = !["paused", "cancelled", "failed"].includes(run.status);
    $("download-flow").hidden = !run.documents.some(document => document.sections.length);
    $("download-flow").textContent = run.status === "completed" ? "Descargar entregables (ZIP)" : "Descargar lo generado (ZIP)";
    const details = $("flow-documents");
    const planned = F.plan(run.agentId);
    const completed = run.documents.reduce((count, document) => count + document.sections.length, 0);
    const total = planned.reduce((count, stage) => count + stage.sections.length, 0);
    $("flow-progress-label").textContent = `${completed} de ${total} secciones generadas`;
    $("flow-progress").max = total; $("flow-progress").value = completed;
    const active = run.status === "running" ? F.job(run)?.stage.id : null;
    const opened = new Set([...details.querySelectorAll("details[open]")].map(item => item.dataset.stage));
    details.replaceChildren();
    planned.forEach(stage => {
      const document = run.documents.find(item => item.id === stage.id);
      const item = node("details");
      item.dataset.stage = stage.id; item.open = opened.has(stage.id);
      item.setAttribute("aria-busy", String(active === stage.id));
      item.append(node("summary", `${stage.folder} · ${document.sections.length}/${stage.sections.length} secciones${active === stage.id ? " · En curso" : ""}`));
      if (document.sections.length) {
        item.append(node("pre", F.markdown(stage, document), "document-preview"));
        if (document.sections.some(section => section.limited)) item.append(node("p", "Hay texto que llegó al límite de longitud. Revisa su cierre.", "error"));
        const download = node("button", "Descargar para leer (HTML)", "button subtle");
        download.type = "button";
        download.addEventListener("click", () => downloadBlob(new Blob([F.html(stage, document)], { type: "text/html;charset=utf-8" }), `${stage.folder}.html`));
        item.append(download);
      } else item.append(node("p", "Pendiente de generación."));
      details.append(item);
    });
  }
  function stopWorker() {
    worker?.terminate(); worker = null;
    if (pending) { pending.reject(new DOMException("Trabajo detenido", "AbortError")); pending = null; }
    clearTimeout(handoffTimer);
    resumeHandoff?.(); resumeHandoff = null;
  }
  function generate(current) {
    if (!worker) {
      worker = new Worker(new URL("ai-worker.mjs?v=20261210-flow-r5", location.href), { type: "module" });
      worker.onmessage = ({ data }) => {
        if (!pending || data.jobId !== pending.id) return;
        if (data.type === "loading") {
          $("ai-status").textContent = "Descargando el modelo optimizado (unos 900 MB). La primera vez puede tardar varios minutos.";
          $("ai-progress").hidden = false; $("ai-progress").removeAttribute("value");
        } else if (data.type === "download") {
          $("ai-progress").max = 100; $("ai-progress").value = data.percent;
        } else if (data.type === "generating") {
          $("ai-progress").hidden = true;
          const active = pending.current;
          $("ai-status").textContent = `${window.OfficeModel.getAgent(active.stage.id).name}: redactando ${active.stage.sections[active.sectionIndex]}.`;
        } else if (data.type === "chunk") {
          $("ai-answer").hidden = false;
          $("ai-answer").append(document.createTextNode(data.text));
        } else if (data.type === "done" || data.type === "error") {
          const callback = pending; pending = null;
          if (data.type === "done") callback.resolve(data);
          else callback.reject(new Error(data.message || "No se pudo generar la sección."));
        }
      };
      worker.onerror = error => {
        console.warn("Fallo en el motor local.", error.message);
        pending?.reject(new Error("No se pudo abrir el motor de IA. Comprueba tu conexión y usa Chrome o Edge actualizados."));
        pending = null;
      };
    }
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timeout = setTimeout(() => {
        if (pending?.id !== id) return;
        pending = null;
        worker?.terminate(); worker = null;
        reject(new Error("Esta sección lleva más de diez minutos sin terminar. Se conserva lo generado; puedes continuar o descargarlo."));
      }, 600000);
      const settle = callback => result => { clearTimeout(timeout); callback(result); };
      pending = { resolve: settle(resolve), reject: settle(reject), id, current };
      worker.postMessage({ jobId: id, system: current.system, input: current.input, maxTokens: 384 });
    });
  }
  async function execute() {
    const execution = ++epoch;
    run.status = "running"; run.error = "";
    if (!run.model) run.model = "Modelo de una versión anterior";
    if (!run.model.includes("Qwen2.5-1.5B-Instruct")) run.model += " + Qwen2.5-1.5B-Instruct";
    $("ai-status").classList.remove("error"); $("flow-error").textContent = "";
    save(); render();
    try {
      let current;
      while ((current = F.job(run))) {
        if (execution !== epoch) return;
        state(current.stage.id);
        $("ai-answer").textContent = ""; $("ai-answer").hidden = true;
        const result = await generate(current);
        if (execution !== epoch) return;
        F.accept(run, current, result.text, result.limited); save(); render();
        const next = F.job(run);
        if (next && next.stage.id !== current.stage.id) {
          const message = `${window.OfficeModel.getAgent(current.stage.id).name} entrega su documento a ${window.OfficeModel.getAgent(next.stage.id).name}.`;
          $("ai-status").textContent = message;
          $("flow-transfers").append(node("li", message));
          state(null, { from: current.stage.id, to: next.stage.id, startedAt: performance.now() });
          await new Promise(resolve => { resumeHandoff = resolve; handoffTimer = setTimeout(resolve, 2200); });
          resumeHandoff = null;
        }
      }
      if (execution !== epoch) return;
      run.status = "completed";
      $("ai-status").textContent = "Todos los borradores están generados. Revisa la revisión crítica y las secciones señaladas antes de usarlos.";
      $("ai-answer").hidden = true;
    } catch (error) {
      if (execution !== epoch) return;
      console.warn("Flujo de producto detenido.", error);
      run.status = "failed"; run.error = error.message;
      stopWorker();
      $("ai-status").textContent = "El flujo se ha detenido. Se conservan los documentos generados.";
      $("flow-error").textContent = error.message;
      $("ai-status").classList.add("error");
    }
    $("ai-progress").hidden = true;
    save(); render(); state(null);
  }
  function start(agentId, request) {
    if (run?.status === "running") throw new Error("Ya hay un flujo en marcha.");
    if (!/^https?:$/.test(location.protocol) || !isSecureContext || !window.Worker || !window.WebAssembly) throw new Error("Abre la oficina publicada en Chrome o Edge actualizados para usar IA.");
    if (run?.documents.some(document => document.sections.length) && !window.confirm("¿Empezar un nuevo encargo? Descarga antes los documentos actuales si quieres conservarlos.")) return;
    run = F.create(agentId, request);
    $("flow-transfers").replaceChildren();
    execute();
    $("ai-title").focus();
  }
  $("stop-ai").addEventListener("click", () => {
    ++epoch; stopWorker();
    run.status = "paused";
    $("ai-progress").hidden = true;
    $("ai-status").textContent = "Flujo detenido. Puedes continuar desde la sección pendiente o descargar lo generado.";
    save(); render(); state(null); $("ai-title").focus();
  });
  $("resume-ai").addEventListener("click", () => { execute(); $("ai-title").focus(); });
  window.addEventListener("beforeunload", event => {
    if (run?.status === "running") { event.preventDefault(); event.returnValue = ""; }
  });
  $("download-flow").addEventListener("click", async () => {
    const snapshot = F.files(run);
    const name = `entregables-${run.id.slice(0, 8)}.zip`;
    $("download-flow").disabled = true;
    try {
      const { zipSync, strToU8 } = await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js");
      const archive = zipSync(Object.fromEntries(Object.entries(snapshot).map(([name, text]) => [name, strToU8(text)])));
      downloadBlob(new Blob([archive], { type: "application/zip" }), name);
      $("flow-error").textContent = "";
    } catch (error) {
      console.warn("No se pudo crear el ZIP.", error);
      $("flow-error").textContent = "No se pudo preparar el ZIP. Comprueba la conexión o descarga cada documento por separado.";
    } finally { $("download-flow").disabled = false; }
  });
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw && raw !== "null") {
      run = F.restore(raw); render(); state(null);
      $("ai-status").textContent = run.status === "completed" ? "Borradores recuperados. Puedes descargarlos." : "Flujo recuperado en pausa. Continúa desde la sección pendiente.";
      $("flow-error").textContent = run.error;
    }
  } catch (error) {
    storageBlocked = true;
    console.warn("No se pudo recuperar el flujo.", error);
    $("ai-result").hidden = false;
    $("flow-storage").textContent = "No se pudo leer el flujo guardado. No se sobrescribirá; puedes iniciar una prueba y descargarla sin guardar.";
  }
  window.OfficeFlow = { start, get running() { return run?.status === "running"; } };
})();
