import { ceilingVerdict, validLimit } from "./priceCeiling.js";
import type { PriceCeilingSettings } from "../types";

export type Input = "Text" | "Animate" | "Reference";
export type Sound = "Auto" | "With Sound" | "Silent";
export type Settings = {
  prompt: string; image: string; input: Input; manual: string; negative: string;
  quality: string; shape: string; duration: string; resolution: string; sound: string;
  /** The original idea before prompt enhancement. Only read for sound and
   * framing intent, never sent to Venice. */
  hint?: string;
};
export const defaults: Settings = {
  prompt: "", image: "", input: "Text", manual: "", negative: "", quality: "Best Quality",
  shape: "", duration: "", resolution: "", sound: "Auto", hint: "",
};

function strings(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(v => typeof v === "string" && v))] : [];
}

/** Upscaler scale factors such as 1x, 2x and 4x are not output resolutions. */
export function isScale(value: string) {
  return /^\d+(?:\.\d+)?x$/i.test(value.trim());
}
/** One display key per resolution, so 1080p and 1080P (or 4k and 2160p)
 * show once. Each model still sends its own exact string. */
export function resolutionKey(value: string) {
  const v = value.trim().toLowerCase();
  if (v === "4k" || v === "uhd" || v === "2160p") return "2160p";
  if (v === "fhd") return "1080p";
  if (v === "hd") return "720p";
  return v;
}
export function resolutionRank(key: string) {
  const k = resolutionKey(key);
  if (isScale(k)) return 100000 + parseFloat(k);
  if (k === "2k") return 1440.5;
  const p = k.match(/^(\d{3,4})p$/);
  if (p) return Number(p[1]);
  const n = k.match(/^(\d+)k$/);
  return n ? Number(n[1]) * 540 : 50000;
}
export function resolutionLabel(key: string) {
  const k = resolutionKey(key);
  if (k === "2160p") return "4K";
  return /^\d+k$/.test(k) ? k.toUpperCase() : k;
}
export function modelResolution(m: { resolutions: string[] }, key: string) {
  const k = resolutionKey(key);
  return m.resolutions.find(r => resolutionKey(r) === k);
}
/** Deduplicated display keys sorted low to high. */
export function resolutionOptions(models: { resolutions: string[] }[]) {
  return [...new Set(models.flatMap(m => m.resolutions.map(resolutionKey)))]
    .sort((a, b) => resolutionRank(a) - resolutionRank(b) || a.localeCompare(b));
}
/** Durations such as 4s, 5s and 10s, sorted by number of seconds. */
export function durationOptions(models: { durations: string[] }[]) {
  return [...new Set(models.flatMap(m => m.durations))].sort((a, b) => parseInt(a) - parseInt(b));
}

const preferredImages = ["z-image-turbo", "qwen-image-2-1-turbo", "grok-imagine-image"];
export function imageModels(raw: any) {
  const list = raw?.data ?? raw;
  const seen = new Set<string>();
  return (Array.isArray(list) ? list : []).flatMap(m => {
    const id = m?.id;
    if (typeof id !== "string" || !id || seen.has(id) || (m.type && m.type !== "image")) return [];
    seen.add(id);
    const spec = m.model_spec ?? {};
    const c = spec.constraints ?? {};
    const p = spec.pricing ?? m.pricing ?? {};
    // Requests omit quality and resolution. Only use the published default tier.
    const tier = p.quality?.[c.defaultResolution]?.[c.defaultQuality]
      ?? p.resolutions?.[c.defaultResolution] ?? p.generation ?? p.image ?? p.per_image;
    const amount = tier?.usd ?? tier;
    const priority = preferredImages.indexOf(id);
    return [{id, name: typeof spec.name === "string" ? spec.name as string : id,
      price: validPrice(amount) ? amount : undefined,
      priority: priority < 0 ? preferredImages.length : priority,
      shapes: strings(c.aspectRatios ?? c.aspect_ratios),
      limit: Number(c.promptCharacterLimit) || Infinity,
      divisor: Number(c.widthHeightDivisor) || 0}];
  }).sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.priority - b.priority);
}
export type ImageModel = ReturnType<typeof imageModels>[number];

export function frameSize(model: ImageModel, shape: string) {
  if (model.shapes.length) return model.shapes.includes(shape) ? {aspect_ratio:shape} : undefined;
  if (!model.divisor) return {aspect_ratio:shape};
  // Models without ratio presets use dimensions in multiples of their divisor.
  const [w,h] = shape.split(":").map(Number);
  const scale = Math.floor(1024 / Math.max(w,h) / model.divisor) * model.divisor;
  if (!(scale > 0 && w > 0 && h > 0)) return;
  return {width:w*scale, height:h*scale};
}

export function combinedUsd(frames: number, video: number) {
  // Avoid binary addition noise on the receipt and at the exact ceiling.
  return Number((frames + video).toPrecision(15));
}

export function videoModels(raw: any) {
  const list = raw?.data ?? raw;
  const seen = new Set<string>();
  return (Array.isArray(list) ? list : []).flatMap(m => {
    const id = m?.id;
    if (!id || typeof id !== "string" || seen.has(id) || (m.type && m.type !== "video")) return [];
    const spec = m.model_spec ?? {};
    const c = spec.constraints ?? {};
    const caps = spec.capabilities ?? {};
    // Video to video models (upscalers, recast, editing) need a source video,
    // which Vesta does not send.
    if (c.video_input === true || c.model_type === "video") return [];
    const name = typeof spec.name === "string" ? spec.name : id;
    const traits = [...new Set([...strings(spec.traits), ...strings(spec.model_sets)])];
    const modes = [spec.model_type, spec.type, spec.video_type, c.input_type, c.video_type, spec.input_type, ...strings(spec.input_types), ...strings(c.input_types),
      ...strings(caps.inputModes), ...strings(caps.inputTypes), ...strings(spec.traits)].join(" ").toLowerCase().replaceAll("_", "-");
    const hints = /\b([tir]2v|(?:text|image|reference)-to-video)\b/.test(modes)
      ? modes : (modes + " " + id + " " + name).toLowerCase().replaceAll("_", "-");
    const inputs: Input[] = [];
    const requiresImage = c.requires_image || c.model_type === "image-to-video";
    if (!requiresImage && (caps.supportsTextToVideo ?? /\b(t2v|text-to-video|text to video|text)\b/.test(hints))) inputs.push("Text");
    if (caps.supportsImageToVideo ?? /\b(i2v|image-to-video|image to video|image)\b/.test(hints)) inputs.push("Animate");
    if (caps.supportsReferenceToVideo ?? /\b(r2v|reference-to-video|reference to video|reference)\b/.test(hints)) inputs.push("Reference");
    if (!inputs.length && requiresImage && caps.supportsImageToVideo !== false) inputs.push("Animate");
    if (!inputs.length && caps.supportsTextToVideo !== false && !requiresImage) inputs.push("Text");
    const durations = strings(c.durations).filter(d => /^[1-9]\d*s$/.test(d)).sort((a,b) => parseInt(a)-parseInt(b));
    const all = strings(c.resolutions);
    // Keep scale factors only for a model that offers nothing else.
    const sized = all.filter(r => !isScale(r));
    const resolutions = (sized.length ? sized : all).sort((a,b) => resolutionRank(b)-resolutionRank(a));
    const limit = c.prompt_character_limit;
    // Venice reports sound in constraints: audio means the model can make
    // sound and audio_configurable means the request can turn it on or off.
    // Older capability flags are still honored.
    const legacy = caps.supportsAudioConfig ?? spec.supportsAudioConfig ?? c.supportsAudioConfig ?? m.supportsAudioConfig;
    const audio = legacy === true || (legacy === undefined && c.audio === true && c.audio_configurable === true);
    const fixedAudio = !audio && (caps.supportsAudio === true || caps.supportsNativeAudio === true ||
      (c.audio === true && c.audio_configurable !== true));
    seen.add(id);
    return [{ id: id as string, name: name as string, inputs, durations, resolutions, shapes: strings(c.aspect_ratios),
      limit: Number.isSafeInteger(limit) && limit > 0 ? Number(limit) : 2500,
      audio, fixedAudio, dialogue: caps.supportsDialogue === true, traits,
      upscaler: !sized.length && all.length > 0 }];
  });
}
export type Model = ReturnType<typeof videoModels>[number];

/** Resolutions the dropdown may show for these models. */
export function visibleResolutions(models: Model[], selected?: Model) {
  const keys = resolutionOptions(selected ? [selected] : models);
  return selected?.upscaler ? keys : keys.filter(k => !isScale(k));
}

export function intent(s: Settings) {
  const text = (s.prompt + " " + (s.hint ?? "")).toLowerCase();
  const silent = /\b(silent|mute|no (?:sound|audio)|without (?:sound|audio))\b/.test(text);
  const dialogue = !/\b(no|without) (dialogue|speech|talking)\b/.test(text) && /\b(speak\w*|talk\w*|dialogue|says?|presenter|narrat\w*|voiceover)\b/.test(text);
  const strict = s.sound === "With Sound" || s.sound === "Silent";
  // Auto treats the prompt as a preference only. It never blocks a model.
  const audio = strict ? s.sound === "With Sound"
    : silent ? false : dialogue || /\b(music|audio|sound|singing)\b/.test(text) ? true : undefined;
  const shape = s.shape || text.match(/\b\d+:\d+\b/)?.[0] ||
    (/\b(vertical|portrait|tiktok|reels)\b/.test(text) ? "9:16" : /\bsquare\b/.test(text) ? "1:1" :
      /\blandscape\b/.test(text) ? "16:9" : "");
  const seconds = text.match(/\b(\d+)[ -]?(?:s|sec|seconds?)\b/)?.[1];
  const written = text.match(/\b(\d{3,4}p|[24]k)\b/)?.[1];
  return { audio, strict, dialogue, shape, duration: s.duration || (seconds ? seconds+"s" : ""),
    resolution: s.resolution ? resolutionKey(s.resolution) : written ? resolutionKey(written) : undefined,
    action: /\b(action|chase|cinematic|cinema|b-roll)\b/.test(text) };
}

export function candidates(models: Model[], s: Settings) {
  const i = intent(s);
  const animate = s.input === "Animate" && !!s.image;
  return models.flatMap(m => {
    if ((s.manual && s.manual !== m.id) || !m.inputs.includes(s.input as Input) || !m.durations.length ||
      (s.input !== "Text" && !s.image) || [...s.prompt].length > m.limit ||
      (i.duration && !m.durations.includes(i.duration)) ||
      (i.resolution && !modelResolution(m, i.resolution)) ||
      (i.shape && !animate && m.shapes.length && !m.shapes.includes(i.shape)) ||
      (i.strict && i.audio && !m.audio && !m.fixedAudio) || (i.strict && !i.audio && m.fixedAudio)) return [];
    const duration = i.duration || (m.durations.includes("5s") ? "5s" : m.durations[0]);
    // Image to video models read the shape from the image and reject
    // aspect_ratio. Shape only applies to text to video and to the starting
    // frame image, which is generated separately.
    const shape = animate ? "" : i.shape || (m.shapes.includes("16:9") ? "16:9" : m.shapes[0]);
    // Auto prefers sound when the model lets the request turn it on.
    const audio = m.audio ? i.audio ?? true : undefined;
    const sound = audio === true || m.fixedAudio;
    const exact = i.resolution ? modelResolution(m, i.resolution) : undefined;
    const resolutions = exact ? [exact] : m.resolutions.length ? m.resolutions : [undefined];
    return resolutions.map(resolution => {
      const quote = { model: m.id, duration, ...(resolution && {resolution}), ...(shape && {aspect_ratio:shape}),
        ...(audio !== undefined && {audio}) };
      const body = { ...quote, prompt:s.prompt, ...(s.image && {image_url:s.image}),
        ...(s.negative.trim() && {negative_prompt:s.negative.trim()}) };
      const fit = (i.dialogue && i.audio && m.dialogue ? 5 : 0) +
        (i.action && m.traits.some(t => ["cinematic","motion","action"].includes(t)) ? 3 : 0) +
        (i.strict ? 0 : i.audio === true ? (sound ? 2 : 0) : i.audio === false ? (m.fixedAudio ? -2 : 0) : sound ? 0.25 : 0);
      const quality = (m.traits.includes("highest_quality") ? 2 : 0) + (resolution ? Math.min(resolutionRank(resolution), 2160) : 0)/1080;
      return {m, quote, body, fit, quality, sound, fast: m.traits.includes("fastest") || m.traits.includes("fast")};
    });
  });
}
export type Candidate = ReturnType<typeof candidates>[number];
export type Offer = Candidate & { price:number };

/** Keep the excluded offer's exact options when an affordable choice exists.
 * Otherwise search all shorter compatible clips, including shorter-only models. */
export function* shorterQuotes(models: Model[], settings: Settings, best: Offer, hasChoice: boolean) {
  const seconds = parseInt(best.quote.duration);
  if (hasChoice) {
    if (seconds > 5 && best.m.durations.includes("5s")) {
      yield {m:best.m, quote:{...best.quote,duration:"5s"}};
    }
    return;
  }
  for (const duration of durationOptions(models)) {
    if (parseInt(duration) >= seconds) break;
    yield* candidates(models,{...settings,duration});
  }
}

export function validPrice(price: unknown): price is number {
  return typeof price === "number" && Number.isFinite(price) && price >= 0;
}
export function allowed(price: number, cap: PriceCeilingSettings) {
  return validPrice(price) && (!cap.enabled || (validLimit(cap.maxUsd) && ceilingVerdict(price,cap.maxUsd).ok));
}
export function rank(offers: Offer[], quality: string, cap: PriceCeilingSettings, frames = 0) {
  const options = offers.filter(o => validPrice(o.price) && allowed(combinedUsd(frames,o.price),cap));
  const max = Math.max(...options.map(o => o.price),0.000001);
  function score(o:Offer) {
    return o.fit + o.quality + (quality === "Balanced" ? Number(o.fast)*0.4 - 2*o.price/max : 0);
  }
  return options.sort((a,b) => (quality === "Fast & Cheap" ? a.price-b.price || Number(b.fast)-Number(a.fast) : 0)
    || score(b)-score(a) || a.price-b.price || a.m.id.localeCompare(b.m.id));
}
