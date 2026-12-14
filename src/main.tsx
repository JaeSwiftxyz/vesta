import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { browser, desktop, site } from "./config/mode";
import { handleDesktopLinks } from "./components/OutsideLink";
import "./index.css";

if (desktop) {
  document.addEventListener("click", handleDesktopLinks);
  document.addEventListener("auxclick", handleDesktopLinks);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {browser && window.top !== window.self
      ? <main className="connect"><p>For your safety, open Venice Chat in its own tab to enter your key. <a href={site} target="_blank" rel="noopener noreferrer">Open Venice Chat directly</a></p></main>
      : <App />}
  </StrictMode>
);
