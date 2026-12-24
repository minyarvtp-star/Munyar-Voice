# Munyar Voice — Java self-hosted migration

This branch begins the migration away from Cloudflare Workers, Durable Objects and Cloudflare Realtime SFU.

## Target topology
- Java 21 + Spring Boot: REST API, room lifecycle, validation and signed Jitsi access tokens.
- Jitsi Meet / Jitsi Videobridge (JVB): self-hosted WebRTC SFU/media plane. JVB is Java-based.
- Linux VPS: your own public server and network boundary.
- Caddy or Nginx: HTTPS reverse proxy for the web client and Java API.
- PostgreSQL/Redis: planned durable metadata and ephemeral presence when scaling beyond a single node.

The browser still needs JavaScript for microphone permissions and the Jitsi web SDK. Java cannot run as the browser's native UI language. The backend and a future Android native client can be Java.

## Current limitations — do not treat this as production-ready
- The Java room registry is in-memory and is lost on restart.
- PIN hashing in this initial scaffold is a placeholder; replace it with Argon2id or BCrypt plus per-room salt before public launch.
- The existing browser UI still calls Cloudflare-specific endpoints and must be migrated to the Jitsi IFrame API.
- The compose file builds the Java API only. Install and configure the official Jitsi multi-container stack separately from the jitsi/docker-jitsi-meet project.
- A tunnel is optional for private administration/testing; production audio requires public UDP reachability to JVB (normally UDP 10000) and adequate VPS bandwidth.
- No VPS, DNS, TLS certificate or firewall changes can be provisioned from the repository connection.

## First server setup
1. Provision an Ubuntu 24.04 VPS with public IPv4. Initial test target: at least 2 vCPU / 4 GB RAM.
2. Point voice.example.com and meet.example.com DNS A records to the VPS IP.
3. Allow TCP 80/443 and UDP 10000 in the provider firewall and UFW. Restrict SSH.
4. Install Docker Engine and Compose plugin.
5. Copy .env.selfhosted.example to .env, generate a long random Jitsi app secret, and never commit the real .env.
6. Deploy the official Jitsi stack with JWT authentication enabled; use the same app ID/secret and domain as this API.
7. Put the web app and /api behind HTTPS using Caddy or Nginx.
8. Migrate public/app.js from Cloudflare-specific WebRTC signalling to the Jitsi IFrame API. Test two devices on different networks before launch.

## What no cloud dependency means
You can own and operate the software stack, but a public real-time voice service still needs a physical or virtual machine, public IP, DNS and bandwidth. A reverse tunnel does not replace the media server and generally cannot carry JVB UDP media reliably for public voice rooms.
