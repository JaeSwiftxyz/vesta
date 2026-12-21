import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const bytes=readFileSync("tests/sample-video.mp4");
const link="https://api.venice.ai/signed-test";
const catalog=[{id:"studio-t2v",model_spec:{name:"Studio",capabilities:{supportsAudioConfig:true},constraints:{durations:["5s","10s"],resolutions:["1080p"],aspect_ratios:["9:16","16:9"]}}},
 {id:"animate-i2v",model_spec:{name:"Animate",constraints:{durations:["5s"],resolutions:["720p"]}}}];
const images=[
 {id:"unknown",model_spec:{name:"Unknown"}},
 {id:"z-image-turbo",model_spec:{name:"Turbo",pricing:{generation:{usd:0.01}}}},
 {id:"detail",model_spec:{name:"Detail",constraints:{defaultResolution:"1K"},pricing:{resolutions:{"1K":{usd:0.025}}}}}
];
const frame="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const text={id:"writer",model_spec:{privacy:"private",traits:["fastest"],pricing:{input:1,output:2}}};
const button=(page:Page,name:string)=>page.getByRole("button",{name,exact:true});
const setup=async(page:Page,mode="browser",scenario="")=>{
 const calls:any[]=[];
 let totalUsd=0;
 const writers=[text,{id:"venice-uncensored-1-2",model_spec:{name:"Polisher",privacy:"private",pricing:{input:1,output:2}}}];
 const videos=scenario==="ceiling" ? [...catalog,{id:"premium-t2v",model_spec:{...catalog[0].model_spec,name:"Premium",traits:["highest_quality"]}}] : catalog;
 const response={choices:[{finish_reason:scenario==="length"?"length":"stop",message:{content:'Enhanced prompt: "A slow pan across a city"'}}]};
 await page.addInitScript(({catalog,bytes,writers,response,images,frame})=>{
   sessionStorage.setItem("venice-chat-credential","offline");
   Object.assign(window,{calls:[],__TAURI_INTERNALS__:{invoke:async(name:string,args:any)=>{
     if(name==="status")return [true,false];
     if(name==="models")return {data:writers};
     if(name==="video_read")return Uint8Array.from(bytes).buffer;
     if(name==="video_save")return "result.mp4";
     if(name==="video_save_history" && args instanceof ArrayBuffer && args.byteLength === bytes.length){
       (window as any).calls.push("save-history");
       return "recent.mp4";
     }
     if(name!=="video_request")return {};
     if(args.action==="image_models")return {data:images};
     if(args.action==="queue")(window as any).queued=args.payload;
     (window as any).calls.push(args.action);
     if(args.action==="image")return {images:[frame]};
     switch(args.action){
       case "models":return {data:catalog};
       case "enhance":(window as any).enhanceBody=args.payload;return response;
       case "quote":return {quote:0.45};
       case "queue":return {model:args.payload.model,queue_id:"desk"};
       case "retrieve":return {file:args.id,size:bytes.length};
       case "complete":return {success:true};
     }
   }}});
 },{catalog:videos,bytes:Array.from(bytes),writers,response,images,frame});
 await page.route("**/api/**",async route=>{
   const req=route.request(),u=new URL(req.url()),action=u.pathname.split("/").pop()!;
   if(action==="spend"){
     totalUsd+=req.postDataJSON()?.addUsd ?? 0;
     return route.fulfill({json:{totalUsd}});
   }
   if(action==="image_models" || u.search==="?type=image")return route.fulfill({json:{data:images}});
   if(action==="generate" && u.pathname.endsWith("/image/generate") || action==="image"){
     calls.push({action:"image",body:req.postDataJSON()});
     return route.fulfill({json:{images:[frame]}});
   }
   if(action==="models" && !u.search && !u.pathname.includes("/video/"))return route.fulfill({json:mode==="local"
     ? {models:writers.map(({id,model_spec})=>({id,name:id==="writer"?"Writer":"Polisher",privacy:"private",traits:model_spec.traits,pricing:{inputPerMillionUsd:1,outputPerMillionUsd:2}}))}
     : {data:writers}});
   if(!u.pathname.includes("/video/") && !u.search && action!=="completions")return route.fulfill({json:{hasKey:true,ok:true,balances:{USD:7}}});
   const body=req.postDataJSON();
   calls.push({action,body});
   const count=calls.filter(c=>c.action===action).length;
   const ok=(json:any)=>route.fulfill({json});
   switch(action){
     case "models":return ok({data:videos});
     case "enhance":case "completions":return ok(response);
     case "quote":
       if(scenario==="ceiling" && body.model==="premium-t2v")return ok({quote:body.duration==="5s"?0.35:1.2});
       return ok({quote:scenario==="changed" && count>1?2:0.45});
     case "queue":
       if(scenario==="rejected")return route.fulfill({status:422,json:{error:{message:"aspect_ratio is not accepted here\u2014use image_url only"}}});
       return ok({queue_id:"q",model:body.model,...(scenario==="link" && {download_url:link})});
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
 await page.getByLabel("Video prompt").fill("City at sunset");
 await expect(button(page,"Prepare video")).toBeEnabled();
 await page.getByLabel("Enhance prompt",{exact:true}).uncheck();
 return calls;
};
for(const mode of ["browser","local","desktop"])test(mode+" confirms each frame before buying and quotes the full clip",async({page})=>{
 const calls=await setup(page,mode);
 const actions=async()=>mode==="desktop" ? page.evaluate(()=>(window as any).calls) : calls.map(c=>c.action);
 const still='  Vertical city\nA sign says "OPEN"  ';
 const prompt="Slow push in toward the sign";
 await page.getByLabel("Video prompt").fill(prompt);
 await page.getByLabel("Create a starting frame image first").check();
 await page.getByLabel("Starting frame prompt").fill(still);
 await expect(page.getByText("One starting frame with Turbo at 9:16 costs $0.01 USD.")).toBeVisible();
 const buy=button(page,"Generate starting frame for $0.01");
 await expect(buy).toBeEnabled();
 expect(await actions()).toEqual(["models"]);
 await buy.click();
 await expect(page.getByAltText("Starting frame preview")).toBeVisible();
 const retry=button(page,"Retry frame ($0.01)");
 await expect(retry).toBeEnabled();
 expect(await actions()).toEqual(["models","image"]);
 await retry.click();
 await expect(page.getByText("Spent on frames so far: $0.02")).toBeVisible();
 await expect(line(page,"All time")).toHaveText("$0.0200");
 await button(page,"Use as starting frame").click();
 await expect(button(page,"Animate")).toHaveAttribute("aria-pressed","true");
 await expect(page.getByAltText("Video input")).toHaveAttribute("src","data:image/png;base64,"+frame);
 await expect(page.getByLabel("Video prompt")).toHaveValue(prompt);
 await expect(page.getByLabel("Starting frame prompt")).toHaveValue(still);
 expect(await actions()).toEqual(["models","image","image"]);
 await button(page,"Prepare video").click();
 await expect(page.getByText("Starting frame(s) already spent: $0.02")).toBeVisible();
 await expect(page.getByText("Combined total for this clip: $0.47")).toBeVisible();
 expect(await actions()).toEqual(["models","image","image","quote"]);
 await button(page,"Generate video for $0.45").click();
 await expect(page.locator("video")).toBeVisible();
 const queued=mode==="desktop" ? await page.evaluate(()=>(window as any).queued) : calls.find(c=>c.action==="queue").body;
 expect(queued).toMatchObject({model:"animate-i2v",prompt,image_url:"data:image/png;base64,"+frame});
 expect(queued).not.toHaveProperty("aspect_ratio");
 if(mode!=="desktop"){
   expect(calls[1].body).toMatchObject({model:"z-image-turbo",prompt:still,aspect_ratio:"9:16",return_binary:false});
   for(const c of calls.filter(c=>["quote","queue"].includes(c.action))) expect(c.body).not.toHaveProperty("aspect_ratio");
 }
 await expect(line(page,"All time")).toHaveText("$0.4700");
});
test("Manual frame prices, missing prices, discard and remaining ceiling",async({page})=>{
 const calls=await setup(page);
 await button(page,"Manual").click();
 await page.locator(".video-work").getByLabel("Price ceiling",{exact:true}).check();
 await page.getByLabel("Maximum USD",{exact:true}).fill("0.03");
 await page.getByLabel("Create a starting frame image first").check();
 await page.getByLabel("Starting frame prompt").fill("A quiet city street");
 const model=page.getByLabel("Image model",{exact:true});
 await model.selectOption({label:"Unknown (Estimated price unavailable)"});
 await expect(page.getByText(/Choose a model with a verified price/)).toBeVisible();
 await expect(page.getByRole("button",{name:/Generate starting frame/})).toBeDisabled();
 await model.selectOption({label:"Detail ($0.025)"});
 await button(page,"Generate starting frame for $0.025").click();
 await expect(button(page,"Retry frame ($0.025)")).toBeDisabled();
 await expect(page.getByText(/exceeds your remaining price ceiling/)).toBeVisible();
 await button(page,"Discard frame").click();
 await expect(page.getByLabel("Video prompt")).toHaveValue("City at sunset");
 await expect(page.getByAltText("Video input")).toHaveCount(0);
 expect(calls.map(c=>c.action)).toEqual(["models","image"]);
});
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
for(const mode of ["browser","local","desktop"])test(mode+" enhances once and preserves the checkbox and original",async({page})=>{
 const calls=await setup(page,mode);
 const enhance=page.getByLabel("Enhance prompt",{exact:true});
 await enhance.check();
 await expect(page.getByLabel(/Look up how named people/)).not.toBeChecked();
 await button(page,"Prepare video").click();
 await expect(page.getByLabel("Enhanced prompt (24 characters; original was 14 characters)")).toHaveValue("A slow pan across a city");
 await expect(page.getByText("Enhanced with Polisher. Original kept.")).toBeVisible();
 await expect(enhance).toBeChecked();
 await button(page,"Prepare video").click();
 await expect(button(page,"Generate video for $0.45")).toBeEnabled();
 const bodies=mode==="desktop"
   ? await page.evaluate(()=>(window as any).calls.filter((a:string)=>a==="enhance").map(()=>(window as any).enhanceBody))
   : calls.filter(c=>["enhance","completions"].includes(c.action)).map(c=>c.body);
 expect(bodies).toHaveLength(1);
 expect(bodies[0]).toMatchObject({model:"venice-uncensored-1-2",max_completion_tokens:2048,
   venice_parameters:{disable_thinking:true,strip_thinking_response:true,enable_web_search:"off"}});
 await button(page,"Use original").click();
 await expect(page.getByLabel("Video prompt")).toHaveValue("City at sunset");
});
for(const [scenario,idea] of [["detailed","A kite drifts across the water. ".repeat(24)],["dialogue",'A sign says "OPEN"'],["length","City"]]){
 test("keeps the original for "+scenario,async({page})=>{
   const calls=await setup(page,"browser",scenario);
   const enhance=page.getByLabel("Enhance prompt",{exact:true});
   await enhance.check();
   const prompt=page.getByLabel("Video prompt");
   await prompt.fill(idea);
   if(scenario==="detailed"){
     await expect(enhance).not.toBeChecked();
     await expect(page.getByText(/Detailed prompts work best/)).toBeVisible();
     await enhance.check();
   }
   await button(page,"Prepare video").click();
   await expect(page.getByText("Enhancement shortened or changed your prompt, so your original was kept.")).toBeVisible();
   await expect(prompt).toHaveValue(idea);
   await expect(enhance).toBeChecked();
   expect(calls.filter(c=>c.action==="completions")).toHaveLength(1);
 });
}
test("web lookup requires opting in",async({page})=>{
 const calls=await setup(page);
 await page.getByLabel("Enhance prompt",{exact:true}).check();
 await page.getByLabel(/Look up how named people/).check();
 await button(page,"Prepare video").click();
 await expect(button(page,"Use original")).toBeVisible();
 const body=calls.find(c=>c.action==="completions").body;
 expect(body.venice_parameters.enable_web_search).toBe("on");
 expect(body.messages[0].content).toContain("Keep the person's name.");
});
for(const limit of ["0.50","0.40"])test("shorter quote advice at "+limit+" never buys a clip",async({page})=>{
 const calls=await setup(page,"browser","ceiling");
 const studio=page.locator(".video-work");
 await studio.getByLabel("Price ceiling",{exact:true}).check();
 const ceiling=studio.getByLabel("Maximum USD",{exact:true});
 await ceiling.fill(limit);
 const duration=studio.getByLabel("Duration",{exact:true});
 await duration.selectOption("10s");
 await button(page,"Prepare video").click();
 if(limit==="0.50"){
   await expect(page.getByText("Your $0.50 ceiling left out Premium (10s, 1080p) at $1.20. Vesta picked Studio at $0.45 instead.")).toBeVisible();
   await expect(button(page,"Generate video for $0.45")).toBeEnabled();
 }else{
   await expect(studio.getByRole("alert")).toHaveText("The lowest verified price is $0.45. This exceeds your price ceiling.");
   await expect(page.getByText(/Generate video for/)).toHaveCount(0);
 }
 await expect(page.getByText("Or make a 5s clip with Premium for $0.35.")).toBeVisible();
 if(limit==="0.50") expect(calls.filter(c=>c.action==="quote")).toHaveLength(3);
 await button(page,"Prepare 5s clip").click();
 await expect(duration).toHaveValue("5s");
 await expect(button(page,"Generate video for $0.35")).toBeEnabled();
 expect(Number(await ceiling.inputValue())).toBe(Number(limit));
 expect(calls.some(c=>c.action==="queue")).toBe(false);
});
test("editable enhanced prompt never auto submits",async({page})=>{
 const calls=await setup(page);await page.getByLabel("Enhance prompt",{exact:true}).check();
 await button(page,"Prepare video").click();
 await expect(button(page,"Generate video for $0.45")).toBeVisible();
 await page.getByLabel("Enhanced prompt").fill("Edited");
 await expect(button(page,"Generate video for $0.45")).toHaveCount(0);
 await button(page,"Use original").click();
 await expect(page.getByLabel("Video prompt")).toHaveValue("City at sunset");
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
  await page.getByLabel("Video prompt").fill("Mountain");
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

const noDashes=/^[^\u2013\u2014\p{Extended_Pictographic}]*$/u;
test("Starting frame option is off by default and explains itself in a popup",async({page})=>{
 await setup(page);
 const option=page.getByLabel("Create a starting frame image first");
 await expect(option).not.toBeChecked();
 await expect(page.getByLabel("Starting frame prompt")).toHaveCount(0);
 await expect(page.getByRole("button",{name:/Generate starting frame/})).toHaveCount(0);
 const info=page.getByRole("button",{name:"About starting frames",exact:true});
 await info.click();
 const popup=page.getByRole("dialog",{name:"About starting frames"});
 await expect(popup).toBeVisible();
 const text=await popup.innerText();
 for(const part of ["What it is for","Why it helps","How to use it","preview the exact characters, lighting and framing before you pay for video generation",
   "lock onto the look, lighting and subjects","Starting frame prompt box","Click Generate starting frame","camera movement and action in the Video prompt box"])
   expect(text).toContain(part);
 expect(text).toMatch(noDashes);
 await page.keyboard.press("Escape");
 await expect(popup).toBeHidden();
 await expect(info).toBeFocused();
 await option.check();
 await expect(page.getByLabel("Starting frame prompt")).toBeVisible();
 await expect(page.getByRole("button",{name:/^Generate starting frame/})).toBeDisabled();
 for(const copy of await page.locator(".frame-option").allInnerTexts()) expect(copy).toMatch(noDashes);
});
test("Starting frame prompt is separate from the video prompt",async({page})=>{
 const calls=await setup(page);
 const video=page.getByLabel("Video prompt");
 await page.getByLabel("Create a starting frame image first").check();
 const still=page.getByLabel("Starting frame prompt");
 await expect(still).toHaveValue("");
 await still.fill("A red kite on a beach");
 await expect(video).toHaveValue("City at sunset");
 await video.fill("Camera glides upward");
 await expect(still).toHaveValue("A red kite on a beach");
 await page.getByLabel("Create a starting frame image first").uncheck();
 await expect(still).toHaveCount(0);
 await page.getByLabel("Create a starting frame image first").check();
 await expect(still).toHaveValue("A red kite on a beach");
 await page.getByRole("button",{name:/^Generate starting frame/}).click();
 await expect(page.getByAltText("Starting frame preview")).toBeVisible();
 expect(calls.find(c=>c.action==="image").body.prompt).toBe("A red kite on a beach");
 await expect(video).toHaveValue("Camera glides upward");
 await expect(button(page,"Prepare video")).toBeDisabled();
 await button(page,"Use as starting frame").click();
 await expect(button(page,"Prepare video")).toBeEnabled();
 await expect(video).toHaveValue("Camera glides upward");
 await expect(page.getByLabel("Create a starting frame image first")).toBeChecked();
});
test("Prepare waits until a checked starting frame is chosen",async({page})=>{
 await setup(page);
 await page.getByLabel("Create a starting frame image first").check();
 await expect(button(page,"Prepare video")).toBeDisabled();
 await page.getByLabel("Create a starting frame image first").uncheck();
 await expect(button(page,"Prepare video")).toBeEnabled();
});
test("An uploaded image turns the frame option off and keeps working",async({page})=>{
 const calls=await setup(page);
 await page.getByLabel("Create a starting frame image first").check();
 await page.locator(".video-drop input").setInputFiles({name:"frame.png",mimeType:"image/png",buffer:Buffer.from("a")});
 await button(page,"Remove image").waitFor();
 const option=page.getByLabel("Create a starting frame image first");
 await expect(option).not.toBeChecked();
 await expect(option).toBeDisabled();
 await expect(page.getByLabel("Starting frame prompt")).toHaveCount(0);
 await button(page,"Remove image").click();
 await expect(option).toBeEnabled();
 expect(calls.some(c=>c.action==="image")).toBe(false);
});
test("16:9 with a starting image never sends aspect_ratio to the video",async({page})=>{
 const calls=await setup(page);
 await page.locator(".video-work").getByLabel("Shape",{exact:true}).selectOption("16:9");
 await page.getByLabel("Create a starting frame image first").check();
 await page.getByLabel("Starting frame prompt").fill("A harbor at dawn");
 await page.getByRole("button",{name:/^Generate starting frame/}).click();
 await button(page,"Use as starting frame").click();
 await generate(page);
 await expect(page.locator("video")).toBeVisible();
 expect(calls.find(c=>c.action==="image").body).toMatchObject({prompt:"A harbor at dawn",aspect_ratio:"16:9"});
 for(const c of calls.filter(c=>["quote","queue"].includes(c.action))) expect(c.body).not.toHaveProperty("aspect_ratio");
 expect(calls.find(c=>c.action==="queue").body).toMatchObject({model:"animate-i2v",prompt:"City at sunset"});
});
test("16:9 with an uploaded image is accepted and keeps Shape out of the request",async({page})=>{
 const calls=await setup(page);
 await page.locator(".video-work").getByLabel("Shape",{exact:true}).selectOption("16:9");
 await page.locator(".video-drop input").setInputFiles({name:"frame.png",mimeType:"image/png",buffer:Buffer.from("a")});
 await button(page,"Remove image").waitFor();
 await generate(page);
 await expect(page.locator("video")).toBeVisible();
 for(const c of calls.filter(c=>["quote","queue"].includes(c.action))) expect(c.body).not.toHaveProperty("aspect_ratio");
});
test("A rejected video request shows a short sanitized reason from Venice",async({page})=>{
 await setup(page,"browser","rejected");
 await page.locator(".video-drop input").setInputFiles({name:"frame.png",mimeType:"image/png",buffer:Buffer.from("a")});
 await button(page,"Remove image").waitFor();
 await generate(page);
 await expect(page.getByRole("alert").filter({hasText:"Venice could not use these settings."})).toHaveText(
   "Venice could not use these settings. Venice said: aspect_ratio is not accepted here-use image_url only.");
});
