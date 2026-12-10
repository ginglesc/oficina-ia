import { env, pipeline, TextStreamer } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
const revision = "22942cb7d7ba4cc81bb4673549ca4d4614469b5e";
let generator;

self.onmessage = async ({ data: { jobId, system, input, maxTokens } }) => {
  const send = data => self.postMessage({ ...data, jobId });
  try {
    if (!generator) {
      send({ type: "loading" });
      generator = await pipeline("text-generation", "onnx-community/Qwen2.5-0.5B-Instruct", {
        device: "wasm",
        dtype: "q8",
        revision,
        progress_callback(event) {
          if (event.status === "progress" && event.file.endsWith(".onnx")) {
            send({ type: "download", percent: event.progress });
          }
        }
      });
    }
    send({ type: "generating" });
    const messages = [{ role: "system", content: system }, { role: "user", content: input }];
    const prompt = generator.tokenizer.apply_chat_template(messages, { tokenize: false, add_generation_prompt: true });
    const tokens = generator.tokenizer.encode(prompt);
    if (tokens.length + maxTokens > 30000) throw new Error("Los entregables superan el contexto del modelo. Descarga lo generado y empieza con una necesidad más breve.");
    let text = "", generatedTokens = 0;
    const streamer = new TextStreamer(generator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      token_callback_function(tokens) { generatedTokens += tokens.length; },
      callback_function(chunk) {
        text += chunk;
        send({ type: "chunk", text: chunk });
      }
    });
    await generator(messages, { min_new_tokens: 24, max_new_tokens: maxTokens, do_sample: false, streamer });
    if (!text.trim()) throw new Error("El modelo devolvió una respuesta vacía.");
    send({ type: "done", text: text.trim(), limited: generatedTokens >= maxTokens });
  } catch (error) {
    console.warn("Fallo en la IA local:", error);
    send({ type: "error", message: error.message });
  }
};
