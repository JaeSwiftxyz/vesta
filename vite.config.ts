import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function envPort(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

export default defineConfig(({ mode }) => {
  const browser = mode === "browser";
  const standalone = browser || mode === "desktop";
  const csp = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "script-src 'self'",
    "script-src-attr 'none'", "style-src 'self'", "style-src-attr 'none'", "font-src 'self'",
    "img-src 'self' data: blob:", "connect-src https://api.venice.ai", "media-src 'none'",
    "frame-src 'none'", "worker-src 'none'", "manifest-src 'self'", "form-action 'none'"
  ].join("; ");
  let revision = "";
  if (standalone && process.env.GITHUB_ACTIONS === "true") {
    revision = process.env.GITHUB_SHA ?? "";
    if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Missing build revision");
  }
  const env = standalone ? {} : loadEnv(mode, process.cwd(), "");
  const webPort = envPort(env.VENICE_CHAT_WEB_PORT, 5173);
  const apiPort = envPort(env.VENICE_CHAT_PORT, 8787);

  return {
    base: "/",
    define: { __REVISION__: JSON.stringify(revision) },
    ...(standalone && {
      envDir: "pages",
      build: { outDir: browser ? "dist-browser" : "dist-desktop", assetsInlineLimit: 0 },
    }),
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
          const stripped = html.replace(/<link\s+[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g, "");
          const policy = browser ? `<meta http-equiv="Content-Security-Policy" content="${csp}" />` : "";
          return stripped.replace("<head>", `<head>\n    ${policy}<meta name="referrer" content="no-referrer" />`)
            .replace("</head>", '<script type="module" src="/src/bundledFonts.ts"></script></head>');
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
