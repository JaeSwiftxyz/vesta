import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const fields = {
  image: ["model","prompt","negative_prompt","width","height","aspect_ratio","format","safe_mode","hide_watermark","return_binary"],
  quote: ["model","duration","resolution","aspect_ratio","audio","hdr"],
  queue: ["model","duration","resolution","aspect_ratio","audio","prompt","negative_prompt","image_url"],
  retrieve: ["model","queue_id","delete_media_on_completion"],
  complete: ["model","queue_id"],
  enhance: ["model","messages","max_completion_tokens","stream","venice_parameters"],
  download: ["queue_id","model","download_url"],
  revoke: ["queue_id","model","download_url"],
};
// Venice reports what was wrong as a string or as an error object. Cap the length here too.
function detail(data) {
  const text = [data?.message, data?.error, data?.error?.message].find(v => typeof v === "string" && v.trim());
  return text ? text.slice(0, 500) : undefined;
}
export function registerVideo(app,getKey,origins,send=fetch) {
  const issued = new Map();
  async function route(req,res) {
    res.set("Cache-Control","no-store");
    const action = req.path.split("/").pop();
    const link = action==="download" || action==="revoke";
    const body = req.body || {};
    if ((req.headers.origin && !origins.includes(req.headers.origin)) ||
      (action!=="models" && action!=="image_models" && (!req.is("application/json") || !body.model ||
        Object.keys(body).some(k=>!fields[action].includes(k))))) return res.sendStatus(400);
    if (action==="image") {
      if (typeof body.model!=="string" || !body.model.trim() || typeof body.prompt!=="string" || !body.prompt.trim()) return res.sendStatus(400);
      body.return_binary=false;
    }
    if (link && (!body.download_url || issued.get(body.queue_id)!==body.download_url)) return res.sendStatus(403);
    if (action==="retrieve" && body.delete_media_on_completion!==false) return res.sendStatus(400);
    if (action==="queue" && (!body.prompt || !body.duration)) return res.sendStatus(400);
    if (body.image_url && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(body.image_url)) return res.sendStatus(400);
    const key=getKey();
    if(!key) return res.sendStatus(401);
    const stop=new AbortController();
    res.on("close",()=>stop.abort());
    const path=action==="image_models" ? "models?type=image" : action==="image" ? "image/generate" :
      action==="models" ? "models?type=video" : action==="enhance" ? "chat/completions" : "video/"+action;
    try {
      const response=await send(link ? body.download_url : "https://api.venice.ai/api/v1/"+path,{
        method:link ? action==="download" ? "GET":"DELETE" : req.method,
        headers:link ? {} : {Authorization:"Bearer "+key,"Content-Type":"application/json"},
        body:!link && req.method==="POST" ? JSON.stringify(body):undefined,
        redirect:"error",signal:AbortSignal.any([stop.signal,AbortSignal.timeout(300000)])
      });
      if (response.ok && ["retrieve","download"].includes(action) && /^video\/mp4\b/i.test(response.headers.get("content-type")||"")) {
        res.type("video/mp4");
        const size=response.headers.get("content-length");
        if(size && !response.headers.has("content-encoding")) res.set("Content-Length",size);
        return await pipeline(Readable.fromWeb(response.body),res);
      }
      if(response.ok && action==="revoke") {
        issued.delete(body.queue_id);
        return res.json({});
      }
      const data=await response.json().catch(()=>({}));
      if(!response.ok) {
        const retry=response.headers.get("retry-after");
        if(retry) res.set("Retry-After",retry);
        return res.status(response.status>=400 ? response.status : 502).json({
          credits_refunded:data?.credits_refunded ?? data?.error?.credits_refunded,
          retryable:data?.retryable ?? data?.error?.retryable,
          // Only a bad request carries a message. The client sanitizes it before display.
          ...((response.status===400 || response.status===422) && {message:detail(data)})
        });
      }
      if(action==="queue" && data.queue_id && typeof data.download_url==="string" &&
        URL.canParse(data.download_url) && new URL(data.download_url).origin==="https://api.venice.ai") {
        if (issued.size>=100) issued.delete(issued.keys().next().value);
        issued.set(data.queue_id,data.download_url);
      }
      res.json(data);
    } catch {
      if(!res.headersSent) res.sendStatus(502);
      else res.destroy();
    }
  }
  app.get("/api/video/image_models",route);
  app.get("/api/video/models",route);
  for(const action of Object.keys(fields)) app.post("/api/video/"+action,route);
}
