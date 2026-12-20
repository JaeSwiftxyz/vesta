import { test } from "node:test";
import assert from "node:assert/strict";
import {videoModels,defaults,candidates,intent,rank,allowed,durationOptions,resolutionOptions,resolutionLabel,visibleResolutions,shorterQuotes} from "../src/lib/videoRouter.ts";

const raw=(id,extra={})=>({id,model_spec:{constraints:{durations:["10s","5s"],resolutions:["720p","1080p"],aspect_ratios:["9:16","16:9"]},...extra}});
const models=videoModels({data:[raw("new-t2v",{capabilities:{supportsAudioConfig:true}}),raw("slow-i2v"),raw("r2v"),raw("cheap-t2v"),null,raw("r2v")]});
const pick=opts=>candidates(models,{...defaults,prompt:"City",...opts});
test("Image constraints override text hints and the default input",()=>{
 const ids=["runway-gen4-5","runway-gen4-turbo","flux-3-first-last-frame-to-video","pixverse-c1-transition","pixverse-v5.6-transition","minimax-h3-max-multi-angle"];
 const list=videoModels(ids.map((id,i)=>raw(id,{constraints:{model_type:"image-to-video",durations:["5s"]},
   capabilities:i===0?{supportsTextToVideo:true}:{}})));
 assert.equal(list.length,ids.length);
 for(const m of list) assert.deepEqual(m.inputs,["Animate"]);
 assert.equal(candidates(list,defaults).length,0);
});
test("Live discovery deduplicates without a model list",()=>{
 assert.equal(models.length,4);assert.equal(models[0].limit,2500);
 assert.deepEqual(models[0].durations,["5s","10s"]);
});
test("Intent extracts speech, vertical and duration",()=>{
 const i=intent({...defaults,prompt:"Talking presenter, vertical for 10 seconds"});
 assert.deepEqual([i.audio,i.shape,i.duration],[true,"9:16","10s"]);
});
test("Explicit silent setting overrides dialogue",()=>assert.equal(intent({...defaults,prompt:"talking",sound:"Silent"}).audio,false));
test("Audio filters and flags are strict",()=>{
 assert.deepEqual(pick({sound:"With Sound"}).map(x=>x.m.id),["new-t2v","new-t2v"]);
 assert.equal("audio" in pick({manual:"cheap-t2v"})[0].body,false);
});
test("Sound Auto never blocks a model, even when the prompt asks for speech",()=>{
 const talk=pick({prompt:"A presenter speaks to camera",sound:"Auto"});
 assert.deepEqual([...new Set(talk.map(x=>x.m.id))].sort(),["cheap-t2v","new-t2v"]);
 assert.equal(talk.find(x=>x.m.id==="new-t2v").quote.audio,true);
 assert.equal("audio" in talk.find(x=>x.m.id==="cheap-t2v").quote,false);
});
test("Silent turns sound off only where the request can",()=>{
 const quiet=pick({sound:"Silent"});
 assert.deepEqual([...new Set(quiet.map(x=>x.m.id))].sort(),["cheap-t2v","new-t2v"]);
 assert.equal(quiet.find(x=>x.m.id==="new-t2v").quote.audio,false);
});
test("Built in sound is handled as native audio",()=>{
 const native=videoModels({data:[raw("native-t2v",{constraints:{audio:true,audio_configurable:false,durations:["5s"],resolutions:["720p"]}}),raw("plain-t2v")]});
 const run=sound=>candidates(native,{...defaults,prompt:"City",sound}).map(x=>x.m.id);
 assert.equal(native[0].fixedAudio,true);assert.equal(native[0].audio,false);
 assert.deepEqual([...new Set(run("With Sound"))],["native-t2v"]);
 assert.deepEqual([...new Set(run("Silent"))],["plain-t2v"]);
 assert.equal(new Set(run("Auto")).size,2);
 assert.equal("audio" in candidates(native,{...defaults,prompt:"City",manual:"native-t2v"})[0].quote,false);
});
test("Durations sort by seconds and resolutions are deduplicated and ordered",()=>{
 const mixed=videoModels({data:[
  raw("a",{constraints:{durations:["10s","4s","5s"],resolutions:["1080P","720p","4k"]}}),
  raw("b",{constraints:{durations:["8s","5s"],resolutions:["1080p","2160p","480p"]}})]});
 assert.deepEqual(durationOptions(mixed),["4s","5s","8s","10s"]);
 assert.deepEqual(resolutionOptions(mixed),["480p","720p","1080p","2160p"]);
 assert.deepEqual(mixed[0].durations,["4s","5s","10s"]);
 assert.deepEqual(resolutionOptions(mixed).map(resolutionLabel),["480p","720p","1080p","4K"]);
});
test("Scale factors are not shown as resolutions",()=>{
 const tools=videoModels({data:[raw("scale",{constraints:{durations:["5s"],resolutions:["1x","2x"]}}),raw("real")]});
 assert.deepEqual(visibleResolutions(tools),["720p","1080p"]);
});
for(const [input,id] of [["Animate","slow-i2v"],["Reference","r2v"]]) test(input+" cannot fall back to text",()=>{
 const image="data:image/png;base64,AAAA";
 const [item]=pick({input,image,negative:"blur"});
 assert.equal(item.m.id,id);assert.equal(item.body.image_url,image);
 for(const key of ["image_url","negative_prompt","prompt"]) assert.equal(key in item.quote,false);
 assert.equal("hdr" in item.body,false);assert.equal(pick({input,image,manual:"cheap-t2v"}).length,0);
});
for(const change of [{duration:"30s"},{shape:"1:1"},{resolution:"4k"},{prompt:"q".repeat(2501)}])
 test("Unsupported "+Object.keys(change)[0]+" blocked",()=>assert.equal(pick(change).length,0));
const offers=pick({}).map(x=>({...x,price:x.quote.resolution==="1080p"?2:1}));
test("Advice checks one matching 5s quote or searches shorter-only models when nothing fits",()=>{
 const settings={...defaults,prompt:"City",duration:"10s",shape:"9:16"};
 const best={...candidates(models,settings)[0],price:2};
 const pool=[...models,...videoModels([raw("short-t2v",{constraints:{durations:["4s"]}})])];
 const [only,...extra]=shorterQuotes(pool,settings,best,true);
 assert.deepEqual(only.quote,{...best.quote,duration:"5s"});
 assert.equal(extra.length,0);
 const options=[...shorterQuotes(pool,settings,best,false)];
 assert.equal(options[0].quote.model,"short-t2v");
 assert.ok(options.every(item=>parseInt(item.quote.duration)<10 && !("prompt" in item.quote)));
});
test("Quality and price preferences",()=>{
 const cap={enabled:false,maxUsd:0};
 assert.equal(rank(offers,"Best Quality",cap)[0].price,2);
 assert.equal(rank(offers,"Fast & Cheap",cap)[0].price,1);
 assert.equal(rank(offers,"Best Quality",{enabled:true,maxUsd:1})[0].price,1);
});
test("Unknown USD fails even with no ceiling",()=>{
 for(const p of [null,undefined,"1",NaN,Infinity,-1]) assert.equal(allowed(p,{enabled:false}),false);
 assert.equal(allowed(0,{enabled:false}),true);
 assert.equal(allowed(1,{enabled:true,maxUsd:0}),false);
});
