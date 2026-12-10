(function (root) {
  "use strict";
  const stages = [
    { id: "discovery", folder: "01-descubrimiento", title: "Informe de descubrimiento", needs: [], sections: ["Problema y objetivos", "Usuarios y beneficios esperados", "Riesgos, preguntas y supuestos"] },
    { id: "ux", folder: "02-experiencia-usuario", title: "Propuesta de experiencia de usuario", needs: ["discovery"], sections: ["Objetivos y recorrido de usuario", "Pantallas, navegación y estados", "Accesibilidad y recomendaciones"] },
    { id: "qa", folder: "03-calidad", title: "Informe de calidad y propuesta de pruebas", needs: ["discovery", "ux"], sections: ["Alcance y riesgos de calidad", "Criterios de aceptación y casos de prueba", "Casos límite y pruebas pendientes"] },
    { id: "architecture", folder: "04-arquitectura", title: "Evaluación técnica", needs: ["ux", "qa"], sections: ["Solución y sistemas afectados", "Dependencias, seguridad y riesgos", "Viabilidad y recomendaciones"] },
    { id: "product", folder: "05-producto", title: "Especificación de producto", needs: ["ux", "qa", "architecture"], sections: ["Objetivo y producto mínimo viable", "Historias y criterios de aceptación", "Reglas, restricciones y fuera de alcance"] },
    { id: "jira", folder: "06-entrega-jira", title: "Propuesta de estructura en Jira", needs: ["product", "qa"], sections: ["Épica e historias propuestas", "Subtareas de diseño, desarrollo y pruebas", "Dependencias y criterios de cierre"] },
    { id: "documentation", folder: "07-documentacion", title: "Documento funcional", needs: ["discovery", "ux", "qa", "architecture", "product", "jira"], sections: ["Contexto, objetivos y solución", "Experiencia e impacto técnico", "Riesgos, decisiones y próximos pasos"] },
    { id: "review", folder: "08-revision-critica", title: "Dictamen de revisión crítica", needs: ["discovery", "ux", "qa", "architecture", "product", "jira", "documentation"], sections: ["Coherencia y trazabilidad", "Hallazgos y correcciones necesarias", "Decisión y preguntas pendientes"] },
    { id: "orchestrator", folder: "09-resumen-ejecutivo", title: "Resumen ejecutivo", needs: ["documentation", "review"], sections: ["Necesidad y resultado", "Impacto, riesgos y decisiones pendientes", "Próximo paso para revisión humana"] }
  ];
  function plan(agentId) {
    if (agentId === "orchestrator") return stages;
    const stage = stages.find(item => item.id === agentId);
    if (!stage) throw new Error("No existe ese agente.");
    return [{ ...stage, needs: [] }];
  }
  function create(agentId, request) {
    if (typeof request !== "string" || !request.trim() || request.trim().length > 2000) throw new Error("Escribe un encargo de entre 1 y 2.000 caracteres.");
    return { version: 1, id: root.crypto.randomUUID(), agentId, request: request.trim(), status: "paused", createdAt: Date.now(), documents: plan(agentId).map(stage => ({ id: stage.id, sections: [] })), error: "" };
  }
  function markdown(stage, document) {
    return `# ${stage.title}\n\n${document.sections.map((section, index) => `## ${stage.sections[index]}\n\n${section.text}`).join("\n\n")}\n`;
  }
  function html(stage, document) {
    const escape = text => text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(stage.title)}</title><style>body{font:17px/1.7 system-ui,sans-serif;color:#243b3b;background:#f5f6f2;max-width:75ch;margin:40px auto;padding:24px}h1{line-height:1.2}h2{margin-top:32px;font-size:22px}p{white-space:pre-wrap;overflow-wrap:anywhere}.notice{font-size:14px;color:#546663}@media print{body{background:white;margin:0}}</style></head><body><h1>${escape(stage.title)}</h1><p class="notice">Borrador para revisión humana · ${document.sections.length}/${stage.sections.length} secciones generadas.</p>${document.sections.map((section, index) => `<section><h2>${escape(stage.sections[index])}</h2><p>${escape(section.text)}</p>${section.limited ? '<p class="notice">Esta respuesta llegó al límite de longitud. Revisa su cierre.</p>' : ""}</section>`).join("")}</body></html>`;
  }
  function job(run) {
    for (const stage of plan(run.agentId)) {
      const document = run.documents.find(item => item.id === stage.id);
      if (!document) throw new Error(`Falta el documento previsto de ${stage.title}.`);
      if (document.sections.length === stage.sections.length) continue;
      const inputs = stage.needs.map(id => {
        const inputStage = stages.find(item => item.id === id);
        const input = run.documents.find(item => item.id === id);
        if (!input || input.sections.length !== inputStage.sections.length) throw new Error(`Falta el entregable completo de ${inputStage.title}.`);
        return markdown(inputStage, input);
      });
      return {
        stage,
        sectionIndex: document.sections.length,
        system: `Eres especialista de producto. Redacta en español un borrador breve y concreto de la sección «${stage.sections[document.sections.length]}» del documento «${stage.title}». Usa la necesidad y los entregables recibidos; conserva sus decisiones y señala contradicciones. No inventes hechos, cifras, aprobaciones ni pruebas ejecutadas. No afirmes haber usado servicios externos. No repitas otras secciones. Máximo 60 palabras. Si falta información, indícala como pendiente.`,
        input: `NECESIDAD ORIGINAL:\n${run.request}\n\nENTREGABLES RECIBIDOS:\n${inputs.length ? inputs.join("\n\n") : "No hay entregables previos; trabaja solo con la necesidad."}\n\nSECCIONES YA REDACTADAS DE ESTE DOCUMENTO:\n${document.sections.map((section, index) => `${stage.sections[index]}: ${section.text}`).join("\n") || "Ninguna."}`
      };
    }
    return null;
  }
  function accept(run, current, text, limited = false) {
    if (typeof text !== "string" || !text.trim()) throw new Error("La IA no devolvió contenido. Se conserva lo ya redactado.");
    const expected = job(run);
    if (!expected || expected.stage.id !== current.stage.id || expected.sectionIndex !== current.sectionIndex) throw new Error("La respuesta no corresponde a la fase actual.");
    const document = run.documents.find(item => item.id === current.stage.id);
    document.sections.push({ text: text.trim(), limited: Boolean(limited) });
  }
  function files(run) {
    const output = {};
    const planned = plan(run.agentId);
    for (const stage of planned) {
      const document = run.documents.find(item => item.id === stage.id);
      if (!document.sections.length) continue;
      output[`${stage.folder}/entregable.md`] = markdown(stage, document);
      output[`${stage.folder}/entregable.html`] = html(stage, document);
    }
    output["00-encargo/peticion.md"] = `# Encargo\n\n${run.request}\n`;
    output["00-encargo/estado.json"] = JSON.stringify({ status: run.status, error: run.error, createdAt: run.createdAt, model: "Qwen2.5-0.5B-Instruct (q8)", documents: planned.map(stage => {
      const document = run.documents.find(item => item.id === stage.id);
      return { folder: stage.folder, title: stage.title, completedSections: document.sections.length, totalSections: stage.sections.length, limitedSections: document.sections.filter(section => section.limited).length };
    }) }, null, 2);
    output["LEEME.txt"] = "Abre entregable.html de cada carpeta en el navegador para leer o imprimir el documento. entregable.md contiene el mismo texto en Markdown.\nBorradores generados por IA en el navegador. No son documentos aprobados ni pruebas ejecutadas.\nLas carpetas siguen el orden del flujo. estado.json indica secciones completas, pendientes y respuestas que llegaron al límite de longitud.\nEsta edición usa estructuras resumidas de tres secciones por documento. No ejecuta perfiles de Copilot ni tiene acceso a documentos internos.\nUn flujo completo significa que se generaron todas las secciones, no que la revisión crítica haya aprobado la propuesta. Revisa sus hallazgos antes de usarla.\nSi el proceso se detuvo, el ZIP conserva únicamente el contenido ya generado; no rellena las secciones pendientes.\n";
    return output;
  }
  function restore(raw) {
    const run = JSON.parse(raw);
    if (!run || run.version !== 1 || typeof run.id !== "string" || typeof run.request !== "string" || !run.request.trim() || run.request.length > 2000 || !["running", "paused", "cancelled", "failed", "completed"].includes(run.status) || !Number.isFinite(run.createdAt) || typeof run.error !== "string") throw new Error("El flujo guardado no es válido.");
    const planned = plan(run.agentId);
    if (!Array.isArray(run.documents) || run.documents.length !== planned.length) throw new Error("El flujo guardado no tiene los documentos previstos.");
    let unfinished = false;
    planned.forEach((stage, index) => {
      const document = run.documents[index];
      if (!document || document.id !== stage.id || !Array.isArray(document.sections) || document.sections.length > stage.sections.length || document.sections.some(section => !section || typeof section.text !== "string" || !section.text.trim() || section.text.length > 20000 || typeof section.limited !== "boolean") || (unfinished && document.sections.length)) throw new Error("El historial contiene una fase inválida o fuera de orden.");
      if (document.sections.length < stage.sections.length) unfinished = true;
    });
    if (run.status === "completed" && unfinished) throw new Error("El historial marca como completo un flujo incompleto.");
    return { ...run, status: run.status === "running" ? "paused" : run.status };
  }
  const model = { stages, plan, create, markdown, html, job, accept, files, restore };
  if (typeof module !== "undefined" && module.exports) module.exports = model;
  else root.FlowModel = model;
})(globalThis);
