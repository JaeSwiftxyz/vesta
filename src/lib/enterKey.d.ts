export const ENTER_SENDS_KEY: string;
export function shouldSend(
  event: { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; isComposing?: boolean; keyCode?: number },
  options?: { enterSends?: boolean; touch?: boolean }
): boolean;
export function sendShortcut(apple?: boolean): string;
