// Decides whether a key press in the message box sends the message.
// Enter adds a new line by default. Ctrl+Enter or Cmd+Enter always sends.
// "Enter sends" is an opt in for desktop keyboards. On touch screens a plain
// Enter always adds a new line.
export const ENTER_SENDS_KEY = "venice-chat-enter-sends";

export function shouldSend(event, { enterSends = false, touch = false } = {}) {
  if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return false;
  if (event.ctrlKey || event.metaKey) return true;
  if (touch || !enterSends) return false;
  return !event.shiftKey && !event.altKey;
}

export const sendShortcut = (apple = false) => (apple ? "Cmd+Enter" : "Ctrl+Enter");
