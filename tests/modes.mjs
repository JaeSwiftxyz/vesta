import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const html = readFileSync("dist-browser/index.html", "utf8");
assert.match(html, /content="default-src 'self';/);
assert.match(html, /connect-src https:\/\/api\.venice\.ai;/);
assert.match(html, /manifest-src 'self';/);
assert.match(html, /<title>Vesta<\/title>/);
assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
assert.doesNotMatch(html, /unsafe-inline|unsafe-eval|fonts\.google|<script(?![^>]*src="\/assets\/)/);
assert.equal(readFileSync("dist-browser/CNAME","utf8").trim(), "vesta.theblockchaingods.com");
const manifest = JSON.parse(readFileSync("dist-browser/manifest.webmanifest", "utf8"));
assert.equal(manifest.name, "Vesta");
assert.equal(manifest.short_name, "Vesta");
assert.equal(manifest.description, "A private, open source app for Venice AI");
assert.equal(manifest.icons[0].src, "/vesta.png");
assert.deepEqual(readFileSync("dist-browser/vesta.png"), readFileSync("src-tauri/icons/icon.png"));
if (process.env.GITHUB_ACTIONS === "true") {
  const files = readdirSync("dist-browser/assets").filter(name => name.endsWith(".js"));
  assert(files.some(name => readFileSync("dist-browser/assets/" + name, "utf8").includes(process.env.GITHUB_SHA)));
}
