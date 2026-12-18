export function promptIntent(text?: string, history?: import("../types").ChatMessage[]): {
  quick: boolean; code: boolean; complex: boolean; current: boolean; uncensored: boolean;
};
export function effectiveWeb(mode: import("../types").WebMode, prompt: string): import("../types").WebMode;
