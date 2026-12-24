package com.munyar.voice.config;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.Map;
@Service
public class JitsiTokenService {
 private final String domain, appId;
 private final SecretKey key;
 private final long ttlMinutes;
 public JitsiTokenService(@Value("${app.jitsi.domain}") String domain,
   @Value("${app.jitsi.app-id}") String appId,
   @Value("${app.jitsi.app-secret}") String secret,
   @Value("${app.jitsi.token-ttl-minutes}") long ttlMinutes) {
  this.domain=domain; this.appId=appId; this.ttlMinutes=ttlMinutes;
  if(secret==null || secret.length()<32) throw new IllegalStateException("JITSI_APP_SECRET must contain at least 32 characters");
  this.key=Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
 }
 public String issue(String room,String memberId,String displayName,boolean moderator) {
  Instant now=Instant.now();
  return Jwts.builder().header().keyId(appId).and()
   .issuer(appId).audience().add("jitsi").and().subject(domain).claim("room",room)
   .claim("context",Map.of("user",Map.of("id",memberId,"name",displayName,"moderator",moderator)))
   .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(ttlMinutes*60))).signWith(key).compact();
 }
}