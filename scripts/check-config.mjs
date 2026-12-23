import fs from "node:fs";
const config=JSON.parse(fs.readFileSync("wrangler.jsonc","utf8"));
if(config.main!=="src/worker.js")throw new Error("Unexpected Worker entrypoint");
if(!config.durable_objects?.bindings?.some(x=>x.class_name==="VoiceRoom"))throw new Error("VoiceRoom binding missing");
if(!config.durable_objects?.bindings?.some(x=>x.class_name==="RoomDirectory"))throw new Error("RoomDirectory binding missing");
console.log("Configuration checks passed.");
