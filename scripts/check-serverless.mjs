import fs from "node:fs";
import assert from "node:assert/strict";

const config = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const worker = fs.readFileSync("src/worker.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const workflows = fs.readFileSync(".github/workflows/setup-cloudflare.yml", "utf8");

assert.equal(config.name, "munyar-voice");
assert.equal(config.main, "src/worker.js");
assert.equal(config.assets?.binding, "ASSETS");
assert.equal(config.assets?.directory, "./public");
assert.deepEqual(
  new Set(config.durable_objects?.bindings?.map(binding => binding.class_name)),
  new Set(["RoomDirectory", "VoiceRoom"])
);
assert(config.migrations?.some(migration =>
  migration.new_sqlite_classes?.includes("RoomDirectory") &&
  migration.new_sqlite_classes?.includes("VoiceRoom")
), "SQLite Durable Object migration is required");

for (const route of ["snapshot", "join", "heartbeat", "leave", "chat", "moderate",
  "hand", "publish", "unpublish", "subscribe", "renegotiate", "report", "turn",
  "ws-ticket", "ws"]) {
  assert(worker.includes(route), "Worker route missing: " + route);
}
for (const capability of ["REALTIME_SFU_APP_ID", "REALTIME_SFU_BEARER_TOKEN",
  "TURN_KEY_ID", "TURN_KEY_API_TOKEN"]) {
  assert(worker.includes(capability), "Server-side capability missing: " + capability);
}
assert(worker.includes("export class RoomDirectory"));
assert(worker.includes("export class VoiceRoom"));
assert(app.includes("getUserMedia") && app.includes("RTCPeerConnection"),
  "Browser microphone/WebRTC flow is missing");
assert(app.includes("connectRoomSocket"), "Realtime room event transport is missing");
assert(workflows.includes("/realtime/sfu_apps") &&
  workflows.includes("/realtime/turn_keys") &&
  workflows.includes("wrangler secret put"),
  "One-time Cloudflare bootstrap must provision SFU, TURN and Worker secrets");

const publicFiles = fs.readdirSync("public", { recursive: true })
  .filter(path => typeof path === "string" && !path.endsWith("/"))
  .map(path => "public/" + path)
  .filter(path => fs.statSync(path).isFile());
for (const path of publicFiles) {
  const content = fs.readFileSync(path, "utf8");
  assert(!content.includes("REALTIME_SFU_BEARER_TOKEN"),
    "Private SFU secret name leaked into public asset: " + path);
  assert(!content.includes("TURN_KEY_API_TOKEN"),
    "Private TURN secret name leaked into public asset: " + path);
}

console.log("Serverless architecture checks passed: Worker, SQLite Durable Objects, SFU/TURN secrets and browser WebRTC wiring.");
