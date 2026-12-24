# Munyar Voice — Java self-hosted deployment

The application branch is being migrated away from Cloudflare Workers, Durable Objects and Cloudflare Realtime.

## Architecture
- **Java 21 + Spring Boot** — room API, validation, temporary memberships and signed Jitsi JWTs.
- **Jitsi Meet + Jitsi Videobridge** — self-hosted WebRTC SFU/media service. JVB is Java-based.
- **Nginx** — serves the static Arabic web client and reverse-proxies /api to Spring Boot.
- **Caddy** — optional host-level TLS reverse proxy for the web application.
- **Linux VPS** — your own machine, public address, network and bandwidth.

The browser must still use JavaScript for microphone permissions and the Jitsi IFrame API. Java cannot replace browser JavaScript. The backend is Java and a future native Android client can also be Java.

## What is implemented in this branch
- Java REST endpoints for health, listing public rooms, creating rooms, joining and leaving.
- Jitsi JWT generation with an application secret.
- `POST /api/rooms/{id}/resume` renews the member token for an existing temporary membership.
- `POST /api/rooms/{id}/heartbeat` validates membership and refreshes room activity.
- BCrypt hashing for private room PINs.
- Per-member IDs, synchronized membership lifecycle and a server-enforced 30-participant room cap.
- Session resume endpoint for reloading an active room, plus a membership-checked heartbeat that prevents active rooms expiring while participants remain connected.
- Scheduled cleanup of inactive rooms and conflict responses when a room is full.
- A responsive browser UI that loads the Jitsi IFrame API from the configured self-hosted Jitsi domain.
- Mobile layout refinements, accessible status announcements, automatic lobby refresh, invite-link priority and browser-session recovery.
- Nginx static hosting and API proxy configuration.
- Docker build for the Java API, including an Actuator-backed container healthcheck.
- Compose waits for the API healthcheck before starting the Nginx web edge.
- Java unit tests for room creation, private PIN validation, last-member cleanup, participant-cap enforcement, session resume and heartbeat membership validation.
- Latest recorded GitHub Actions run #46 passed both Java and web validation.

## Known limitations — not production-ready yet
- Room state is in-memory and is lost on API restart. PostgreSQL/Redis persistence and multi-instance coordination are not implemented yet.
- The current API has no durable authentication/authorization layer for moderation, room ownership transfer, reporting or abuse controls.
- The Jitsi deployment itself is not included in this Compose file. Deploy the official Jitsi Docker project separately and configure JWT authentication consistently.
- No VPS, DNS, firewall, public IP or TLS certificates are provisioned by repository changes.
- No real two-device audio test has been completed. Do not treat the UI or a successful build as proof of working audio.

## Server requirements
For a first small test, provision an Ubuntu 24.04 VPS with a public IPv4 address, at least 2 vCPU and 4 GB RAM. Capacity must be sized from actual concurrent participants, bitrate and egress; larger rooms need more CPU, memory and bandwidth.

Create DNS A records for voice.example.com and meet.example.com pointing to the VPS public IP.

Allow TCP 80/443 and UDP 10000 in both the VPS provider firewall and UFW. Jitsi may require additional ports depending on the chosen deployment topology. Restrict SSH to trusted source IPs.

## Deploy the application edge
1. Install Docker Engine and the Docker Compose plugin.
2. Copy .env.selfhosted.example to .env.
3. Set JITSI_DOMAIN, JITSI_APP_ID, and a high-entropy JITSI_APP_SECRET (at least 32 random characters). Never commit the real .env.
4. Deploy the official Jitsi stack from jitsi/docker-jitsi-meet with JWT authentication enabled. Configure the same app ID and secret, and the Jitsi domain.
5. Start this repository's app edge with docker compose -f docker-compose.selfhosted.yml up -d --build. Nginx listens only on host loopback port 8081.
6. Configure Caddy using deploy/Caddyfile.example (replace the example hostname) to provide HTTPS and proxy to 127.0.0.1:8081.
7. Open the HTTPS site and test joining from two devices on different networks. Confirm microphone permissions, two-way audio, reconnect, leaving and room cleanup.

## Tunnels
A tunnel can be used for private administration or temporary access to the web/API edge. It is not a replacement for the Jitsi media server. Public WebRTC voice requires reachable media transport; Jitsi Videobridge normally needs UDP 10000 reachable from the internet. A TCP-only reverse tunnel is not sufficient for reliable public audio.

## Privacy
The intended product behavior is temporary rooms and no audio recording. This initial in-memory implementation still needs a privacy/security review, retention tests and explicit cleanup behavior before public launch.
