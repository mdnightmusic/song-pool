/* Turns singing into words. The speech code comes from outside (jsDelivr and Hugging Face), so it runs in here:
   a sealed frame that can't see Song Pool, your account or your files. It gets one song's sound and gives back words. */
(() => {
  if (window === parent) return;
  let pipe = null;
  const tell = m => parent.postMessage({ listen: 1, ...m }, "*"); /* nothing private goes out: only progress and the words */
  addEventListener("message", async e => {
    if (e.source !== parent || !e.data || !(e.data.pcm instanceof Float32Array)) return;
    const { id, pcm } = e.data;
    try {
      if (!pipe) {
        tell({ id, status: "Loading the transcriber (about 40 MB the first time)..." });
        const T = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm");
        T.env.allowLocalModels = false; T.env.allowRemoteModels = true; T.env.remoteHost = "https://huggingface.co";
        for (const k of ["useBrowserCache", "useWasmCache", "useFS"]) try { T.env[k] = false; } catch (_) {} /* a sealed frame has no storage */
        const w = T.env.backends.onnx.wasm; w.wasmPaths = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/"; w.numThreads = 1; w.proxy = false;
        pipe = await T.pipeline("automatic-speech-recognition", "Xenova/whisper-base.en", { chunk_length_s: 30, stride_length_s: 5 }); /* base.en hears sung vocals tiny.en misses */
      }
      tell({ id, status: "Transcribing vocals..." });
      /* Word by word finds lyrics in a full song. Without times is the fallback. No language or task: English-only models refuse them. */
      const how = { chunk_length_s: 30, stride_length_s: 5 }, words = await pipe(pcm, { return_timestamps: "word", ...how });
      const out = words && Array.isArray(words.chunks) && words.chunks.length ? words : await pipe(pcm, how);
      tell({ id, out: { text: String((out && out.text) || ""), chunks: ((out && out.chunks) || []).map(c => ({ text: String(c.text || ""), timestamp: [...(c.timestamp || [])] })) } });
    } catch (err) { tell({ id, error: String((err && err.message) || err) }); }
  });
  tell({ ready: 1 });
})();
