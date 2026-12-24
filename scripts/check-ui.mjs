import fs from "node:fs";
import assert from "node:assert/strict";

const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const css = fs.readFileSync("public/style.css", "utf8");

const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
const references = [...app.matchAll(/\$\(["']([^"']+)["']\)/g)].map(match => match[1]);
const missing = [...new Set(references.filter(id => !ids.has(id)))];

assert.deepEqual(missing, [], "App references missing HTML elements: " + missing.join(", "));
assert(ids.has("joinDialog") && ids.has("joinForm") && ids.has("joinPin"), "Room join dialog is incomplete");
assert(ids.has("createDialog") && ids.has("createForm"), "Room creation dialog is incomplete");
assert(css.includes("@media(max-width:600px)") && css.includes("env(safe-area-inset-bottom"), "Mobile and safe-area styles are missing");
assert(html.indexOf("lucide.min.js") < html.indexOf("app.js"), "Icon library must load before app.js");

console.log("UI integrity passed: " + ids.size + " HTML IDs, " + new Set(references).size + " app references, responsive styles present.");

assert(app.includes("roomRef.onDisconnect().remove()"), "Owner disconnect must remove the room session");
assert(app.includes("leave(true)"), "Other participants must exit when the room is deleted or ended");
assert(app.includes("غرفة نشطة"), "Public room cards must not show a fabricated zero participant count");
