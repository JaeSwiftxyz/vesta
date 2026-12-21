import { invoke } from "@tauri-apps/api/core";
import { desktop, browser } from "../config/mode";
import { browserToken, requestSignal } from "./credentials";
import { maxBytes, readVideo, safeLink, validateMp4, VideoError } from "../lib/videoJob";

const base = "https://api.venice.ai/api/v1/";
type Action = "image_models" | "image" | "models" | "quote" | "queue" | "retrieve" | "complete" | "download" | "revoke" | "enhance";
export type Job = { model:string; queue_id:string; download_url?:string };
export type Media = {url:string; handle?:string};
export function release(media?: Media) {
  if (!media) return;
  URL.revokeObjectURL(media.url);
  if (media.handle) void invoke("video_discard",{handle:media.handle}).catch(()=>{});
}

export async function videoRequest(action:Action, payload:object, stop:AbortSignal):Promise<any> {
  stop.throwIfAborted();
  const link = action==="download" || action==="revoke";
  const url = link && safeLink((payload as Job).download_url);
  if (link && !url) throw new Error("Unavailable link");
  const binary = action==="download" || action==="retrieve";
  const signal = AbortSignal.any([stop,requestSignal(),AbortSignal.timeout(binary || action==="image" ? 300000 : 30000)]);
  if (desktop) {
    const id = crypto.randomUUID();
    const cancel = () => void invoke("video_cancel",{id}).catch(()=>{});
    signal.addEventListener("abort",cancel,{once:true});
    try {
      const result = await invoke<any>("video_request",{action,payload,id}).catch(error=>{
        throw new VideoError(error?.status || 502,error || {});
      });
      if (binary && result?.file === id) {
        try {
          const parts: ArrayBuffer[] = [];
          if (!(result.size>0 && result.size<=maxBytes)) throw new Error();
          for(let offset=0; offset<result.size; offset+=1024*1024) {
            signal.throwIfAborted();
            const chunk = await invoke<ArrayBuffer>("video_read",{handle:id,offset});
            if(chunk.byteLength !== Math.min(1024*1024,result.size-offset)) throw new Error();
            parts.push(chunk);
          }
          return {blob:new Blob(parts,{type:"video/mp4"}),handle:id};
        } catch {
          await invoke("video_discard",{handle:id}).catch(()=>{});
          throw new Error("Incomplete download");
        }
      }
      return result;
    } finally { signal.removeEventListener("abort",cancel); }
  }
  const direct = browser;
  const path = action==="image_models" ? "models?type=image" : action==="image" ? "image/generate" :
    action==="models" ? "models?type=video" : action==="enhance" ? "chat/completions" : "video/"+action;
  const method = link && !browser ? "POST" : action==="revoke" ? "DELETE" : action==="models" || action==="image_models" || link ? "GET" : "POST";
  const token = browser && !link ? browserToken() : null;
  if (browser && !link && !token) throw new VideoError(401);
  const res = await fetch((browser && url) || (direct ? base+path : "/api/video/"+action),{
    method, signal, credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", cache:"no-store",
    headers:{...(token && {Authorization:"Bearer "+token}), ...(method==="POST" && {"Content-Type":"application/json"})},
    body: method==="POST" ? JSON.stringify(payload) : undefined,
  });
  if(!res.ok) {
    const data = await res.json().catch(()=>null);
    throw new VideoError(res.status,{...(data?.error && typeof data.error==="object" ? data.error : {}),...data,retryAfter:res.headers.get('retry-after') || undefined});
  }
  if(action==="revoke") return {};
  if(binary && /^video\/mp4\b/i.test(res.headers.get("content-type") || "")) return {blob: await readVideo(res)};
  return res.json();
}

export async function retrieve(job:Job, signal:AbortSignal) {
  const {model,queue_id} = job;
  let result = await videoRequest("retrieve",{model,queue_id,delete_media_on_completion:false},signal);
  if (result.status==="PROCESSING") return {pending:result};
  if (result.status==="FAILED" || result.status==="ERROR") throw new VideoError(500,result);
  if (result.status==="COMPLETED") result = await videoRequest("download",job,signal);
  const media:Media = {url:"",handle:result.handle};
  try {
    if (!(result.blob instanceof Blob) || !await validateMp4(result.blob)) throw new Error();
    signal.throwIfAborted();
    media.url = URL.createObjectURL(result.blob);
    return {media, blob: result.blob as Blob};
  } catch {
    release(media);
    throw new Error("Invalid MP4");
  }
}
export async function cleanup(job:Job, signal:AbortSignal, done:Set<string>) {
  const {model,queue_id} = job;
  const tasks: Promise<void>[] = [];
  if (!done.has("complete")) tasks.push(videoRequest("complete",{model,queue_id},signal).then(r=>{
    if(r.success===true) done.add("complete");
  }));
  if (job.download_url && !done.has("revoke")) tasks.push(videoRequest("revoke",job,signal).then(()=>{
    done.add("revoke");
  }));
  await Promise.allSettled(tasks);
  return done.has("complete") && (!job.download_url || done.has("revoke"));
}
