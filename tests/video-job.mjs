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
