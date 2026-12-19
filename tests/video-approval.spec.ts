import { expect, test } from "@playwright/test";

test.beforeEach(async ({page})=>{
  await page.addInitScript(()=>{
    sessionStorage.setItem("venice-chat-credential","offline-only");
    localStorage.setItem("venice-chat-price-ceiling",JSON.stringify({enabled:true,maxUsd:1}));
  });
  await page.route("https://api.venice.ai/**",route=>{
    const url=new URL(route.request().url());
    if(url.searchParams.get("type")==="video"){
      const models=["Premium","Standard"].map((name,i)=>({
        id:name+"-t2v",model_spec:{name,capabilities:{supportsAudioConfig:true},
          constraints:{durations:["5s"],resolutions:[i?"720p":"1080p"],aspect_ratios:["9:16","16:9"]}}
      }));
      return route.fulfill({json:{data:models}});
    }
    if(url.pathname.endsWith("/quote")){
      const body=route.request().postDataJSON();
      return route.fulfill({json:{quote:body.model==="Premium-t2v"?1.2:0.8}});
    }
    return route.fulfill({json:{data:[]}});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Video",exact:true}).click();
  await page.getByLabel("Describe your video").fill("Talking presenter in a vertical video");
  await page.getByLabel("Enhance prompt",{exact:true}).uncheck();
});

test("Auto stays under the shared ceiling and preserves audio and shape",async ({page})=>{
  const quotes:any[]=[];
  page.on("request",req=>{if(req.url().endsWith("/quote"))quotes.push(req.postDataJSON());});
  await page.getByText("Prepare video",{exact:true}).click();
  await expect(page.locator(".video-card h3")).toHaveText("Standard");
  expect(quotes).toHaveLength(2);
  for(const quote of quotes)expect(quote).toMatchObject({audio:true,aspect_ratio:"9:16"});
  await page.getByLabel("Maximum USD",{exact:true}).fill("0.1");
  await expect(page.getByText(/Generate video for/)).toHaveCount(0);
});

test("Manual comparison filters live prices without choosing for the user",async ({page})=>{
  await page.getByRole("button",{name:"Manual",exact:true}).click();
  await page.getByText("Compare model prices").click();
  const compare=page.locator(".video-work details");
  await expect(compare.locator("button")).toHaveCount(2);
  await compare.getByLabel("Filter by maximum USD").fill("1");
  await expect(compare.locator("button")).toHaveCount(1);
  await compare.locator("button").click();
  await expect(page.getByLabel("Video model",{exact:false})).toHaveValue("Standard-t2v");
  await expect(page.getByText(/Generate video for/)).toHaveCount(0);
});

test("Double click and uncertain submission never resubmit automatically",async ({page})=>{
  let purchases=0;
  await page.route("**/video/queue",route=>{purchases++;return route.abort();});
  await page.getByText("Prepare video",{exact:true}).click();
  await page.getByText("Generate video for $0.80").evaluate(el=>{
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect(page.getByText(/submission may have gone through/)).toBeVisible();
  expect(purchases).toBe(1);
  await expect(page.getByText(/Generate video for/)).toHaveCount(0);
});
