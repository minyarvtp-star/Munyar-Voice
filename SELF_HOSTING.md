# Munyar Voice — Java self-hosted deployment

## Current branch architecture
- **Java 21 + Spring Boot** — room API, validation, temporary membership capabilities and signed Jitsi JWTs.
- **PostgreSQL** — persistent room and membership state. Flyway applies schema migrations automatically at startup.
- **Jitsi Meet + Jitsi Videobridge** — separately hosted WebRTC SFU/media service.
- **Nginx** — serves the static Arabic web client and reverse-proxies /api to Spring Boot.
- **Caddy** — optional host-level TLS reverse proxy.
- **Linux VPS** — required for public deployment and WebRTC media reachability.

The browser still requires JavaScript for microphone permissions and the Jitsi IFrame API. Java is the backend language; it does not replace browser JavaScript.

## Implemented in this branch
- PostgreSQL-backed rooms and memberships; active memberships survive Java API restarts.
- Flyway migration for room and membership tables, with cascading cleanup.
- Database row locking for join/leave and the 30-participant cap to prevent concurrent overbooking.
- Public/private rooms, BCrypt-hashed numeric PINs, session resume and membership-validated heartbeat.
- Room owner transfer and owner-authorized member removal endpoints.
- Last-member room deletion and scheduled inactive-room TTL cleanup.
- Signed Jitsi JWT generation and server-side role assignment.
- Arabic RTL mobile-first web client and PWA metadata.
- Docker Compose with PostgreSQL persistent volume, Java API and Nginx edge.
- H2 integration-test profile and tests for persistence, private PINs, capacity, ownership, kick and membership validation.

## API additions
- `POST /api/rooms/{id}/ownership` — body: `ownerMemberId`, `newOwnerMemberId`.
- `POST /api/rooms/{id}/members` — body: `memberId`; owner-only member directory.\n- `DELETE /api/rooms/{id}/members/{memberId}` — body: `ownerMemberId`.
- Existing create/join/leave/resume/heartbeat routes remain available.

## Required configuration
1. Copy `.env.selfhosted.example` to `.env`.
2. Set a unique long random `DATABASE_PASSWORD`.
3. Set `JITSI_DOMAIN`, `JITSI_APP_ID` and a high-entropy `JITSI_APP_SECRET` (at least 32 characters).
4. Deploy Jitsi separately using the official `jitsi/docker-jitsi-meet` project with matching JWT settings.
5. Start the application stack with `docker compose -f docker-compose.selfhosted.yml up -d --build`.
6. Configure HTTPS through the supplied Caddy example and point DNS to the VPS.
7. Test microphone permissions, two-way audio, reconnect, owner transfer, kick, leaving and room cleanup from at least two devices on different networks.

Never commit a real `.env`, database password or Jitsi secret. Use local environment variables or repository secrets.

## Important security boundaries
- Member IDs are temporary bearer capabilities, not user accounts or strong identity authentication. Anyone who obtains one may act as that member until the room is deleted/expired.
- Owner-only actions currently authorize using the owner member capability. This is suitable for a controlled prototype, not a substitute for durable user authentication, account recovery or audited admin identity.
- The current rate limiter is in-process and resets on restart; it is not a distributed/global limit across multiple API instances. Use a shared gateway/Redis-backed limiter for multi-instance production.\n- Abuse reporting/review workflows, bans/appeals, audit logs and broader anti-spam controls remain to be completed before an unrestricted public launch.\n- The browser client exposes owner-only member listing, member removal and ownership transfer controls. Ownership transfer refreshes the former owner session to revoke its previous Jitsi moderator token; the new owner must resume/reconnect to receive the moderator token.
- No audio recording is implemented by this application; Jitsi deployment and server logging still require a separate privacy review and retention policy.
- PostgreSQL data is persistent. Room/member rows are deleted when the last member leaves or the inactivity TTL expires; database backups and disk retention must be configured by the operator.

## Network requirements and limits
A public VPS, DNS, HTTPS, TCP 80/443 and reachable Jitsi media transport are required. Jitsi Videobridge normally needs UDP 10000 reachable from the internet, plus any additional ports required by the chosen official Jitsi deployment. A TCP-only tunnel is not a replacement for WebRTC media transport.

GitHub Pages cannot host the Java API, PostgreSQL or Jitsi media service. Repository changes do not provision a VPS, DNS, firewall rules or TLS certificates. No physical-device or cross-network audio test is claimed until actually performed.

## Local checks
- `npm ci && npm run check`
- `mvn -B -f server/pom.xml verify`
- `docker compose --env-file .env -f docker-compose.selfhosted.yml config`
