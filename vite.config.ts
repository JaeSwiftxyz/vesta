import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const site = "https://vesta.theblockchaingods.com/";
const repo = "https://github.com/TheBlockchainGods/vesta";
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

function readFaq() {
  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  const section = readme.split(/^## FAQ\s*$/m)[1]?.split(/^## /m)[0];
  if (!section) throw new Error("Missing the README FAQ");
  return Array.from(section.matchAll(/^### ([^\r\n]+)\r?\n([\s\S]*?)(?=^### |(?![\s\S]))/gm),
    ([, question, answer]) => ({ question, answer: answer.trim().replace(/\s+/g, " ") }));
}

function envPort(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

export default defineConfig(({ mode, command }) => {
  const browser = mode === "browser";
  const standalone = browser || mode === "desktop";
  const faq = browser ? readFaq() : [];
  const socials = ["https://x.com/TBG_JUST_G", "https://linkedin.com/in/joshua-walker-2166103bb"];
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Vesta",
        alternateName: ["Venice Chat"],
        description: "Free, private, open source chat app for Venice AI. Use your API credits, uncensored models and see each reply's cost. Browser, Windows or Mac.",
        softwareVersion: "1.4.0",
        url: site,
        downloadUrl: repo + "/releases/latest",
        screenshot: "https://raw.githubusercontent.com/TheBlockchainGods/vesta/main/docs/screenshots/chat.png",
        applicationCategory: "UtilitiesApplication",
        operatingSystem: ["Windows", "macOS", "Web"],
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
        featureList: [
          "Video generation with live USD quotes",
          "Estimated cost of every reply",
          "USD and DIEM balance display",
          "Uncensored models listed first",
          "Ask another model to compare replies",
          "Up to 4 images with vision models",
          "Chats saved on your device",
          "Windows, Mac and browser versions",
        ],
        license: repo + "/blob/main/LICENSE",
        author: { "@type": "Person", name: "Josh Walker AKA JUST G", sameAs: socials },
        sameAs: [...socials, repo],
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  };
  const csp = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'",
    browser ? "script-src 'self' https://static.cloudflareinsights.com" : "script-src 'self'",
    "script-src-attr 'none'", "style-src 'self'", "style-src-attr 'none'", "font-src 'self'",
    "img-src 'self' data: blob:",
    browser ? "connect-src 'self' https://api.venice.ai https://cloudflareinsights.com" : "connect-src https://api.venice.ai",
    "media-src blob:",
    "frame-src 'none'", "worker-src 'self'", "manifest-src 'self'", "form-action 'none'"
  ].join("; ");
  let revision = "";
  if (standalone && process.env.GITHUB_ACTIONS === "true") {
    revision = process.env.GITHUB_SHA ?? "";
    if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Missing build revision");
  }
  const env = standalone || command === "build" ? {} : loadEnv(mode, process.cwd(), "");
  const webPort = envPort(env.VENICE_CHAT_WEB_PORT, 5173);
  const apiPort = envPort(env.VENICE_CHAT_PORT, 8787);

  return {
    base: "/",
    envDir: standalone || command === "build" ? false : process.cwd(),
    define: { __REVISION__: JSON.stringify(revision), __APP_VERSION__: JSON.stringify(version), __VESTA_FAQ__: JSON.stringify(faq) },
    build: {
      ...(standalone && { outDir: browser ? "dist-browser" : "dist-desktop", assetsInlineLimit: 0 }),
      rollupOptions: {
        output: {
          // Keeps the first page load split into steady chunks that cache well.
          manualChunks(id: string) {
            if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "react";
            if (/node_modules[\\/](react-markdown|remark-[^\\/]+|rehype-[^\\/]+|micromark[^\\/]*|mdast-[^\\/]+|hast-[^\\/]+|unified|unist-[^\\/]+|vfile[^\\/]*|decode-named-character-reference|character-entities[^\\/]*|property-information|space-separated-tokens|comma-separated-tokens|trim-lines|trough|bail|devlop|is-plain-obj|ccount|markdown-table|zwitch|html-url-attributes|estree-util-is-identifier-name|longest-streak|parse-entities|stringify-entities)[\\/]/.test(id)) return "markdown";
          },
        },
      },
    },
    plugins: [react(), browser && {
      name: "pages-cname",
      apply: "build",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "CNAME", source: readFileSync(new URL("./pages/CNAME", import.meta.url)) });
      },
    }, standalone && {
      name: "standalone-html",
      transformIndexHtml: {
        order: "pre",
        handler(html: string) {
          const policy = browser ? `<meta http-equiv="Content-Security-Policy" content="${csp}" />` : "";
          const json = browser ? `<script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, "\\u003c")}</script>` : "";
          return html.replace("<head>", `<head>\n    ${policy}<meta name="referrer" content="no-referrer" />`)
            .replace("</head>", `${json}</head>`);
        },
      },
    }],
    server: {
      host: "127.0.0.1",
      port: webPort,
      strictPort: true,
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${apiPort}`,
          changeOrigin: false,
        },
      },
    },
  };
});
