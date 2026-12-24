# MUNYAR VOICE

تطبيق غرف صوتية عربي. يجري نقل المشروع من Cloudflare إلى **GitHub Pages + Firebase Realtime Database + WebRTC peer-to-peer**.

## البنية المستهدفة
- GitHub Pages لاستضافة ملفات الواجهة الثابتة.
- Firebase Authentication (Anonymous) لهوية مؤقتة لكل زائر.
- Firebase Realtime Database للغرف والعضوية والدردشة وإشارات WebRTC.
- WebRTC mesh للصوت مباشرة بين الأجهزة، دون SFU أو خادم صوت مركزي.
- لا يتطلب Cloudflare أو VPS.

## مشروع Firebase المرتبط
- Project ID: `munyar-voice-b16e1`
- Realtime Database: `https://munyar-voice-b16e1-default-rtdb.firebaseio.com`

## إعداد Firebase المطلوب
1. في Firebase Console > Authentication > Sign-in method فعّل **Anonymous**.
2. في Project settings > General > Your apps انسخ Web API Key وApp ID وMessaging Sender ID إلى `public/firebase-config.js` (لا تضع أي Service Account أو Admin SDK key في الموقع).
3. افتح Realtime Database > Rules وانشر محتوى `database.rules.json`.
4. فعّل GitHub Pages من Settings > Pages واختر GitHub Actions كمصدر.

## قيود WebRTC
هذا الإصدار يستهدف اتصالاً مباشراً بين الأقران (mesh)، وليس SFU. يستهلك اتصال mesh موارد أكثر مع كل متحدث؛ لذلك يجب وضع حد عملي للمتحدثين النشطين (يوصى بحد أقصى 4–6) واختبار الاتصال عبر شبكات مختلفة. قد تفشل بعض الشبكات دون TURN؛ لا يمكن ضمان الاتصال العالمي باستخدام STUN وحده.

## الخصوصية
لا تُسجّل المحادثات الصوتية. تُستخدم قاعدة البيانات لحالة الغرف والرسائل المؤقتة وإشارات الاتصال. يجب تنظيف الغرف والأعضاء والرسائل عند انتهاء الجلسة، مع قواعد صلاحيات صارمة.

## حالة النقل
هذه التهيئة هي أساس نقل الاستضافة والبيانات. لا تعتبر التطبيق جاهزاً للتشغيل حتى يكتمل محوّل Firebase في الواجهة واختبار إنشاء الغرف والانضمام والصوت بين جهازين.
