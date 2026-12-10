import { CreateMLCEngine } from "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js";

let engine;
self.onmessage = async ({ data: { jobId, system, input, maxTokens } }) => {
  const send = data => self.postMessage({ ...data, jobId });
  try {
    if (!engine) {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter?.features.has("shader-f16")) throw new Error("Esta prueba necesita WebGPU. Abre Chrome o Edge actualizados en un ordenador compatible; puedes simular sin IA en cualquier navegador.");
      send({ type: "loading" });
      engine = await CreateMLCEngine("Qwen2.5-1.5B-Instruct-q4f16_1-MLC", {
        initProgressCallback(progress) {
          send({ type: "download", percent: progress.progress * 100 });
        }
      }, { context_window_size: 8192 });
    }
    send({ type: "generating" });
    let text = "", limited = false;
    const chunks = await engine.chat.completions.create({
      messages: [{ role: "system", content: system }, { role: "user", content: input }],
      max_tokens: maxTokens,
      temperature: 0,
      stream: true
    });
    for await (const chunk of chunks) {
      const choice = chunk.choices[0];
      const content = choice?.delta.content;
      if (content) { text += content; send({ type: "chunk", text: content }); }
      if (choice?.finish_reason === "length") limited = true;
    }
    if (!text.trim()) throw new Error("El modelo devolvió una respuesta vacía. Se conserva lo ya redactado.");
    send({ type: "done", text: text.trim(), limited });
  } catch (error) {
    console.warn("Fallo en la IA local:", error);
    send({ type: "error", message: error.message });
  }
};
