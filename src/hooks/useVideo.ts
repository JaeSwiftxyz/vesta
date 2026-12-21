import { useEffect, useRef, useState } from "react";
import type { PriceCeilingSettings, VeniceModel } from "../types";
import { combinedUsd, imageModels, frameSize, type ImageModel, allowed, candidates, defaults, intent, rank, shorterQuotes, validPrice, videoModels, type Model, type Offer, type Settings } from "../lib/videoRouter";
import { progress, VideoError } from "../lib/videoJob";
import { videoHistory, maxHistoryBytes, type VideoRecord } from "../lib/videoHistoryDb";
import { cleanup, release, retrieve, videoRequest, type Job, type Media } from "../services/video";
import { estimateRequestCostUsd, validLimit, limitPrompt } from "../lib/priceCeiling";
import { isUncensored } from "../lib/modelPolicy.js";
import { modelLabel, track, trackError, trackFirstUse } from "../lib/analytics";

const instruction = "You prepare prompts for AI video models. If the idea is short, expand it into one clear shot description in this order: camera shot and movement, subject and action, setting and lighting, physical detail, mood and sound. If the idea is already detailed, only polish wording and add missing camera, lighting or sound detail. Never summarize, shorten, reorder or drop anything. Keep every named person, character, object, action, story beat, line of dialogue and on-screen text exactly as written and in the same order. Do not add new characters, dialogue or text. Use positive phrasing. Return only the prompt.";
const appearance = " For any named real person in the idea, you may add a short factual description of their usual public appearance, such as hair, build and signature clothing. Keep the person's name.";
const maxTokens = 2048;

function writer(texts: VeniceModel[]) {
  const privateModels = texts.filter(t => t.privacy === "private");
  const uncensored = privateModels.filter(isUncensored);
  return privateModels.find(t => t.id === "venice-uncensored-1-2")
    ?? uncensored.find(t => t.capabilities?.supportsReasoning === false)
    ?? uncensored[0] ?? privateModels.find(t => t.traits?.includes("fastest")) ?? privateModels[0];
}

function cleanRewrite(value: string) {
  let prompt = value.trim();
  // Wrappers may also appear inside one another.
  for (let i = 0; i < 3; i++) {
    prompt = prompt.replace(/^Enhanced prompt:\s*/i, "")
      .replace(/^\x60{3}(?:[\w-]+\r?\n)?([\s\S]*?)\x60{3}$/, "$1")
      .replace(/^(?:"([^"]*)"|“([^”]*)”|'([^']*)'|‘([^’]*)’)$/, "$1$2$3$4").trim();
  }
  return prompt;
}

function preservesPrompt(original: string, prompt: string) {
  const length = [...original].length;
  if (!prompt || (length > 600 && [...prompt].length < length * 0.9)) return false;
  const quotes = /"([^"]+)"|“([^”]+)”|«([^»]+)»|(?<![\p{L}\p{N}])['‘](.+?)['’](?![\p{L}\p{N}])/gsu;
  let position = 0;
  for (const match of original.matchAll(quotes)) {
    const text = match[1] ?? match[2] ?? match[3] ?? match[4];
    const index = prompt.indexOf(text, position);
    if (index < 0) return false;
    position = index + text.length;
  }
  return true;
}
export const usd = (n:number) => "$"+(n===0 || n>=0.01 && Number(n.toFixed(2))===n ? n.toFixed(2) : String(n));
function wait(ms:number,signal:AbortSignal) {
  return new Promise<void>((resolve,reject)=>{
    const cancel=()=>{clearTimeout(timer);reject();};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",cancel);resolve();},ms);
    signal.addEventListener("abort",cancel,{once:true});
  });
}
export function useVideo(active:boolean, texts:VeniceModel[], cap:PriceCeilingSettings, balance:()=>void, spent:(usd:number)=>void, frameSpent:(usd:number)=>void) {
  const [models,setModels]=useState<Model[]>([]);
  const [settings,setSettings]=useState(defaults);
  const [images,setImages]=useState<ImageModel[]>([]);
  const [imageId,setImageId]=useState("");
  const [frameOpen,setFrameOpen]=useState(false);
  // The still image has its own prompt so it never overwrites the motion prompt.
  const [framePrompt,setFramePrompt]=useState("");
  const [preview,setPreview]=useState<{url:string; shape:string}>();
  const [attached,setAttached]=useState(false);
  const [frames,setFrames]=useState(0);
  const [sessionFrames,setSessionFrames]=useState(0);
  const videoShapes=models.filter(m=>m.inputs.includes("Animate") && (!settings.manual || m.id===settings.manual))
    .flatMap(m=>m.shapes);
  const shape=intent({...settings,prompt:framePrompt,hint:""}).shape || intent(settings).shape ||
    (videoShapes.includes("16:9") ? "16:9" : videoShapes[0] || "16:9");
  const frameIdea=framePrompt.trim();
  const fits=(m:ImageModel)=>[...framePrompt].length<=m.limit && !!frameSize(m,shape);
  const imageModel=images.find(m=>m.id===imageId) ?? images.find(fits) ?? images[0];
  const framePrice=imageModel?.price;
  const frameWarning=!images.length ? "No image models available. Refresh models to try again."
    : framePrice===undefined ? "Estimated price unavailable. Choose a model with a verified price."
    : !models.some(m=>m.inputs.includes("Animate") && (!settings.manual || m.id===settings.manual) &&
        (!m.shapes.length || m.shapes.includes(shape))) ? "Choose a video model and shape that support image animation."
    : !fits(imageModel) ? "Choose another image model for this shape or prompt length."
    : !allowed(combinedUsd(frames,framePrice),cap) ? "This frame exceeds your remaining price ceiling."
    : "";
  const [enhance,setEnhance]=useState(true);
  const [lookup,setLookup]=useState(false);
  const [original,setOriginal]=useState("");
  const [enhancement,setEnhancement]=useState<{model:string} | "rejected">();
  const enhanced = enhancement === "rejected" ? undefined : enhancement;
  const detailed = [...settings.prompt].length > 600;
  const needsEnhancement = enhance && !enhancement;
  const web = lookup ? "on" : "off";
  const direction = instruction + (lookup ? appearance : "");
  const [offers,setOffers]=useState<Offer[]>([]);
  const [stage,setStage]=useState("");
  const [message,setMessage]=useState("");
  const [percent,setPercent]=useState<number>();
  const [job,setJob]=useState<Job>();
  const [output,setOutput]=useState<Media>();
  const [cleanupPending,setCleanupPending]=useState(false);
  const media=useRef<Media | undefined>(undefined);
  const [recent, setRecent] = useState<VideoRecord[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [playing, setPlaying] = useState<string>();
  const submitted = useRef<Pick<VideoRecord, "prompt" | "duration" | "resolution" | "estimatedCostUsd"> | null>(null);

  async function updateHistory(change?: Parameters<typeof videoHistory>[0]) {
    try {
      const rows = await videoHistory(change);
      setRecent(rows);
      if (change && playing && (change === "clear" || ("remove" in change && change.remove === playing))
        && !running.current && !job && media.current === output) reset();
      if (change) setHistoryError("");
    } catch {
      setHistoryError(change && change !== "clear" && "save" in change
        ? "Could not save this video on this device. Download it before leaving."
        : "Could not access recent videos. Check your browser storage settings.");
    }
  }
  useEffect(() => { if (active) void updateHistory(); }, [active]);

  function replay(clip: VideoRecord) {
    if (running.current || job) return;
    release(media.current);
    media.current = {url: URL.createObjectURL(clip.blob)};
    setOutput(media.current);
    setPlaying(clip.id);
    setMessage("");
  }
  const running=useRef<AbortController | null>(null);
  const latest=useRef(cap);
  latest.current=cap;
  // Confirmed quote per job, and the jobs already added to the spend total,
  // so resuming or retrying cleanup never counts a video twice.
  const quoted=useRef(new Map<string,number>());
  const billed=useRef(new Set<string>());
  const onSpend=useRef(spent);
  onSpend.current=spent;
  const cleaned=useRef(new Set<string>());
  const loaded=useRef(0);
  const [approvedCap,setApprovedCap]=useState("");
  const capKey=JSON.stringify(cap);
  const offer=approvedCap===capKey ? rank(offers,settings.quality,cap,frames)[0] : undefined;
  const textModel=writer(texts);
  const idea=settings.prompt.trim();
  const description=idea+"\nSound: "+settings.sound+". Input: "+settings.input+". "+
    [settings.duration,settings.shape,settings.resolution].filter(Boolean).join(" ");
  const cost=estimateRequestCostUsd({systemPrompt:direction,messages:[],draftText:description,pendingImageCount:0,maxTokens,web},textModel);
  const blocked=cap.enabled && (!validLimit(cap.maxUsd) || (needsEnhancement && !!textModel && (cost==="unknown" || cost>cap.maxUsd)));

  function edit(change:Partial<Settings>) {
    if (change.image !== undefined) {
      setAttached(false);
      setPreview(undefined);
      setFrameOpen(false);
    }
    if (change.prompt !== undefined) {
      setEnhancement(undefined);
      if (!change.prompt) setOriginal("");
      if ([...change.prompt].length > 600) setEnhance(false);
      change = {...change, hint:""};
    }
    setOffers([]);setMessage("");setSettings(prev=>({...prev,...change}));
  }
  function restoreOriginal() {
    edit({prompt:original});
    setOriginal("");
    setEnhance(false);
  }
  function stop(){
    running.current?.abort();running.current=null;setStage("");setPercent(undefined);
  }
  useEffect(()=>()=>{running.current?.abort();running.current=null;release(media.current);},[]);
  useEffect(()=>{setOffers([]);},[capKey]);
  async function run(label:string,work:(signal:AbortSignal)=>Promise<void>,area="video") {
    if(running.current) return;
    const controller=new AbortController();
    running.current=controller;
    setStage(label);setMessage("");
    try { await work(controller.signal); }
    catch(e) {
      if(controller.signal.aborted) return;
      trackError(area,e);
      setMessage(e instanceof VideoError ? e.message : "The request could not finish. Check your connection and try again.");
    } finally { if(running.current===controller) stop(); }
  }
  const imageLoad=useRef<AbortController | null>(null);
  useEffect(()=>()=>imageLoad.current?.abort(),[]);
  function discover(){
    imageLoad.current?.abort();
    const controller=new AbortController();
    imageLoad.current=controller;
    setImages([]);
    void videoRequest("image_models",{},controller.signal).then(data=>{
      if (!controller.signal.aborted) setImages(imageModels(data));
    }).catch(()=>{ /* Video quotes still work without the image catalog. */ });
    setOffers([]);
    return run("Finding video models",async signal=>{
      const list=videoModels(await videoRequest("models",{},signal));
      signal.throwIfAborted();
      setModels(list);loaded.current=Date.now();
      if(!list.length) setMessage("No video models are available. Refresh to try again.");
    });
  }
  useEffect(()=>{
    if(active && !job && !media.current && Date.now()-loaded.current>900000) void discover();
  },[active]);

  function generateFrame() {
    if (!frameOpen || !frameIdea || frameWarning || framePrice===undefined || job || running.current) return;
    if (Date.now()-loaded.current>900000) {
      void discover();
      setMessage("Prices are being refreshed. Review the frame price before generating.");
      return;
    }
    const size=frameSize(imageModel,shape);
    if (!size) return;
    const model=modelLabel(imageModel.id,images);
    return run("Generating starting frame",async signal=>{
      let data;
      try {
        data=await videoRequest("image",{model:imageModel.id,prompt:framePrompt,...size,
          format:"png",return_binary:false},signal);
        signal.throwIfAborted();
      } catch (error) {
        if (!signal.aborted) track("frame_made",{outcome:"failed",model});
        if (error instanceof VideoError && error.status<500) throw error;
        if (!signal.aborted) {
          trackError("frame",error);
          setMessage("Check your Venice account before trying again. The frame may have been charged.");
        }
        return;
      }
      const encoded=data?.images?.[0];
      if (typeof encoded!=="string" || !/^[A-Za-z0-9+/]+=*$/.test(encoded)) {
        track("frame_made",{outcome:"failed",model});
        setMessage("No usable frame was returned. Check your Venice account before trying again.");
        return;
      }
      track("frame_made",{outcome:"ok",model});
      setFrames(n=>combinedUsd(n,framePrice));
      setSessionFrames(n=>combinedUsd(n,framePrice));
      frameSpent(framePrice);
      balance();
      setPreview({url:"data:image/png;base64,"+encoded,shape});
    },"frame");
  }

  function attachFrame() {
    if (!preview || running.current) return;
    setSettings(prev=>({...prev,image:preview.url,input:"Animate",shape:preview.shape}));
    setOffers([]);
    setAttached(true);
    setPreview(undefined);
    setMessage("");
    track("frame_used");
  }
  function discardFrame() { setPreview(undefined); }
  function chooseFrame(on:boolean) {
    // Turning the option off drops an unused preview but keeps an attached frame.
    setOffers([]);setMessage("");
    setFrameOpen(on);
    if (!on) setPreview(undefined);
  }

  async function price(item:Offer["quote"],signal:AbortSignal) {
    const data=await videoRequest("quote",item,signal);
    if(!validPrice(data?.quote)) throw new Error();
    return data.quote as number;
  }
  const best = cap.enabled && approvedCap===capKey ? rank(offers,settings.quality,{...cap,enabled:false})[0] : undefined;
  const excluded = best && offer && best.price>offer.price && !allowed(combinedUsd(frames,best.price),cap) ? best : undefined;
  const [alternative,setAlternative]=useState<{source:Offer; duration:string; name:string; price:number}>();
  // Advice is independent of approval. Never wait for it to unlock Generate.
  useEffect(()=>{
    if (!best || (offer && !excluded) || stage) return;
    const controller=new AbortController();
    const {signal}=controller;
    async function checkShorter(source:Offer) {
      for (const {m,quote} of shorterQuotes(models,settings,source,!!offer)) {
        if (signal.aborted) return;
        try {
          const amount=await price(quote,signal);
          if (!signal.aborted && allowed(combinedUsd(frames,amount),cap)) {
            setAlternative({source,duration:quote.duration,name:m.name,price:amount});
            return;
          }
        } catch (e) {
          if (e instanceof VideoError && [401,402,429].includes(e.status)) return;
        }
      }
    }
    void checkShorter(best);
    return ()=>controller.abort();
  },[best,excluded,offer,models,settings,stage,capKey,frames]);
  const shorter=best && alternative?.source===best ? alternative : undefined;
  function prepare(compare?:Model[], shorterDuration?:string, starting?:Settings){
    if(!idea || (!starting && blocked) || job) return;
    setOffers([]);
    const rewrite = !starting && !compare && !shorterDuration && needsEnhancement && textModel;
    const mode = compare ? "compare" : shorterDuration ? "shorter" : starting ? "frame" : settings.manual ? "manual" : "auto";
    const report = (outcome:string) => track("video_quote",{mode,input:(starting ?? settings).input.toLowerCase(),enhance:!!rewrite,outcome});
    const quote = async (signal:AbortSignal)=>{
      let s=starting ?? settings;
      if (shorterDuration) {
        s={...settings,duration:shorterDuration};
        setSettings(s);
      }
      if(rewrite) {
        try {
          const data=await videoRequest("enhance",{model:rewrite.id,stream:false,max_completion_tokens:maxTokens,
            messages:[{role:"system",content:direction},{role:"user",content:description}],
            venice_parameters:{enable_web_search:web,disable_thinking:true,strip_thinking_response:true,
              enable_web_scraping:false,include_venice_system_prompt:false}},signal);
          signal.throwIfAborted();
          balance();
          const choice=data?.choices?.[0];
          const prompt=cleanRewrite(choice?.message?.content ?? "");
          if(choice?.finish_reason==="length" || !preservesPrompt(settings.prompt,prompt)) {
            track("video_enhance",{outcome:"kept_original"});
            setEnhancement("rejected");
          } else {
            track("video_enhance",{outcome:"ok"});
            setOriginal(original || settings.prompt);
            setEnhancement({model:rewrite.name});
            const requested=intent(settings);
            s={...s,prompt,hint:idea,shape:requested.shape,duration:requested.duration,resolution:requested.resolution || ""};
            setSettings(s);
          }
        } catch {
          signal.throwIfAborted();
          track("video_enhance",{outcome:"failed"});
          setMessage("Enhancement failed. Your original prompt is ready to review.");
        }
      }
      if (!s.prompt.trim()) return report("none");
      const list=compare ? candidates(compare,{...s,manual:""}) : candidates(models,s);
      if(!list.length) {
        const pool=(compare || models).filter(m=>compare || !s.manual || m.id===s.manual);
        const inputs=pool.filter(m=>m.inputs.includes(s.input));
        const want=intent(s);
        if(!inputs.length) setMessage("No model supports this input. Choose another model or change how the image is used.");
        else if(want.strict && want.audio && !inputs.some(m=>m.audio || m.fixedAudio)) setMessage("No compatible model can add sound. Set Sound to Auto or Silent, or try another input.");
        else if(want.strict && !want.audio && inputs.every(m=>m.fixedAudio)) setMessage(s.manual ? "This model always adds sound. Set Sound to Auto or With Sound." : "Every compatible model adds sound. Set Sound to Auto or With Sound.");
        else if(inputs.every(m=>[...s.prompt].length>m.limit)) setMessage("Shorten your prompt to fit the model limit of "+Math.max(...inputs.map(m=>m.limit))+" characters.");
        else setMessage("No compatible model. Check the sound, duration, resolution and shape.");
        return report("none");
      }
      setStage("Checking live prices");
      const quotes:Offer[]=[];
      let index=0;
      async function worker() {
        while(index<list.length && !signal.aborted) {
          const item=list[index++];
          try {quotes.push({...item,price:await price(item.quote,signal)});}
          catch(e) {
            if(e instanceof VideoError && [401,402,429].includes(e.status)) throw e;
          }
        }
      }
      await Promise.all([worker(),worker()]);
      signal.throwIfAborted();
      if(JSON.stringify(latest.current)!==capKey) return;
      setOffers(quotes);setApprovedCap(compare ? "" : capKey);
      if(!quotes.length) setMessage("No live price was available. Try again.");
      else if(!rank(quotes,s.quality,cap,frames).length) setMessage("The lowest verified price is "+usd(Math.min(...quotes.map(q=>q.price)))+(frames ? ". With "+usd(frames)+" spent on frames, this exceeds your price ceiling." : ". This exceeds your price ceiling."));
      else if(quotes.length<list.length) setMessage("Some prices were unavailable. Only verified prices are shown.");
      report(!quotes.length ? "none" : !rank(quotes,s.quality,cap,frames).length ? "over_ceiling" : "ok");
    };
    return run(rewrite ? "Enhancing prompt" : "Checking prices",signal=>quote(signal).catch(error=>{
      if(!signal.aborted) report("error");
      throw error;
    }));
  }
  const submittedMeta=useRef<{input:string; duration:string; resolution:string; sound:boolean}>(undefined);
  function reportVideo(outcome:"completed"|"failed"|"timeout", model:string) {
    track("video_done",{outcome,model:modelLabel(model,models),...submittedMeta.current});
    if(outcome==="completed") trackFirstUse("video");
  }
  function bill(current:Job) {
    const amount=quoted.current.get(current.queue_id);
    if(amount===undefined || billed.current.has(current.queue_id)) return;
    billed.current.add(current.queue_id);
    onSpend.current(amount);
  }
  async function finish(current:Job,signal:AbortSignal) {
    const ok=await cleanup(current,signal,cleaned.current);
    signal.throwIfAborted();
    setCleanupPending(!ok);
    if(ok) setJob(undefined);
    balance();
  }
  async function poll(current:Job,signal:AbortSignal) {
    const start=Date.now();
    let failures=0;
    setStage("Checking video");
    while(Date.now()-start<1800000) {
      try {
        const result=await retrieve(current,signal);
        if(signal.aborted){release(result.media);return;}
        if(result.media) {
          media.current=result.media;setOutput(result.media);setStage("Cleaning up");
          const blob = result.blob;
          if (blob.size > maxHistoryBytes) {
            setHistoryError("This video exceeds the 150 MB history limit. Download it before leaving.");
          } else if (submitted.current) {
            const id = crypto.randomUUID();
            setPlaying(id);
            void updateHistory({save: {...submitted.current, id, createdAt: Date.now(), model: current.model,
              mimeType: blob.type, sizeBytes: blob.size, blob}});
          }
          bill(current);
          reportVideo("completed",current.model);
          await finish(current,signal);return;
        }
        if(!result.pending) throw new Error();
        setPercent(progress(result.pending));
        setStage("Generating video");failures=0;
      } catch(e) {
        signal.throwIfAborted();
        if(e instanceof VideoError && !e.retry) {
          reportVideo("failed",current.model);trackError("video",e);
          setMessage(e.message);setJob(undefined);balance();return;
        }
        if(!(e instanceof VideoError) || ++failures>3) {
          reportVideo("failed",current.model);trackError("video",e);
          setMessage(e instanceof VideoError ? e.message : "Could not retrieve a valid MP4. Resume to retry this job.");return;
        }
        setStage("Waiting to retry");
        await wait(e.delay || 3000*2**failures,signal);
        continue;
      }
      await wait(document.hidden ? 15000 : Date.now()-start<30000 ? 3000 : 10000,signal);
    }
    reportVideo("timeout",current.model);
    setMessage("Checking paused after 30 minutes. Resume to check this job.");
  }
  function generate() {
    if(!offer || job || running.current) return;
    return run("Confirming live price",async signal=>{
      const now=await price(offer.quote,signal);
      signal.throwIfAborted();
      if(JSON.stringify(latest.current)!==capKey || now!==offer.price || !allowed(combinedUsd(frames,now),latest.current)) {
        trackError("video",null,"price_changed");
        setOffers([]);setMessage("The price or limit changed. Prepare again to review a new quote.");return;
      }
      setStage("Submitting video");setOffers([]);
      let current:Job;
      try {
        const data=await videoRequest("queue",offer.body,signal);
        signal.throwIfAborted();
        if(data?.model!==offer.m.id || typeof data.queue_id!=="string" || !data.queue_id) throw new Error();
        current={model:data.model,queue_id:data.queue_id,download_url:data.download_url};
      } catch(e) {
        if(!signal.aborted) trackError("video",e);
        if(!signal.aborted) setMessage(e instanceof VideoError && e.status<500 ? e.message :
          (e instanceof VideoError ? e.message+" " : "")+
          "Check your Venice account before trying again. The submission may have gone through.");
        return;
      }
      submitted.current = {prompt: offer.body.prompt, duration: offer.quote.duration,
        resolution: offer.quote.resolution ?? "", estimatedCostUsd: now};
      submittedMeta.current = {input:settings.input.toLowerCase(), duration:offer.quote.duration,
        resolution:offer.quote.resolution ?? "", sound:offer.quote.audio===true || !!offer.m.fixedAudio};
      cleaned.current.clear();quoted.current.set(current.queue_id,now);setJob(current);balance();
      await poll(current,signal);
    });
  }
  function reset(){
    setPlaying(undefined);
    release(media.current);media.current=undefined;setOutput(undefined);setJob(undefined);setCleanupPending(false);
    setMessage("");setOffers([]);
  }
  return {images,imageModel,setImageId,frameOpen,chooseFrame,framePrompt,setFramePrompt,discardFrame,preview,attached,frames,sessionFrames,shape,frameWarning,generateFrame,attachFrame,
    newClip:()=>{setFrames(0);setFramePrompt("");},settings,edit,models,discover,enhance,setEnhance,enhanced,detailed,needsEnhancement,lookup,setLookup,
    original,restoreOriginal,rejected:enhancement==="rejected",offer,offers,prepare,generate,excluded,shorter,
    recent,historyError,playing,replay,updateHistory,
    stage,message,setMessage,job,percent,output,reset,cleanupPending,stop,cost,textModel,
    warning:blocked ? !validLimit(cap.maxUsd) ? limitPrompt : "Enhancement exceeds your limit or has no price. Turn it off to continue." : "",
    resume:()=>job && run("Checking video",signal=>output ? finish(job,signal) : poll(job,signal))};
}
