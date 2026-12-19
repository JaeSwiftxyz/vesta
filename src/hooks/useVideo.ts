import { useEffect, useRef, useState } from "react";
import type { PriceCeilingSettings, VeniceModel } from "../types";
import { allowed, candidates, defaults, intent, rank, validPrice, videoModels, type Model, type Offer, type Settings } from "../lib/videoRouter";
import { progress, VideoError } from "../lib/videoJob";
import { videoHistory, maxHistoryBytes, type VideoRecord } from "../lib/videoHistoryDb";
import { cleanup, release, retrieve, videoRequest, type Job, type Media } from "../services/video";
import { estimateRequestCostUsd, validLimit, limitPrompt } from "../lib/priceCeiling";

const direction = "Rewrite the idea as one concise video production prompt with subject, camera, lighting, timing, motion and sound. Preserve exact dialogue and all requested constraints. Return only the prompt.";
export const usd = (n:number) => "$"+(n===0 || n>=0.01 && Number(n.toFixed(2))===n ? n.toFixed(2) : String(n));
function wait(ms:number,signal:AbortSignal) {
  return new Promise<void>((resolve,reject)=>{
    const cancel=()=>{clearTimeout(timer);reject();};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",cancel);resolve();},ms);
    signal.addEventListener("abort",cancel,{once:true});
  });
}
export function useVideo(active:boolean, texts:VeniceModel[], cap:PriceCeilingSettings, balance:()=>void, spent:(usd:number)=>void) {
  const [models,setModels]=useState<Model[]>([]);
  const [settings,setSettings]=useState(defaults);
  const [enhance,setEnhance]=useState(true);
  const [original,setOriginal]=useState("");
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
  const offer=approvedCap===capKey ? rank(offers,settings.quality,cap)[0] : undefined;
  const textModel=texts.filter(t=>t.privacy==="private" || t.privacy==="anonymized")
    .sort((a,b)=>Number(!!b.traits?.includes("fastest"))-Number(!!a.traits?.includes("fastest")) ||
      Number(b.privacy==="private")-Number(a.privacy==="private"))[0];
  const idea=settings.prompt.trim();
  const description=idea+"\nSound: "+settings.sound+". Input: "+settings.input+". "+
    [settings.duration,settings.shape,settings.resolution].filter(Boolean).join(" ");
  const cost=estimateRequestCostUsd({systemPrompt:direction,messages:[],draftText:description,pendingImageCount:0,maxTokens:512},textModel);
  const blocked=cap.enabled && (!validLimit(cap.maxUsd) || (enhance && !!textModel && (cost==="unknown" || cost>cap.maxUsd)));

  function edit(change:Partial<Settings>) {
    setOffers([]);setMessage("");setSettings(prev=>({...prev,...change}));
  }
  function stop(){
    running.current?.abort();running.current=null;setStage("");setPercent(undefined);
  }
  useEffect(()=>()=>{running.current?.abort();running.current=null;release(media.current);},[]);
  useEffect(()=>{setOffers([]);},[capKey]);
  async function run(label:string,work:(signal:AbortSignal)=>Promise<void>) {
    if(running.current) return;
    const controller=new AbortController();
    running.current=controller;
    setStage(label);setMessage("");
    try { await work(controller.signal); }
    catch(e) {
      if(!controller.signal.aborted) setMessage(e instanceof VideoError ? e.message : "The request could not finish. Check your connection and try again.");
    } finally { if(running.current===controller) stop(); }
  }
  function discover(){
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

  async function price(item:Offer["quote"],signal:AbortSignal) {
    const data=await videoRequest("quote",item,signal);
    if(!validPrice(data?.quote)) throw new Error();
    return data.quote as number;
  }
  function prepare(compare?:Model[]){
    if(!idea || blocked || job) return;
    setOffers([]);
    return run(enhance ? "Enhancing prompt" : "Checking prices",async signal=>{
      let s=settings;
      if(!compare && enhance && textModel) {
        try {
          const data=await videoRequest("enhance",{model:textModel.id,stream:false,max_completion_tokens:512,
            messages:[{role:"system",content:direction},{role:"user",content:description}],
            venice_parameters:{enable_web_search:"off",enable_web_scraping:false,include_venice_system_prompt:false}},signal);
          signal.throwIfAborted();
          balance();
          const prompt=data?.choices?.[0]?.message?.content?.trim();
          if(!prompt) throw new Error();
          setOriginal(original || idea);
          // A rewrite must not remove requested sound or change timing and framing.
          const requested=intent(settings);
          // The original idea stays as a hint so Auto keeps its sound preference
          // without turning it into a strict filter.
          s={...s,prompt,hint:original || idea,shape:requested.shape,duration:requested.duration,resolution:requested.resolution || ""};
          setSettings(s);
        } catch {
          signal.throwIfAborted();
          setMessage("Enhancement failed. Your original prompt is ready to review.");
        }
        setEnhance(false);
      }
      if (!s.prompt.trim()) return;
      const list=compare ? candidates(compare,{...s,manual:""}) : candidates(models,s);
      if(!list.length) {
        const pool=(compare || models).filter(m=>compare || !s.manual || m.id===s.manual);
        const inputs=pool.filter(m=>m.inputs.includes(s.input));
        const want=intent(s);
        if(!inputs.length) setMessage("No model supports this input. Choose another model or change how the image is used.");
        else if(want.strict && want.audio && !inputs.some(m=>m.audio || m.fixedAudio)) setMessage("No compatible model can add sound. Set Sound to Auto or Silent, or try another input.");
        else if(want.strict && !want.audio && inputs.every(m=>m.fixedAudio)) setMessage(s.manual ? "This model always adds sound. Set Sound to Auto or With Sound." : "Every compatible model adds sound. Set Sound to Auto or With Sound.");
        else if(inputs.every(m=>[...s.prompt.trim()].length>m.limit)) setMessage("Shorten your prompt to fit the model limit of "+Math.max(...inputs.map(m=>m.limit))+" characters.");
        else setMessage("No compatible model. Check the sound, duration, resolution and shape.");
        return;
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
      else if(!rank(quotes,s.quality,cap).length) setMessage("The lowest verified price is "+usd(Math.min(...quotes.map(q=>q.price)))+". This exceeds your price ceiling.");
      else if(quotes.length<list.length) setMessage("Some prices were unavailable. Only verified prices are shown.");
    });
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
          await finish(current,signal);return;
        }
        if(!result.pending) throw new Error();
        setPercent(progress(result.pending));
        setStage("Generating video");failures=0;
      } catch(e) {
        signal.throwIfAborted();
        if(e instanceof VideoError && !e.retry) {
          setMessage(e.message);setJob(undefined);balance();return;
        }
        if(!(e instanceof VideoError) || ++failures>3) {
          setMessage(e instanceof VideoError ? e.message : "Could not retrieve a valid MP4. Resume to retry this job.");return;
        }
        setStage("Waiting to retry");
        await wait(e.delay || 3000*2**failures,signal);
        continue;
      }
      await wait(document.hidden ? 15000 : Date.now()-start<30000 ? 3000 : 10000,signal);
    }
    setMessage("Checking paused after 30 minutes. Resume to check this job.");
  }
  function generate() {
    if(!offer || job || running.current) return;
    return run("Confirming live price",async signal=>{
      const now=await price(offer.quote,signal);
      signal.throwIfAborted();
      if(JSON.stringify(latest.current)!==capKey || now!==offer.price || !allowed(now,latest.current)) {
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
        if(!signal.aborted) setMessage(e instanceof VideoError && e.status<500 ? e.message :
          (e instanceof VideoError ? e.message+" " : "")+
          "Check your Venice account before trying again. The submission may have gone through.");
        return;
      }
      submitted.current = {prompt: offer.body.prompt, duration: offer.quote.duration,
        resolution: offer.quote.resolution ?? "", estimatedCostUsd: now};
      cleaned.current.clear();quoted.current.set(current.queue_id,now);setJob(current);balance();
      await poll(current,signal);
    });
  }
  function reset(){
    setPlaying(undefined);
    release(media.current);media.current=undefined;setOutput(undefined);setJob(undefined);setCleanupPending(false);
    setMessage("");setOffers([]);
  }
  return {settings,edit,models,discover,enhance,setEnhance,original,setOriginal,offer,offers,prepare,generate,
    recent,historyError,playing,replay,updateHistory,
    stage,message,setMessage,job,percent,output,reset,cleanupPending,stop,cost,textModel,
    warning:blocked ? !validLimit(cap.maxUsd) ? limitPrompt : "Enhancement exceeds your limit or has no price. Turn it off to continue." : "",
    resume:()=>job && run("Checking video",signal=>output ? finish(job,signal) : poll(job,signal))};
}
