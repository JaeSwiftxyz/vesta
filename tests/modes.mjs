import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const html = readFileSync("dist-browser/index.html", "utf8");
assert.match(html, /content="default-src 'self';/);
assert.match(html, /script-src 'self' https:\/\/static\.cloudflareinsights\.com/);
assert.match(html, /connect-src 'self' https:\/\/api\.venice\.ai https:\/\/cloudflareinsights\.com;/);
assert.match(html, /media-src blob:;/);
assert.match(html, /manifest-src 'self';/);
assert.match(html, /<title>Vesta: A Private, Open Source App for Venice AI<\/title>/);
assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
assert.doesNotMatch(html, /unsafe-inline|unsafe-eval|fonts\.google|<script(?![^>]*(?:src="\/assets\/|type="application\/ld\+json"))/);
if (existsSync("dist-desktop/index.html")) assert.doesNotMatch(readFileSync("dist-desktop/index.html", "utf8"), /cloudflareinsights/);
if (existsSync("dist/index.html")) assert.doesNotMatch(readFileSync("dist/index.html", "utf8"), /cloudflareinsights/);
assert.doesNotMatch(readFileSync("src-tauri/tauri.conf.json", "utf8"), /cloudflareinsights/);
const json = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
assert.equal(json["@graph"][0].name, "Vesta");
assert.equal(json["@graph"][1].mainEntity.length, 15);
assert.match(readFileSync("dist-browser/robots.txt", "utf8"), /https:\/\/vesta\.theblockchaingods\.com\/sitemap\.xml/);
assert.match(readFileSync("dist-browser/sitemap.xml", "utf8"), /<loc>https:\/\/vesta\.theblockchaingods\.com\/<\/loc>/);
for (const folder of ["dist-browser", "dist", "dist-desktop"].filter(folder => existsSync(folder + "/index.html"))) {
  assert.doesNotMatch(readFileSync(folder + "/index.html", "utf8"), /fonts\.(googleapis|gstatic)\.com/);
  assert(readdirSync(folder + "/assets").some(name => name.startsWith("outfit-") && name.endsWith(".woff2")));
}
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

const card = readFileSync("dist-browser/og.png");
assert.deepEqual(card, readFileSync("public/og.png"));
assert.equal(card.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
assert.equal(card.readUInt32BE(16), 1200);
assert.equal(card.readUInt32BE(20), 630);
for (const tag of ["og:image", "twitter:image"]) {
  assert(html.includes(tag + '" content="https://vesta.theblockchaingods.com/og.png"'));
}
