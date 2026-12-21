import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readVideo,validateMp4,VideoError,safeLink,progress} from "../src/lib/videoJob.ts";
const bytes=readFileSync("tests/sample-video.mp4");
const response=(body,more={})=>new Response(body,{headers:{"content-type":"video/mp4",...more}});
test("Chunked MP4 passes validation",async()=>{
 const res=response(new ReadableStream({start(c){c.enqueue(bytes.subarray(0,3));c.enqueue(bytes.subarray(3));c.close();}}));
 assert.ok(await validateMp4(await readVideo(res)));
});
test("Truncated and malformed videos cannot be cleaned up",async()=>{
 for(const b of [bytes.subarray(0,-1),bytes.subarray(0,32),Buffer.from("not a video")]) assert.equal(await validateMp4(new Blob([b])),false);
});
test("Check declared and actual transfer size",async()=>{
 await assert.rejects(readVideo(response(bytes),50));
 await assert.rejects(readVideo(response(bytes,{"content-length":"300"}),200));
 await assert.rejects(readVideo(response(bytes,{"content-length":"12"})));
});
test("Progress is estimated and capped",()=>{
 assert.equal(progress({}),undefined);
 assert.equal(progress({execution_duration:5,average_execution_time:10}),50);
 assert.equal(progress({execution_duration:15,average_execution_time:10}),99);
});
test("Signed media uses only the approved origin",()=>{
 assert.ok(safeLink("https://api.venice.ai/movie"));
 for(const url of ["http://api.venice.ai","https://api.venice.ai.example.org","file:///video","invalid"]) assert.equal(safeLink(url),undefined);
});
test("Refunds and terminal flags end retries",()=>{
 assert.equal(new VideoError(503,{retryable:false}).retry,false);
 assert.equal(new VideoError(503,{credits_refunded:true,retryable:true}).retry,false);
 assert.equal(new VideoError(429,{retryAfter:"3"}).delay,3000);
 assert.match(new VideoError(500,{credits_refunded:false}).message,/not refunded/);
});
test("HTTP 400 and 422 surface a short sanitized Venice message",()=>{
 for(const status of [400,422]){
   const plain=new VideoError(status,{error:"aspect_ratio is not supported for this model"});
   assert.equal(plain.message,"Venice could not use these settings. Venice said: aspect_ratio is not supported for this model.");
   assert.equal(plain.status,status);
   assert.match(new VideoError(status,{error:{message:"Duration must be 5s or 10s."}}).message,/Venice said: Duration must be 5s or 10s\.$/);
   assert.match(new VideoError(status,{message:"Bad input",credits_refunded:true}).message,/Venice said: Bad input\. Credits were refunded\.$/);
 }
 assert.equal(new VideoError(422,{}).message,"Venice could not use these settings.");
 assert.equal(new VideoError(400,{error:{code:"x"}}).message,"Venice could not use these settings.");
});
test("Venice messages are cleaned, shortened and limited to 400 and 422",()=>{
 const dirty=new VideoError(400,{error:"<b>Bad</b>\u2014input\n see https://example.com/x?key=1 Bearer abc123 "+"A".repeat(60)+" data:image/png;base64,AAAA"});
 assert.equal(dirty.message,"Venice could not use these settings. Venice said: Bad-input see.");
 for(const error of ["<scr<script>ipt>alert(1)</script>","<<b>script>x","Bad <img src=x onerror=alert(1)","a > b < c"]){
   assert.doesNotMatch(new VideoError(400,{error}).message,/[<>]/);
 }
 assert.equal(new VideoError(400,{error:"<scr<script>ipt>Bad input"}).message,"Venice could not use these settings. Venice said: Bad input.");
 const long=new VideoError(422,{error:"word ".repeat(80)}).message;
 assert.ok(long.length<220);assert.match(long,/\.\.\.$/);
 for(const status of [401,402,413,429,500,503]) assert.doesNotMatch(new VideoError(status,{error:"secret detail"}).message,/secret detail/);
});
