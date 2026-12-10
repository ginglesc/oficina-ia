import { env, pipeline, TextStreamer } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
const revision = "22942cb7d7ba4cc81bb4673549ca4d4614469b5e";
let generator;

self.onmessage = async ({ data: { agent, request } }) => {
  try {
    if (!generator) {
      self.postMessage({ type: "loading" });
      generator = await pipeline("text-generation", "onnx-community/Qwen2.5-0.5B-Instruct", {
        device: "wasm",
        dtype: "q8",
        revision,
        progress_callback(event) {
          if (event.status === "progress" && event.file.endsWith(".onnx")) {
            self.postMessage({ type: "download", percent: event.progress });
          }
        }
      });
    }
    self.postMessage({ type: "generating" });
    let text = "";
    const streamer = new TextStreamer(generator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function(chunk) {
        text += chunk;
        self.postMessage({ type: "chunk", text: chunk });
      }
    });
    await generator([
      { role: "system", content: `Eres el rol «${agent.name}» de una oficina de producto. ${agent.description} Responde en español, con 3 puntos concretos y breves. Basa tu respuesta en la petición. Si faltan datos, haz una pregunta. No inventes hechos ni digas que has ejecutado tareas externas.` },
      { role: "user", content: request }
    ], { max_new_tokens: 160, do_sample: false, streamer });
    if (!text.trim()) throw new Error("El modelo devolvió una respuesta vacía.");
    self.postMessage({ type: "done", text: text.trim() });
  } catch (error) {
    console.warn("Fallo en la IA local:", error);
    self.postMessage({ type: "error" });
  }
};
