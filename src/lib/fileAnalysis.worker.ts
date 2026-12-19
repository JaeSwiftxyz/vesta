import { analyzeFile } from "./fileAnalysis.js";

self.onmessage = ({ data }: MessageEvent<{ id: string; name: string; text: string }>) => {
  const { id, name, text } = data;
  try {
    const analysis = analyzeFile(name, text);
    self.postMessage({ id, analysis }, { transfer: [analysis.index.buffer] });
  } catch {
    self.postMessage({ id });
  }
};
