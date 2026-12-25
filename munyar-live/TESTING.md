# Munyar Live — Release checklist

- [ ] Verify layout at 320px, 360px, 390px, 430px and tablet widths.
- [ ] Verify keyboard focus, dialog close, labels and accessible names.
- [ ] Verify filters and create-room form without Firebase.
- [ ] Verify Firebase Anonymous Auth with a dedicated test project.
- [ ] Verify database rules deny unauthenticated reads/writes and enforce room membership.
- [ ] Test two or more physical devices on different networks.
- [ ] Validate WebRTC signaling, ICE negotiation, TURN fallback, mute/unmute and disconnect cleanup.
- [ ] Confirm no audio recording and publish an accurate privacy policy/data-safety declaration.
- [ ] Run abuse-report, block, mute and moderator workflows.
- [ ] Test install/update/offline PWA behavior.
- [ ] Complete Android packaging, signing, store assets and Google Play policy review.
