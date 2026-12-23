# MUNYAR VOICE

تطبيق ويب عربي للغرف الصوتية المباشرة. الواجهة والخادم مبنيان للعمل على Cloudflare Workers وDurable Objects مع Cloudflare Realtime SFU لنقل الصوت عبر WebRTC.

## الحالة الحالية

هذا مستودع تطوير فعلي، وليس مجرد صفحة ثابتة. يحتوي على:
- واجهة عربية RTL متجاوبة وقابلة للتثبيت كتطبيق ويب.
- دليل غرف عامة وغرف خاصة برمز دخول.
- إنشاء الغرف والانضمام إليها وإدارة عضوية مؤقتة برمز عشوائي قوي بدلاً من حسابات وأرقام هواتف.
- خادم Worker وDurable Objects لإدارة الغرف والحضور والرسائل المؤقتة.
- مسار WebRTC للنشر والاستقبال عبر Cloudflare Realtime SFU.
- انتهاء الغرفة عند مغادرة المالك أو مغادرة آخر مشارك، مع تنظيف تلقائي للأعضاء غير النشطين.
- لا يوجد تسجيل أو تخزين لملفات الصوت.

**تنبيه صريح:** الصوت الحقيقي لن يعمل قبل إنشاء تطبيق Realtime SFU وإضافة بياناته السرية إلى إعدادات Cloudflare/GitHub. ولا نعتبر المشروع جاهزاً للإطلاق العام قبل اختبار اتصال هاتفين فعليين، وإكمال سياسات مكافحة الإساءة ومراجعة حدود الاستخدام.

## المتطلبات
- حساب Cloudflare.
- حساب GitHub مع صلاحية Actions.
- Node.js 22.12 أو أحدث للتطوير المحلي.
- تطبيق Cloudflare Realtime SFU.

## إعداد Cloudflare Realtime SFU
1. من لوحة Cloudflare افتح **Realtime → Serverless SFU** وأنشئ تطبيقاً باسم `MUNYAR-VOICE-PRODUCTION`.
2. احتفظ بـ **App ID** و **App Secret**. لا تضع App Secret في أي ملف أو رسالة أو كود متصفح.
3. في GitHub افتح المستودع ثم **Settings → Secrets and variables → Actions**.
4. أضف Repository secrets:
   - `CLOUDFLARE_API_TOKEN`: رمز API بصلاحية نشر Workers.
   - `CLOUDFLARE_ACCOUNT_ID`: معرّف حساب Cloudflare.
   - `REALTIME_SFU_BEARER_TOKEN`: App Secret الخاص بتطبيق Realtime SFU.
5. أنشئ TURN key من Cloudflare Realtime → TURN أو بالأمر `npx cf realtime turn keys create --name munyar-voice-turn`، ثم أضف Repository secrets:
   - `TURN_KEY_ID`: معرّف TURN key.
   - `TURN_KEY_API_TOKEN`: سر TURN key (لا تضعه في الكود).
6. أضف Repository variables:
   - `REALTIME_SFU_APP_ID`: App ID الخاص بتطبيق Realtime SFU.
   - `CLOUDFLARE_DEPLOY_ENABLED`: القيمة `true` بعد التأكد من إضافة الأسرار أعلاه.
7. ادفع أي تحديث إلى فرع `main` أو شغّل workflow **MUNYAR VOICE CI and Deploy** يدوياً. بدون تفعيل متغير النشر سيعمل فحص الكود فقط ولن ينشر التطبيق.

لا تشارك أي secret داخل المحادثة أو في Issues أو ملفات المستودع العامة. إذا سبق أن كُشف مفتاح، ألغِه وأنشئ بديلاً.

## تشغيل محلي
```bash
npm install
```
انسخ `.dev.vars.example` إلى `.dev.vars` محلياً (والملف الحقيقي مستثنى من Git) ثم أضف بيانات SFU وTURN:
```ini
REALTIME_SFU_APP_ID=your-app-id
REALTIME_SFU_BEARER_TOKEN=your-app-secret
TURN_KEY_ID=your-turn-key-id
TURN_KEY_API_TOKEN=your-turn-key-secret
```
ثم:
```bash
npm run check
npm run dev
```
افتح عنوان Wrangler المحلي عبر HTTPS/localhost واسمح باستخدام الميكروفون. لا تستخدم Termux لتشغيل workerd على Android؛ بيئة Android ARM64 غير مدعومة لهذا التشغيل. استخدم GitHub Actions أو جهاز Linux/macOS/Windows مدعوماً.

## النشر
النشر المستهدف هو Cloudflare Workers مع Static Assets وDurable Objects. GitHub Pages ليس خادم التطبيق ولا يشغّل Durable Objects أو إشارات WebRTC. رابط Worker النهائي يظهر في سجل GitHub Actions بعد أول نشر ناجح.

## حدود الخطة المجانية والتكلفة
لدى Cloudflare Realtime SFU حصة نقل بيانات صادرة مجانية شهرية وفق صفحة الأسعار، وبعد تجاوزها توجد تكلفة لكل GB. راجع الأسعار الحالية قبل فتح الخدمة للجمهور، واضبط تنبيهات وحدود الإنفاق في Cloudflare.

## الأمان والخصوصية
- رمز العضوية العشوائي يُخزن على الخادم كـ SHA-256 hash فقط.
- لا توجد كلمات مرور حسابات أو أرقام هواتف.
- الغرف والرسائل والحضور بيانات مؤقتة وليست أرشيفاً دائماً.
- الصوت لا يُسجّل ولا يُرفع كملف.
- App Secret يبقى في Worker secret.
- راجع `public/PRIVACY.md` و`public/TERMS.md` قبل الإتاحة العامة.

## ما يلزم قبل إطلاق عام
اختبار الصوت على شبكات مختلفة وأجهزة Android/iOS، اختبار reconnect والخروج والتنظيف، اختبار TURN على شبكات الهاتف المقيدة، إضافة حماية أوسع لمعدل الطلبات ومكافحة السبام، بناء أدوات بلاغات وإشراف موثوقة، مراجعة حدود SFU، واختبار سيناريوهات الحظر والإساءة. هذه النسخة تمثل أساس MVP حقيقياً؛ لا ينبغي وصفها بأنها خالية من كل الأخطاء قبل إتمام اختبارات تشغيلية حقيقية.
