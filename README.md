# MUNYAR VOICE
غرف صوتية عربية على GitHub Pages باستخدام Firebase Anonymous Authentication وRealtime Database وWebRTC mesh.

## إعداد Firebase
1. Firebase Console للمشروع `munyar-voice-b16e1` → Authentication → Sign-in method → فعّل Anonymous.
2. Realtime Database → Rules: انشر محتوى `database.rules.json` بعد مراجعته.
3. Project settings → Your apps → انسخ apiKey وmessagingSenderId وappId إلى `public/firebase-config.js`.
4. Authentication → Settings → Authorized domains: أضف `minyarvtp-star.github.io`.
5. فعّل GitHub Pages من Actions/Pages بعد دمج الترحيل.

## الصوت
الصوت اتصال WebRTC مباشر mesh عبر STUN عام؛ بعض الشبكات تحتاج TURN مستقل ولا يوجد SFU. الأداء يتراجع مع زيادة المشاركين. اختبر على جهازين وشبكتين مختلفتين قبل الإطلاق العام. لا يتم تسجيل الصوت.

لا تضع Admin SDK أو service-account credentials في المستودع. رابط الموقع المتوقع: https://minyarvtp-star.github.io/Munyar-Voice/
