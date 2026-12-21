import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {registerVideo} from "../server/videoRoutes.js";
test("Image proxy restricts fields and forces JSON output",async t=>{
 const app=express(),calls=[];
 app.use(express.json());
 registerVideo(app,()=>"dummy",[],async (path,opts)=>{
   calls.push([path,opts.method,opts.body]);
   return Response.json({});
 });
 const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());
 await new Promise(r=>server.once("listening",r));
 const url="http://127.0.0.1:"+server.address().port+"/api/video/image";
 const post=body=>fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 await fetch(url+"_models");
 for(const body of [{model:"a"},{prompt:"city"},{model:"a",prompt:" "},{model:"a",prompt:"city",variants:2}])
   assert.equal((await post(body)).status,400);
 await post({model:"a",prompt:"city",return_binary:true});
 assert.deepEqual(calls,[
   ["https://api.venice.ai/api/v1/models?type=image","GET",undefined],
   ["https://api.venice.ai/api/v1/image/generate","POST",JSON.stringify({model:"a",prompt:"city",return_binary:false})]
 ]);
});
test("Loopback proxy streams binary and never authenticates the signed URL",async t=>{
 const app=express();app.use(express.json());
 const calls=[],url="https://api.venice.ai/example.mp4";
 registerVideo(app,()=>"dummy",[],async (path,opts)=>{
   calls.push({path,opts});
   if(path.endsWith("/queue")) return Response.json({queue_id:"q",download_url:url});
   if(opts.method==="DELETE") return new Response(null,{status:204});
   return new Response("media",{headers:{"content-type":"video/mp4"}});
 });
 const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());
 await new Promise(r=>server.once("listening",r));
 const post=(action,data)=>fetch("http://127.0.0.1:"+server.address().port+"/api/video/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:"fixture",...data})});
 const job={queue_id:"q",download_url:url};
 assert.equal((await post("download",job)).status,403);
 assert.equal((await post("queue",{hdr:true})).status,400);
 await post("queue",{prompt:"city",duration:"5s"});
 assert.equal(await (await post("download",job)).text(),"media");
 await post("revoke",job);
 assert.deepEqual(calls.map(c=>c.opts.method),["POST","GET","DELETE"]);
 for(const call of calls.slice(1)) assert.deepEqual(call.opts.headers,{});
});
test("Proxy forwards a short message only for rejected requests",async t=>{
 const app=express();app.use(express.json());
 registerVideo(app,()=>"dummy",[],async path=>path.endsWith("/queue")
   ? Response.json({error:{message:"aspect_ratio is not supported"},credits_refunded:false},{status:422})
   : Response.json({error:"internal detail"},{status:500}));
 const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());
 await new Promise(r=>server.once("listening",r));
 const post=(action,data)=>fetch("http://127.0.0.1:"+server.address().port+"/api/video/"+action,{method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({model:"fixture",...data})});
 const rejected=await post("queue",{prompt:"city",duration:"5s"});
 assert.equal(rejected.status,422);
 assert.deepEqual(await rejected.json(),{credits_refunded:false,message:"aspect_ratio is not supported"});
 const failed=await post("retrieve",{queue_id:"q",delete_media_on_completion:false});
 assert.equal(failed.status,500);
 assert.equal("message" in await failed.json(),false);
});
