import { useId, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../config/mode";
import type { VideoRecord } from "../lib/videoHistoryDb";
import { useVideo, usd } from "../hooks/useVideo";
import { combinedUsd, type ImageModel, durationOptions, modelResolution, resolutionKey, resolutionLabel, visibleResolutions, type Input } from "../lib/videoRouter";
import { enabledLimit } from "../lib/priceCeiling";
import { InfoTip } from "./InfoTip";
import { openPopup, Popup } from "./Popup";
import { modelLabel, track, trackToggle } from "../lib/analytics";
import type { PriceCeilingSettings, VeniceModel } from "../types";

export const videoTips = {
  mode: "Auto compares live prices across compatible models for you, while Manual lets you pick the exact model and settings.",
  quality: "Best Quality favors the strongest models, Balanced weighs quality against price, and Fast & Cheap picks the lowest verified price.",
  shape: "The frame of your video, such as 16:9 for widescreen, 9:16 for phones or 1:1 for square. When you start from an image, the video keeps that image's shape, and Shape is only used to create the starting frame.",
  duration: "How long the clip runs, and longer clips usually cost more.",
  resolution: "How sharp the video looks, and higher resolutions usually cost more and take longer.",
  sound: "Auto adds sound when a model can, With Sound only uses models that make audio, and Silent skips models that always add sound.",
  ceiling: "Vesta will not show or submit a video whose live USD quote is above this amount.",
  enhance: "A private Venice text model expands short ideas and polishes detailed scripts without removing details. This uses separate text credits.",
};
const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const shapeName: Record<string, string> = { "16:9": "Landscape", "9:16": "Vertical", "1:1": "Square" };

function Field({ id, label, tip, children, className = "" }: {
  id?: string; label: string; tip?: string; children: ReactNode; className?: string;
}) {
  return <div className={"vfield " + className}>
    <div className="vfield-head">
      {id ? <label htmlFor={id}>{label}</label> : <span>{label}</span>}
      {tip && <InfoTip label={label} text={tip} />}
    </div>
    {children}
  </div>;
}

function Choice({ id, label, tip, value, options, set, placeholder = "Auto" }: {
  id: string; label: string; tip?: string; value: string; options: { value: string; label: string }[];
  set: (v: string) => void; placeholder?: string;
}) {
  return <Field id={id} label={label} tip={tip}>
    <select id={id} value={value} onChange={e => set(e.target.value)}>
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </Field>;
}

function size(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function frameLabel(model?: ImageModel) {
  return model?.price === undefined ? "Estimated price unavailable" : usd(model.price);
}

export default function VideoWorkspace({ active, texts, cap, update, balance, spent, frameSpent }: {
  active: boolean; texts: VeniceModel[]; cap: PriceCeilingSettings;
  update: (c: PriceCeilingSettings) => void; balance: () => void; spent: (usd: number) => void; frameSpent: (usd: number) => void;
}) {
  const v = useVideo(active, texts, cap, balance, spent, frameSpent);
  const frameCost = frameLabel(v.imageModel);
  const { settings: s, edit, offer: o, stage, job, output, enhanced, excluded, shorter } = v;
  const uid = useId();
  const [confirmClear, setConfirmClear] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const current = v.recent.find(clip => clip.id === v.playing);

  async function download(clip: VideoRecord) {
    if (desktop) {
      try {
        const name = await invoke<string>("video_save_history", await clip.blob.arrayBuffer());
        v.setMessage("Saved " + name + " to Downloads.");
      } catch {
        v.setMessage("Could not save the file. Check your Downloads folder and disk space.");
      }
      return;
    }
    const link = document.createElement("a");
    const url = URL.createObjectURL(clip.blob);
    link.href = url;
    link.download = "Vesta.mp4";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const [manual, setManual] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [price, setPrice] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<{ name: string; size: number }>();
  const picker = useRef<HTMLInputElement>(null);
  const frameHelp = useRef<HTMLDialogElement>(null);
  // An image the user added themselves, as opposed to one made here.
  const uploaded = !!s.image && !v.attached;
  const selected = v.models.find(m => m.id === s.manual);
  const pool = selected ? [selected] : v.models;
  const matches = v.models.filter(m => (m.name + " " + m.id).toLowerCase().includes(search.toLowerCase()) &&
    (!filter || m.inputs.includes(filter as Input)) && (!s.resolution || !!modelResolution(m, s.resolution)) &&
    (s.sound === "Auto" || (s.sound === "Silent" ? !m.fixedAudio : m.audio || m.fixedAudio)));
  const locked = !!stage || reading || !!job;

  function image(next?: File) {
    if (!next || locked) return;
    if (!ACCEPT.includes(next.type) || next.size > 8 * 1024 * 1024) {
      v.setMessage("Choose a JPEG, PNG or WebP image up to 8 MB."); return;
    }
    edit({ image: "", input: "Text" }); setReading(true);
    const reader = new FileReader();
    reader.onloadend = () => {
      setReading(false);
      if (typeof reader.result === "string") {
        setFile({ name: next.name || "Pasted image", size: next.size });
        edit({ image: reader.result, input: /reference|same character/i.test(s.prompt) ? "Reference" : "Animate" });
      } else v.setMessage("Could not read this image.");
    };
    reader.readAsDataURL(next);
  }
  function removeImage() {
    setFile(undefined);
    edit({ image: "", input: "Text" });
  }
  function firstImage(list?: FileList | null) {
    return list ? Array.from(list).find(f => f.type.startsWith("image/")) ?? list[0] : undefined;
  }

  const durations = durationOptions(pool).map(d => ({ value: d, label: d }));
  const resolutions = visibleResolutions(v.models, selected).map(k => ({ value: k, label: resolutionLabel(k) }));
  const shapes = [...new Set([...(selected?.shapes.length ? [] : ["16:9", "9:16", "1:1"]), ...pool.flatMap(m => m.shapes)])]
    .map(a => ({ value: a, label: shapeName[a] ? a + " " + shapeName[a] : a }));
  const polling = job && !output;
  const ceiling = <Field label="Price ceiling" tip={videoTips.ceiling} className="vfield-ceiling">
    <div className="ceiling-row">
      <label className="switch">
        <input type="checkbox" role="switch" aria-label="Price ceiling" checked={cap.enabled}
          onChange={e => {
            update({ enabled: e.target.checked, maxUsd: enabledLimit(cap.maxUsd) });
            trackToggle("price_ceiling", e.target.checked);
          }} />
        <span aria-hidden="true">{cap.enabled ? "On" : "Off"}</span>
      </label>
      {cap.enabled && <label className="money">
        <span aria-hidden="true">$</span>
        <input type="number" min="0" step="any" aria-label="Maximum USD" value={cap.maxUsd || ""}
          onChange={e => update({ ...cap, maxUsd: Number(e.target.value) })} />
      </label>}
    </div>
  </Field>;

  return <section className="video-work" aria-label="Video studio" hidden={!active}
    onPaste={e => {
      const pasted = firstImage(e.clipboardData.files);
      if (pasted && !job && !output) { e.preventDefault(); image(pasted); }
    }}>
    <div className="video-inner">
      <header className="video-head">
        <div>
          <p className="video-eyebrow">Video studio</p>
          <h2>{output ? "Your video" : job ? "Creating your video" : "Create a video"}</h2>
        </div>
        {!job && !output && <div className="video-mode">
          <div className="segmented" role="group" aria-label="Video mode">
            {["Auto", "Manual"].map(mode => <button key={mode} type="button" className="btn" disabled={!!stage}
              aria-pressed={manual === (mode === "Manual")} onClick={() => {
                if (manual !== (mode === "Manual")) trackToggle("video_manual", mode === "Manual");
                setManual(mode === "Manual"); v.setImageId(""); edit({ manual: "", negative: "" }); v.setEnhance(mode === "Auto" && !v.detailed && !v.attached);
              }}>{mode}</button>)}
          </div>
          <InfoTip label="Auto and Manual" text={videoTips.mode} />
        </div>}
      </header>

      {active && !job && !output && <fieldset disabled={!!stage || reading}>
        <div className="video-panel prompt-panel">
          <label htmlFor={uid + "prompt"}>{enhanced
            ? `Enhanced prompt (${[...s.prompt].length} characters; original was ${[...v.original].length} characters)`
            : "Video prompt"}</label>
          <textarea id={uid + "prompt"} rows={4}
            placeholder={v.attached ? "Slow push in while the character turns toward the camera" : "A slow flight over a misty forest at sunrise"}
            value={s.prompt} onChange={e => edit({ prompt: e.target.value })} />
          <div className="prompt-foot">
            <div className="enhance">
              <label className="check">
                <input type="checkbox" checked={v.enhance} onChange={e => { v.setEnhance(e.target.checked); edit({}); trackToggle("enhance_prompt", e.target.checked); }} />
                Enhance prompt
              </label>
              <InfoTip label="Enhance prompt" text={videoTips.enhance} />
            </div>
            <div className="prompt-meta">
              {enhanced && <small>Enhanced with {enhanced.model}. Original kept.</small>}
              {v.original && <button type="button" className="btn btn-ghost tiny" onClick={v.restoreOriginal}>Use original</button>}
              {!enhanced && <small>{[...s.prompt].length.toLocaleString()} characters{selected && " of " + selected.limit.toLocaleString()}</small>}
            </div>
          </div>
          {v.detailed && !v.enhance && !enhanced && <small>Detailed prompts work best as written. Turn on Enhance to polish it.</small>}
          {v.rejected && <small role="alert">Enhancement shortened or changed your prompt, so your original was kept.</small>}
          <div className="lookup-option">
            <label className="check">
              <input type="checkbox" checked={v.lookup} disabled={!v.needsEnhancement} onChange={e => v.setLookup(e.target.checked)} />
              Look up how named people look (web)
            </label>
            <small>Some video models refuse real people's likenesses, and Venice asks for a real person's consent before their likeness is used.</small>
          </div>
          {v.needsEnhancement && <small className="enhance-note">{v.textModel ? "Uses separate Venice text credits with " + v.textModel.name + ". " +
            (v.cost === "unknown" ? "Price unavailable." : "Estimated cost " + usd(Number(v.cost.toPrecision(4))) + ".") : "No text model available. Your original prompt will be used."}</small>}
        </div>

        <div className="video-panel frame-option">
          <div className="enhance">
            <label className="check">
              <input type="checkbox" checked={v.frameOpen} disabled={uploaded}
                onChange={e => v.chooseFrame(e.target.checked)} />
              Create a starting frame image first
            </label>
            <button type="button" className="info-tip" aria-label="About starting frames" aria-haspopup="dialog"
              onClick={e => openPopup(frameHelp.current, e.currentTarget)}>
              <span aria-hidden="true">i</span>
            </button>
          </div>
          {uploaded && <small>You added your own image below. Remove it if you would rather create a starting frame here.</small>}
          {!uploaded && !v.frameOpen && !v.attached && <small>Optional. Preview a low cost still image before you pay for video.</small>}
          {v.frameOpen && !uploaded && <section className="frame-panel" aria-label="Starting frame">
            <label htmlFor={uid + "frame-prompt"}>Starting frame prompt</label>
            <textarea id={uid + "frame-prompt"} rows={3} placeholder="A knight in silver armor in a misty forest at sunrise, wide shot"
              value={v.framePrompt} onChange={e => v.setFramePrompt(e.target.value)} />
            <small>Describe the still image only. Describe the camera movement and action in the Video prompt box above.</small>
            {manual && v.images.length > 0 && <Field id={uid + "image-model"} label="Image model">
              <select id={uid + "image-model"} value={v.imageModel.id} onChange={e => v.setImageId(e.target.value)}>
                {v.images.map(m => <option key={m.id} value={m.id}>{m.name} ({frameLabel(m)})</option>)}
              </select>
            </Field>}
            {v.preview && <img src={v.preview.url} alt="Starting frame preview" />}
            {v.imageModel && <p>{v.preview ? "Next frame" : "One starting frame"} with {v.imageModel.name} at {v.shape}
              {v.imageModel.price !== undefined && <> costs <strong>{frameCost} USD</strong></>}.</p>}
            {(v.preview || v.sessionFrames > 0) && <p>Spent on frames so far: {usd(v.sessionFrames)}</p>}
            {v.attached && !v.preview && <p>Your starting frame is attached below. You can make a different one if you like.</p>}
            {!s.image && !v.preview && <small>Generate a frame and choose Use as starting frame to continue, or turn this option off.</small>}
            {v.frameWarning && <p role="alert">{v.frameWarning}</p>}
            <div className="video-actions">
              {v.preview && <button type="button" className="btn btn-primary"
                onClick={() => { setFile(undefined); v.attachFrame(); }}>Use as starting frame</button>}
              <button type="button" className={v.preview || v.attached ? "btn" : "btn btn-primary"} disabled={!!v.frameWarning || !v.framePrompt.trim()}
                onClick={() => void v.generateFrame()}>{v.preview || v.attached ? "Retry frame (" + frameCost + ")" : "Generate starting frame for " + frameCost}</button>
              {v.preview && <button type="button" className="btn btn-ghost" onClick={v.discardFrame}>Discard frame</button>}
            </div>
          </section>}
        </div>

        <div className={"video-drop" + (dragging ? " dragging" : "") + (s.image ? " filled" : "")}
          onDragOver={e => { e.preventDefault(); if (!locked) setDragging(true); }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
          onDrop={e => { e.preventDefault(); setDragging(false); image(firstImage(e.dataTransfer.files)); }}>
          <input ref={picker} type="file" accept={ACCEPT.join(",")} hidden tabIndex={-1}
            onChange={e => { image(e.target.files?.[0]); e.target.value = ""; }} />
          {s.image ? <div className="drop-preview">
            <img src={s.image} alt="Video input" />
            <div className="drop-info">
              {v.attached && s.input === "Animate" && <p>Starting frame attached. Your video will animate from this exact opening image. Next, describe the camera movement and action in the Video prompt box.</p>}
              <strong>{file?.name ?? "Image added"}</strong>
              <small>{file ? size(file.size) + ". " : ""}Sent to Venice only when you generate.</small>
              <div className="segmented small" role="group" aria-label="Use image as">
                {(["Animate", "Reference"] as const).map(kind => <button key={kind} type="button" className="btn"
                  aria-pressed={s.input === kind} onClick={() => edit({ input: kind })}>{kind}</button>)}
              </div>
            </div>
            <div className="drop-actions">
              <button type="button" className="btn btn-ghost" onClick={() => picker.current?.click()}>Replace</button>
              <button type="button" className="btn btn-ghost" onClick={removeImage}>Remove image</button>
            </div>
          </div> : <button type="button" className="drop-target" onClick={() => picker.current?.click()}
            aria-describedby={uid + "drop-help"}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-9 9" />
            </svg>
            <span className="drop-title">{reading ? "Reading image" : "Add a starting image"}</span>
            <span className="drop-help" id={uid + "drop-help"}>Optional. Drop, paste or click to browse. JPEG, PNG or WebP up to 8 MB.</span>
          </button>}
        </div>

        {manual && <div className="video-panel">
          <div className="video-grid three">
            <Field id={uid + "search"} label="Search models">
              <input id={uid + "search"} value={search} placeholder="Name or ID" onChange={e => { setSearch(e.target.value); edit({ manual: "" }); }} />
            </Field>
            <Choice id={uid + "filter"} label="Input filter" value={filter} placeholder="All types"
              options={["Text", "Animate", "Reference"].map(x => ({ value: x, label: x }))}
              set={value => { setFilter(value); edit({ manual: "" }); }} />
            <Field id={uid + "model"} label="Video model">
              <select id={uid + "model"} value={s.manual} onChange={e => {
                edit({ manual: e.target.value, duration: "", shape: "", resolution: "" });
                if (e.target.value) track("model_pick", { where: "video", model: modelLabel(e.target.value, v.models) });
              }}>
                <option value="">Choose a model</option>
                {matches.map(m => <option key={m.id} value={m.id}>{m.name} ({m.inputs.join(", ")}{m.audio ? ", Sound" : m.fixedAudio ? ", Built in sound" : ""})</option>)}
              </select>
            </Field>
          </div>
        </div>}

        <div className="video-panel">
          <div className="video-grid">
            {!manual && <Choice id={uid + "quality"} label="Quality" tip={videoTips.quality}
              value={s.quality === "Best Quality" ? "" : s.quality} placeholder="Best Quality"
              options={["Balanced", "Fast & Cheap"].map(x => ({ value: x, label: x }))}
              set={quality => edit({ quality: quality || "Best Quality" })} />}
            <Choice id={uid + "shape"} label="Shape" tip={videoTips.shape} value={s.shape} options={shapes} set={shape => edit({ shape })} />
            {manual && <Choice id={uid + "sound"} label="Sound" tip={videoTips.sound} value={s.sound === "Auto" ? "" : s.sound}
              options={["With Sound", "Silent"].map(x => ({ value: x, label: x }))} set={sound => edit({ sound: sound || "Auto" })} />}
            <Choice id={uid + "duration"} label="Duration" tip={videoTips.duration} value={s.duration} options={durations} set={duration => edit({ duration })} />
            <Choice id={uid + "resolution"} label="Resolution" tip={videoTips.resolution} value={s.resolution ? resolutionKey(s.resolution) : ""}
              options={resolutions} set={resolution => edit({ resolution })} />
            {!manual && <Choice id={uid + "sound"} label="Sound" tip={videoTips.sound} value={s.sound === "Auto" ? "" : s.sound}
              options={["With Sound", "Silent"].map(x => ({ value: x, label: x }))} set={sound => edit({ sound: sound || "Auto" })} />}
            {manual && <Field id={uid + "negative"} label="Exclude from video">
              <input id={uid + "negative"} value={s.negative} placeholder="Blur, text, watermarks" onChange={e => edit({ negative: e.target.value })} />
            </Field>}
            {ceiling}
          </div>
        </div>

        {v.warning && <p role="alert">{v.warning}</p>}
        <div className="video-actions">
          <button type="button" className="btn btn-primary" disabled={(v.frameOpen && !s.image) || !!v.warning || !s.prompt.trim() || !v.models.length ||
            (manual && !matches.some(m => m.id === s.manual))} onClick={() => void v.prepare()}>Prepare video</button>
          {manual && <button type="button" className="btn" disabled={!s.prompt.trim() || !matches.length || !!v.warning}
            onClick={() => void v.prepare(matches)}>Compare model prices</button>}
          <button type="button" className="btn btn-ghost refresh" onClick={() => void v.discover()}>Refresh models</button>
        </div>


        {(excluded || shorter) && <div className="video-panel" role="status">
          {excluded && o && <p>Your {usd(cap.maxUsd)} ceiling left out {excluded.m.name} ({excluded.quote.duration}{excluded.quote.resolution && ", " + resolutionLabel(excluded.quote.resolution)}) at {usd(excluded.price)}. Vesta picked {o.m.name} at {usd(o.price)} instead.</p>}
          {shorter && <>
            <p>Or make a {shorter.duration} clip with {shorter.name} for {usd(shorter.price)}.</p>
            <button type="button" className="btn" onClick={() => void v.prepare(undefined,shorter.duration)}>Prepare {shorter.duration} clip</button>
          </>}
        </div>}
        {v.offers.length > 0 && <details className="video-panel compare" open={manual && !o}><summary>Compare live prices</summary>
          <label>Filter by maximum USD<input type="number" step="any" value={price} onChange={e => setPrice(e.target.value)} /></label>
          {v.offers.slice().sort((a, b) => a.price - b.price).filter(item => !price || item.price <= Number(price)).map(item =>
            <button key={JSON.stringify(item.quote)} className="btn compare-row" onClick={() => {
              setManual(true); v.setEnhance(false); setSearch(""); setFilter("");
              edit({ manual: item.m.id, resolution: item.quote.resolution ? resolutionKey(item.quote.resolution) : "", duration: item.quote.duration });
            }}><span>{item.m.name}</span> <span>{[item.quote.resolution && resolutionLabel(item.quote.resolution), item.quote.duration].filter(Boolean).join(" ")}</span> <strong>{usd(item.price)}</strong></button>)}
        </details>}

        {o && <article className="video-card quote-card">
          <div className="quote-head">
            <div>
              <p className="video-eyebrow">Live quote</p>
              <h3>{o.m.name}</h3>
            </div>
            <strong className="quote-price">{usd(o.price)} <span>USD</span></strong>
          </div>
          <p>{manual ? "Your selected model." : s.quality === "Fast & Cheap" ? "Lowest verified price for your settings." :
            "Chosen for " + (o.sound ? "sound and " : "") +
            (s.input === "Text" ? "text to video" : s.input === "Animate" ? "image animation" : "reference support") +
            (cap.enabled ? " within your limit." : " at the selected quality.")}</p>
          <ul className="quote-specs" aria-label="Video settings">
            {[o.quote.duration, o.quote.resolution && resolutionLabel(o.quote.resolution), o.quote.aspect_ratio,
              o.quote.audio === true ? "Sound on" : o.m.fixedAudio ? "Built in sound" : "Silent"].filter(Boolean).map(x => <li key={x as string}>{x}</li>)}
          </ul>
          <p className="quote-note">Venice can change this price. Vesta checks it again before submitting. Review your prompt above.</p>
          {(v.attached || v.frames > 0) && <div className="frame-total">
            <p>Starting frame(s) already spent: {usd(v.frames)}</p>
            <p>This video generation quote: {usd(o.price)}</p>
            <p><strong>Combined total for this clip: {usd(combinedUsd(v.frames, o.price))}</strong></p>
          </div>}
          <button type="button" className="btn btn-primary" onClick={() => void v.generate()}>Generate video for {usd(o.price)}</button>
        </article>}
      </fieldset>}

      <div role="status" className="video-status">
        {stage && <><p>{stage}{v.percent !== undefined ? " (estimated " + v.percent + "%)" : ""}</p>
          <progress value={v.percent} max={100} aria-label="Video progress" /></>}
        {polling && <><p>Venice may keep generating and charging you if you stop checking. Keep Vesta open to retrieve this video.</p>
          <button className="btn" onClick={stage ? v.stop : v.resume}>{stage ? "Stop checking" : "Resume checking"}</button></>}
      </div>
      {output && <article className="video-card output-card">
        <video ref={player} controls playsInline src={output.url} onError={() => v.setMessage("Preview is unavailable. Download the MP4 to play it on your device.")} />
        {current && <p>{current.prompt}</p>}
        <div className="video-actions">
          {output.handle ? <button className="btn btn-primary" onClick={() => void invoke<string>("video_save", { handle: output.handle })
            .then(name => v.setMessage("Saved " + name + " to Downloads."), () => v.setMessage("Could not save the file. Check your Downloads folder and disk space."))}>Download MP4</button> :
            desktop && current ? <button className="btn btn-primary" onClick={() => void download(current)}>Download MP4</button> :
            <a download="Vesta.mp4" className="btn btn-primary" href={output.url}>Download MP4</a>}
          <button className="btn" disabled={!!stage} onClick={v.reset}>Edit prompt</button>
          <button className="btn" disabled={!!stage} onClick={() => { v.reset(); v.newClip(); v.setLookup(false); setFile(undefined); edit({ prompt: "", image: "", input: "Text", hint: "" }); v.setEnhance(!manual); }}>Create another</button>
        </div>
        {v.cleanupPending && <p>Your video is safe here. Venice cleanup is pending. <button disabled={!!stage} className="btn" onClick={v.resume}>Retry cleanup</button></p>}
      </article>}
      {v.message && <p role="alert">{v.message}</p>}
      <section className="recent-videos" aria-label="Recent videos">
        <div className="video-head">
          <h3>Recent videos</h3>
          {!!v.recent.length && (confirmClear ? <div className="video-actions">
            <span>Delete all saved videos?</span>
            <button className="btn" onClick={() => setConfirmClear(false)}>Cancel</button>
            <button className="btn" onClick={() => {
              setConfirmClear(false);
              void v.updateHistory("clear");
            }}>Confirm clear all</button>
          </div> : <button className="btn" onClick={() => setConfirmClear(true)}>Clear all</button>)}
        </div>
        <small>Saved only on this device (up to 12 recent videos). Clearing site data removes them.</small>
        {v.historyError && <p role="alert">{v.historyError}</p>}
        {!!v.recent.length && <div className="recent-strip">
          {v.recent.map(clip => <article key={clip.id} className="video-card" aria-current={current === clip}>
            <strong title={clip.prompt}>{clip.prompt}</strong>
            <small>{new Date(clip.createdAt).toLocaleString()}<br />
              {[clip.model, clip.duration, clip.resolution, size(clip.sizeBytes), usd(clip.estimatedCostUsd)].filter(Boolean).join(" / ")}</small>
            <div className="video-actions">
              <button className="btn" disabled={locked} onClick={() => {
                v.replay(clip);
                requestAnimationFrame(() => {
                  player.current?.scrollIntoView({block: "center"});
                  void player.current?.play().catch(() => {});
                });
              }}>Replay</button>
              <button className="btn" onClick={() => void download(clip)}>Download</button>
              <button className="btn" onClick={() => {
                setConfirmClear(false);
                void v.updateHistory({remove: clip.id});
              }}>Delete</button>
            </div>
          </article>)}
        </div>}
      </section>
    </div>
    <Popup panel={frameHelp} className="trust" label="About starting frames">
      <h2>About starting frames</h2>
      <h3>What it is for</h3>
      <p>A starting frame is a still image that your video begins from. It costs much less than a video, so you can preview the exact characters, lighting and framing before you pay for video generation.</p>
      <h3>Why it helps</h3>
      <p>Video models lock onto the look, lighting and subjects in your starting frame. That gives you much more consistent results and avoids wasting money on a bad clip.</p>
      <h3>How to use it</h3>
      <ol>
        <li>Describe the still image in the Starting frame prompt box.</li>
        <li>Click Generate starting frame until you like the preview, then click Use as starting frame.</li>
        <li>Describe the camera movement and action in the Video prompt box.</li>
        <li>Prepare the video, review the price and generate it.</li>
      </ol>
      <button type="button" className="btn btn-primary" data-popup-focus onClick={() => frameHelp.current?.close()}>Got it</button>
    </Popup>
  </section>;
}
