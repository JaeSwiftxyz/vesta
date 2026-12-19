import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const bytes=readFileSync("tests/sample-video.mp4");
const link="https://api.venice.ai/signed-test";
const catalog=[{id:"studio-t2v",model_spec:{name:"Studio",capabilities:{supportsAudioConfig:true},constraints:{durations:["5s","10s"],resolutions:["1080p"],aspect_ratios:["9:16","16:9"]}}},
 {id:"animate-i2v",model_spec:{name:"Animate",constraints:{durations:["5s"],resolutions:["720p"]}}}];
const text={id:"writer",model_spec:{privacy:"private",traits:["fastest"],pricing:{input:1,output:2}}};
const button=(page:Page,name:string)=>page.getByRole("button",{name,exact:true});
const setup=async(page:Page,mode="browser",scenario="")=>{
 const calls:any[]=[];
 await page.addInitScript(({catalog,bytes,text})=>{
   sessionStorage.setItem("venice-chat-credential","offline");
   Object.assign(window,{calls:[],__TAURI_INTERNALS__:{invoke:async(name:string,args:any)=>{
     if(name==="status")return [true,false];
     if(name==="models")return {data:[text]};
     if(name==="video_read")return Uint8Array.from(bytes).buffer;
     if(name==="video_save")return "result.mp4";
     if(name==="video_save_history" && args instanceof ArrayBuffer && args.byteLength === bytes.length){
       (window as any).calls.push("save-history");
       return "recent.mp4";
     }
     if(name!=="video_request")return {};
     (window as any).calls.push(args.action);
     switch(args.action){
       case "models":return {data:catalog};
       case "quote":return {quote:0.45};
       case "queue":return {model:args.payload.model,queue_id:"desk"};
       case "retrieve":return {file:args.id,size:bytes.length};
       case "complete":return {success:true};
     }
   }}});
 },{catalog,bytes:Array.from(bytes),text});
 await page.route("**/api/**",async route=>{
   const req=route.request(),u=new URL(req.url()),action=u.pathname.split("/").pop()!;
   if(action==="models" && !u.search && !u.pathname.includes("/video/"))return route.fulfill({json:mode==="local"?{models:[{id:"writer",name:"Writer",privacy:"private",pricing:{inputPerMillionUsd:1,outputPerMillionUsd:2}}]}:{data:[text]}});
   if(!u.pathname.includes("/video/") && !u.search && action!=="completions")return route.fulfill({json:{hasKey:true,ok:true,balances:{USD:7}}});
   const body=req.postDataJSON();
   calls.push({action,body});
   const count=calls.filter(c=>c.action===action).length;
   const ok=(json:any)=>route.fulfill({json});
   switch(action){
     case "models":return ok({data:catalog});
     case "enhance":case "completions":return ok({choices:[{message:{content:"A slow pan across a city"}}]});
     case "quote":return ok({quote:scenario==="changed" && count>1?2:0.45});
     case "queue":return ok({queue_id:"q",model:body.model,...(scenario==="link" && {download_url:link})});
     case "retrieve":
       if(scenario==="refunded")return route.fulfill({status:503,json:{retryable:false,credits_refunded:true}});
       if(scenario==="progress" && count===1)return ok({status:"PROCESSING",average_execution_time:5000,execution_duration:2000});
       if(scenario==="link")return ok({status:"COMPLETED"});
       return route.fulfill({contentType:"video/mp4",body:scenario==="broken" ? bytes.subarray(0,60):bytes});
     case "complete":return ok({success:scenario!=="cleanup"});
     default:return route.abort();
   }
 });
 await page.route(link,route=>{
   const req=route.request();
   calls.push({action:req.method(),auth:req.headers()["authorization"]});
   return req.method()==="GET"?route.fulfill({body:bytes,contentType:"video/mp4"}):route.fulfill({status:204});
 });
 await page.goto(mode==="browser"?"/":"/"+mode+"/");
 await expect(button(page,"Video")).toBeVisible();
 expect(calls).toHaveLength(0);
 await button(page,"Video").click();
 await page.getByLabel("Describe your video").fill("City at sunset");
 await expect(button(page,"Prepare video")).toBeEnabled();
 await page.getByLabel("Enhance prompt",{exact:true}).uncheck();
 return calls;
};
async function generate(page:Page){
 await button(page,"Prepare video").click();
 await button(page,"Generate video for $0.45").click();
}
for(const mode of ["browser","local","desktop"])test(mode+" generates, decodes and saves MP4",async({page})=>{
 const calls=await setup(page,mode);
 await generate(page);
 await expect(page.locator("video")).toBeVisible();
 await expect.poll(()=>page.locator("video").evaluate(v=>(v as HTMLVideoElement).videoWidth)).toBe(64);
 if(mode==="desktop"){
   await button(page,"Download MP4").click();
   await expect(page.getByText(/Saved result.mp4/)).toBeVisible();
   expect(await page.evaluate(()=>(window as any).calls)).toEqual(["models","quote","quote","queue","retrieve","complete"]);
 }else{
   const download=page.waitForEvent("download");
   await page.getByText("Download MP4").click();
   expect(readFileSync(await (await download).path())).toEqual(bytes);
   expect(calls.map(c=>c.action)).toEqual(["models","quote","quote","queue","retrieve","complete"]);
   expect(calls[1].body.prompt).toBeUndefined();
   expect(calls[3].body.prompt).toBe("City at sunset");
   expect(calls[4].body.delete_media_on_completion).toBe(false);
 }
});
test("signed link never receives a bearer token",async({page})=>{
 const calls=await setup(page,"browser","link");await generate(page);
 await expect(page.locator("video")).toBeVisible();
 await expect.poll(()=>calls.filter(c=>["GET","DELETE"].includes(c.action))).toEqual([{action:"GET",auth:undefined},{action:"DELETE",auth:undefined}]);
});
test("refund ends polling immediately",async({page})=>{
 const calls=await setup(page,"browser","refunded");await generate(page);
 await expect(page.getByText(/Credits were refunded/)).toBeVisible();
 expect(calls.filter(c=>c.action==="retrieve")).toHaveLength(1);
 await expect(button(page,"Resume checking")).toHaveCount(0);
});
test("invalid video is retained upstream",async({page})=>{
 const calls=await setup(page,"browser","broken");await generate(page);
 await expect(button(page,"Resume checking")).toBeVisible();
 expect(calls.some(c=>c.action==="complete")).toBe(false);
});
test("cleanup failure retains local preview",async({page})=>{
 await setup(page,"browser","cleanup");await generate(page);
 await expect(button(page,"Retry cleanup")).toBeVisible();
 await expect(page.getByText("Download MP4")).toBeVisible();
});
test("price changes require new approval",async({page})=>{
 const calls=await setup(page,"browser","changed");await generate(page);
 await expect(page.getByText(/price or limit changed/)).toBeVisible();
 expect(calls.some(c=>c.action==="queue")).toBe(false);
});
test("shared ceiling blocks even initial approval",async({page})=>{
 await setup(page);
 await page.locator(".video-work").getByLabel("Price ceiling",{exact:true}).check();
 await button(page,"Prepare video").click();
 await expect(page.getByRole("alert").filter({hasText:/lowest verified price/})).toBeVisible();
 await expect(page.getByText(/Generate video for/)).toHaveCount(0);
});
test("stop and resume reuse one job across workspaces",async({page})=>{
 const calls=await setup(page,"browser","progress");await generate(page);
 await expect(page.getByText(/estimated 40%/)).toBeVisible();
 await button(page,"Stop checking").click();await button(page,"Chat").click();await button(page,"Video").click();
 await button(page,"Resume checking").click();
 await expect(page.locator("video")).toBeVisible();
 expect(calls.filter(c=>c.action==="queue")).toHaveLength(1);
});
test("editable enhanced prompt never auto submits",async({page})=>{
 const calls=await setup(page);await page.getByLabel("Enhance prompt",{exact:true}).check();
 await button(page,"Prepare video").click();
 await expect(button(page,"Generate video for $0.45")).toBeVisible();
 await page.getByLabel("Enhanced prompt").fill("Edited");
 await expect(button(page,"Generate video for $0.45")).toHaveCount(0);
 expect(calls.filter(c=>c.action==="queue")).toHaveLength(0);
 expect(calls.find(c=>c.action==="completions").body.venice_parameters.enable_web_search).toBe("off");
});
test("Manual sends image only at queue and omits unsupported audio",async({page})=>{
 const calls=await setup(page);
 await button(page,"Manual").click();
 await page.locator(".video-drop input").setInputFiles({name:"frame.png",mimeType:"image/png",buffer:Buffer.from("a")});
 await button(page,"Remove image").waitFor();
 await page.locator(".video-work").getByLabel("Video model").selectOption("animate-i2v");
 await generate(page);await expect(page.locator("video")).toBeVisible();
 expect(calls[1].body.image_url).toBeUndefined();
 expect(calls[3].body.image_url).toBe("data:image/png;base64,YQ==");
 expect(calls[3].body.audio).toBeUndefined();
});
for(const width of [360,390,768,1440])test("Video layout at "+width,async({page})=>{
 await page.setViewportSize({width,height:740});await setup(page);
 await button(page,"Prepare video").click();
 await expect(button(page,"Generate video for $0.45")).toBeVisible();
 expect(await page.locator(".video-work").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});
const line=(page:Page,label:string)=>page.locator(".cost-badge:visible",{hasText:"Estimated cost"}).locator(".cost-line",{hasText:label}).locator(".cost-value");
for(const mode of ["browser","local"])test(mode+": a finished video adds to Estimated cost and persists",async({page})=>{
 await setup(page,mode);
 await expect(line(page,"All time")).toHaveText("$0.0000");
 await expect(line(page,"Last video")).toHaveText("None yet");
 await generate(page);
 await expect(page.locator("video")).toBeVisible();
 await expect(line(page,"Last video")).toHaveText("$0.4500");
 await expect(line(page,"Videos")).toHaveText("$0.4500");
 await expect(line(page,"All time")).toHaveText("$0.4500");
 await expect(page.getByText("Download MP4")).toBeVisible();
 // Resuming or retrying cleanup never counts the same video twice.
 await button(page,"Chat").click();
 await expect(line(page,"Last video")).toHaveText("$0.4500");
 await expect(line(page,"All time")).toHaveText("$0.4500");
 if(mode==="browser"){
   await page.reload();
   await expect(line(page,"Last video")).toHaveText("$0.4500");
   await expect(line(page,"Videos")).toHaveText("$0.4500");
   await expect(line(page,"All time")).toHaveText("$0.4500");
 }
});
test("Estimated cost tip explains that All time includes video",async({page})=>{
 await setup(page);
 await page.getByRole("button",{name:"About Estimated cost"}).hover();
 await expect(page.getByRole("tooltip")).toContainText("All time includes chat, image and video estimates");
});

for (const mode of ["browser", "local", "desktop"]) {
  test(mode + " keeps finished videos across reload and replays without a new purchase", async ({page}) => {
    const calls = await setup(page, mode);
    await generate(page);
    const strip = page.getByRole("region", {name:"Recent videos"});
    await expect(strip.getByRole("article")).toHaveCount(1);
    await button(page, "Create another").click();
    await expect(strip).toContainText("City at sunset");
    await page.reload();
    await button(page, "Video").click();
    await expect(strip).toContainText("studio-t2v / 5s / 1080p");
    await button(page, "Replay").click();
    await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).videoWidth)).toBe(64);
    if (mode !== "desktop") {
      const saved = page.waitForEvent("download");
      await button(page, "Download").click();
      expect(readFileSync(await (await saved).path())).toEqual(bytes);
      expect(calls.filter(c => c.action === "queue")).toHaveLength(1);
    } else {
      await button(page, "Download").click();
      await expect(page.getByText("Saved recent.mp4 to Downloads.")).toBeVisible();
      expect(await page.evaluate(() => (window as any).calls)).toEqual(["models", "save-history"]);
    }
    await button(page, "Delete").click();
    await expect(strip.getByRole("article")).toHaveCount(0);
    await page.reload();
    await button(page, "Video").click();
    await expect(button(page, "Prepare video")).toBeVisible();
    await expect(strip.getByRole("article")).toHaveCount(0);
  });
}

test("clearing history requires confirmation and replay releases the previous URL", async ({page}) => {
  await setup(page);
  await generate(page);
  await button(page, "Create another").click();
  await page.getByLabel("Describe your video").fill("Mountain");
  await page.getByLabel("Enhance prompt", {exact:true}).uncheck();
  await generate(page);
  await expect(button(page, "Replay")).toHaveCount(2);
  const old = await page.locator("video").getAttribute("src");
  await button(page, "Replay").last().click();
  await expect(page.locator("video")).not.toHaveAttribute("src", old!);
  expect(await page.evaluate(url => new Promise(resolve => {
    const v = document.createElement("video");
    v.onerror = () => resolve("revoked");
    v.onloadedmetadata = () => resolve("live");
    v.src = url!;
  }), old)).toBe("revoked");
  await button(page, "Clear all").click();
  await button(page, "Cancel").click();
  await expect(button(page, "Replay")).toHaveCount(2);
  await button(page, "Clear all").click();
  await button(page, "Confirm clear all").click();
  await expect(button(page, "Replay")).toHaveCount(0);
});

test("blocked video storage leaves the generated MP4 downloadable", async ({page}) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function(name, version) {
      if (name === "vesta-video-history-v1") throw new DOMException("Blocked", "SecurityError");
      return open.call(this, name, version);
    };
  });
  await setup(page);
  await generate(page);
  await expect(page.getByText(/Could not save this video/)).toBeVisible();
  const saved = page.waitForEvent("download");
  await page.getByText("Download MP4").click();
  expect(readFileSync(await (await saved).path())).toEqual(bytes);
});
