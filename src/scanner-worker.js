/**
 * Client-side Vision AI Web Worker for French Tarot card recognition.
 *
 * Runs 100% locally in the user's browser using Transformers.js v4 (ONNX
 * Runtime WebGPU with automatic WASM fallback). Nothing is ever uploaded to a
 * remote server: once the user opts into downloading a model, Hugging Face
 * model weights are cached in the browser's Cache API and work offline.
 *
 * This worker is NEVER loaded at boot — it is spawned lazily only when the
 * user clicks "Scan with Vision AI" inside the Card Scanner sheet.
 */

import { VISION_MODELS, buildTarotVisionPrompt, parseScanOutput } from './scanner.js';

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

let transformers = null;
let loadedModelId = null;
let processor = null;
let model = null;
let activeDevice = 'wasm';

async function hasWebGPU() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    return !!adapter;
  } catch {
    return false;
  }
}

async function ensureRuntime() {
  if (transformers) return transformers;
  self.postMessage({ type: 'status', phase: 'runtime' });
  transformers = await import(/* @vite-ignore */ TRANSFORMERS_CDN);
  if (transformers.env) {
    transformers.env.allowLocalModels = false;
    transformers.env.useBrowserCache = true;
  }
  return transformers;
}

async function ensureModel(modelId) {
  const spec = VISION_MODELS.find((m) => m.id === modelId) || VISION_MODELS[0];
  if (model && loadedModelId === spec.id) return { processor, model, device: activeDevice };

  const lib = await ensureRuntime();
  const gpu = await hasWebGPU();
  activeDevice = gpu ? 'webgpu' : 'wasm';

  self.postMessage({ type: 'status', phase: 'loading', modelId: spec.id, device: activeDevice });

  const progress_callback = (info) => {
    if (info && typeof info.progress === 'number') {
      self.postMessage({
        type: 'progress',
        file: info.file || '',
        progress: Math.round(info.progress),
      });
    }
  };

  processor = await lib.AutoProcessor.from_pretrained(spec.id, { progress_callback });

  const loadOpts = {
    device: activeDevice,
    dtype: spec.dtype,
    progress_callback,
  };

  try {
    if (spec.key === 'qwen2vl' && lib.Qwen2VLForConditionalGeneration) {
      model = await lib.Qwen2VLForConditionalGeneration.from_pretrained(spec.id, loadOpts);
    } else if (lib.AutoModelForImageTextToText) {
      model = await lib.AutoModelForImageTextToText.from_pretrained(spec.id, loadOpts);
    } else {
      model = await lib.AutoModelForVision2Seq.from_pretrained(spec.id, loadOpts);
    }
  } catch (err) {
    // Graceful fallback from WebGPU to WASM if shader-f16 / adapter fails
    if (activeDevice === 'webgpu') {
      activeDevice = 'wasm';
      self.postMessage({ type: 'status', phase: 'fallback_wasm', modelId: spec.id });
      const wasmOpts = { ...loadOpts, device: 'wasm' };
      model = await (lib.AutoModelForImageTextToText || lib.AutoModelForVision2Seq).from_pretrained(spec.id, wasmOpts);
    } else {
      throw err;
    }
  }

  loadedModelId = spec.id;
  return { processor, model, device: activeDevice };
}

async function runScan({ modelId, imageBlob, expectedCards }) {
  const lib = await ensureRuntime();
  const spec = VISION_MODELS.find((m) => m.id === modelId) || VISION_MODELS[0];
  const { processor: proc, model: mdl, device } = await ensureModel(spec.id);

  self.postMessage({ type: 'status', phase: 'inferring', device });

  const rawImage = await lib.RawImage.fromBlob(imageBlob);
  // Keep crisp enough to read corner indices without blowing WebGPU memory
  const maxSide = spec.key === 'qwen2vl' ? 784 : 768;
  const scale = Math.min(1, maxSide / Math.max(rawImage.width, rawImage.height));
  const image =
    scale < 1
      ? await rawImage.resize(Math.round(rawImage.width * scale), Math.round(rawImage.height * scale))
      : rawImage;

  const promptText = buildTarotVisionPrompt(expectedCards);
  let inputs;

  if (spec.key === 'fastvlm') {
    const messages = [{ role: 'user', content: `<image>${promptText}` }];
    const prompt = proc.apply_chat_template(messages, { add_generation_prompt: true });
    inputs = await proc(image, prompt, { add_special_tokens: false });
  } else {
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'image' },
          { type: 'text', text: promptText },
        ],
      },
    ];
    const prompt = proc.apply_chat_template(messages, { add_generation_prompt: true });
    inputs = await proc(prompt, image);
  }

  const outputs = await mdl.generate({
    ...inputs,
    max_new_tokens: 240,
    do_sample: false,
  });

  const inputLen = inputs.input_ids ? inputs.input_ids.dims.at(-1) : 0;
  const generated = inputLen ? outputs.slice(null, [inputLen, null]) : outputs;
  const decoded = proc.batch_decode(generated, { skip_special_tokens: true })[0] || '';
  const parsed = parseScanOutput(decoded);

  self.postMessage({
    type: 'result',
    device,
    modelId: spec.id,
    parsed,
  });
}

self.addEventListener('message', async (event) => {
  const msg = event.data || {};
  try {
    if (msg.type === 'scan') {
      await runScan(msg);
    } else if (msg.type === 'preload') {
      await ensureModel(msg.modelId);
      self.postMessage({ type: 'ready', modelId: loadedModelId, device: activeDevice });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err && err.message ? err.message : String(err),
    });
  }
});
