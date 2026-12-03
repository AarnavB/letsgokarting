import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { log } from "node:console";

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(resolve(root, name), "utf8");
const required = [
  "index.html", "tokens.css", "components.css", "screens.css", "prototype.js",
  "assets/kart-rental.svg", "assets/kart-sprint.svg", "assets/kart-shifter.svg",
  "assets/track-club.svg", "assets/track-grand.svg", "assets/track-technical.svg", "assets/track-scene.svg"
];
for (const name of required) {
  assert.ok(existsSync(resolve(root, name)), `Missing required prototype file: ${name}`);
}
const html = read("index.html");
const tokens = read("tokens.css");
const components = read("components.css");
const screens = read("screens.css");
const js = read("prototype.js");

for (const id of ["home","karts","tracks","garage","driving","pause","settings","results","telemetry"]) {
  assert.ok(html.includes(`id="screen-${id}"`), `Missing screen: ${id}`);
}
for (const id of ["screens","components","foundations","responsive"]) {
  assert.ok(html.includes(`id="view-${id}"`), `Missing showcase section: ${id}`);
}
for (const kart of ["Rental 4-stroke","2-stroke sprint kart","125cc shifter kart"]) {
  assert.ok(html.includes(kart), `Missing catalogue kart: ${kart}`);
}
for (const track of ["Club Circuit","Grand Circuit","Technical Circuit"]) {
  assert.ok(html.includes(track), `Missing catalogue track: ${track}`);
}
for (const marker of ["DEMO DATA — NOT LIVE TELEMETRY","temp-fl","temp-fr","temp-rl","temp-rr",'id="gear"']) {
  assert.ok(html.includes(marker), `Missing HUD data disclaimer / wheel / gear marker: ${marker}`);
}
assert.ok(js.includes('document.getElementById("gear").hidden=!seq'), "Single-speed / sequential conditional gear display rule is missing");
assert.ok(js.includes('data-preview') || js.includes('data-size'), "Responsive viewport interactions are missing");
for (const token of ["--bg","--lime","--warning","--critical","--font","--space-4","--r-md","--shadow-panel"]) {
  assert.ok(tokens.includes(token), `Missing design token: ${token}`);
}
for (const selector of [".btn.primary",".btn.secondary",".btn.ghost",".kart-card",".track-card",".segmented",".toggle",".rpm-bar",".gear",".tyres",".modal"]) {
  assert.ok((components + screens).includes(selector), `Missing shared component styles: ${selector}`);
}
for (const responsive of ["data-size=compact","data-size=tablet","data-size=mobile","max-width:650px"]) {
  assert.ok(screens.includes(responsive), `Missing responsive style: ${responsive}`);
}
for (const [, reference] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (/^(?:https?:|#|mailto:|data:)/i.test(reference)) continue;
  const path = reference.split(/[?#]/)[0];
  if (path) assert.ok(existsSync(resolve(root, path)), `Broken local HTML reference: ${reference}`);
}
for (const [, path] of html.matchAll(/src="(assets\/[^"]+\.svg)"/g)) {
  const svg = read(path);
  assert.ok(svg.includes("<svg") && svg.includes("viewBox"), `Invalid local SVG: ${path}`);
}
assert.ok(!/@import\s+url\(["']?https?:/i.test(tokens + components + screens), "Prototype CSS must not import external stylesheets or fonts");
const syntax = spawnSync(process.execPath, ["--check", resolve(root, "prototype.js")], { encoding: "utf8" });
assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout || "prototype.js syntax check failed");
log(`Prototype validation passed: ${required.length} assets, 9 screens, 4 design sections, local references, tokens, components, responsive breakpoints and JavaScript syntax.`);
