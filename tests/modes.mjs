import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const html = readFileSync("dist-browser/index.html", "utf8");
assert.match(html, /content="default-src 'self';/);
assert.match(html, /connect-src https:\/\/api\.venice\.ai;/);
assert.doesNotMatch(html, /unsafe-inline|unsafe-eval|fonts\.google|<script(?![^>]*src="\/assets\/)/);
assert.equal(readFileSync("dist-browser/CNAME","utf8").trim(), "venice.theblockchaingods.com");
if (process.env.GITHUB_ACTIONS === "true") {
  const files = readdirSync("dist-browser/assets").filter(name => name.endsWith(".js"));
  assert(files.some(name => readFileSync("dist-browser/assets/" + name, "utf8").includes(process.env.GITHUB_SHA)));
}
