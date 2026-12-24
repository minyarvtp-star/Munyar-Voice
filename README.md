# MUNYAR VOICE

تطبيق ويب عربي للغرف الصوتية المباشرة. الواجهة والخادم مبنيان للعمل على Cloudflare Workers وDurable Objects مع Cloudflare Realtime SFU لنقل الصوت عبر WebRTC.

## الحالة الحالية

المسار المعتمد لهذا الإصدار هو Cloudflare Serverless؛ لا يتطلب VPS أو خادماً Linux تديره بنفسك. Cloudflare Workers يشغّل الـAPI والواجهة، وSQLite Durable Objects تحفظ حالة الغرف، وCloudflare Realtime SFU/TURN يتولى نقل الصوت.

هذا مستودع تطوير فعلي، وليس مجرد صفحة ثابتة. يحتوي على:
- واجهة عربية RTL متجاوبة وقابلة للتثبيت كتطبيق ويب.
- دليل غرف عامة وغرف خاصة برمز دخول، مع بحث وتصنيفات.
- أدوار مالك ومشرف ومتحدث ومستمع، ورفع يد ومنح/سحب المايك حتى 8 متحدثين متزامنين.
- دردشة مؤقتة، كتم وإخراج وحظر وترقية/إلغاء إشراف، وبلاغات داخل الغرفة تظهر للمشرفين.
- إنشاء الغرف والانضمام إليها وإدارة عضوية مؤقتة برمز عشوائي قوي بدلاً من حسابات وأرقام هواتف.
- خادم Worker وDurable Objects لإدارة الغرف والحضور والرسائل المؤقتة، مع WebSocket للأحداث الحية واحتياط polling عند تعذر الاتصال.
- مسار WebRTC للنشر والاستقبال عبر Cloudflare Realtime SFU.
- انتهاء الغرفة عند مغادرة المالك أو مغادرة آخر مشارك، مع تنظيف تلقائي للأعضاء غير النشطين.
- لا يوجد تسجيل أو تخزين لملفات الصوت.

**تنبيه صريح:** الصوت الحقيقي لن يعمل قبل إنشاء تطبيق Realtime SFU وإضافة بياناته السرية إلى إعدادات Cloudflare/GitHub. ولا نعتبر المشروع جاهزاً للإطلاق العام قبل اختبار اتصال هاتفين فعليين، وإكمال سياسات مكافحة الإساءة ومراجعة حدود الاستخدام.

## المتطلبات
- حساب Cloudflare.
- حساب GitHub مع صلاحية Actions.
- Node.js 22.12 أو أحدث للتطوير المحلي.
- تطبيق Cloudflare Realtime SFU.

## إعداد Cloudflare الآلي (مرة واحدة)

1. أنشئ Cloudflare API Token بصلاحيتين على الحساب:
   - **Workers Admin** لإنشاء Worker ونشره وإدارة إعداداته.
   - **Realtime Admin** لإنشاء تطبيق SFU ومفتاح TURN.
2. في GitHub افتح المستودع ثم **Settings → Secrets and variables → Actions**، وأضف Repository secrets:
   - `CLOUDFLARE_API_TOKEN`: رمز Cloudflare API الذي أنشأته.
   - `CLOUDFLARE_ACCOUNT_ID`: معرّف حساب Cloudflare.
3. افتح تبويب **Actions** في GitHub، اختر workflow **One-time Cloudflare setup** ثم **Run workflow**.
4. سينشئ الإعداد تلقائياً تطبيق Realtime SFU ومفتاح TURN، وينشر Worker، ويضع مفاتيح SFU/TURN كـ Worker secrets. لا يطبع المفاتيح في سجل التنفيذ.
5. بعد نجاح الإعداد، يصبح `REALTIME_SFU_APP_ID` و`TURN_KEY_ID` محفوظين كمتغيرات GitHub، وتُحفظ معرّفات SFU وTURN غير السرية تُحفظ كمتغيرات GitHub وتُمرر عند النشر، بينما تُحفظ مفاتيح SFU وTURN السرية داخل Worker فقط.\n6. بعد دمج التحديث إلى `main`، يشغّل GitHub Actions الفحوصات ثم ينشر Worker والملفات الثابتة تلقائياً عبر workflow `Deploy MUNYAR VOICE to Cloudflare`. لا يحتاج كل تحديث إلى إنشاء SFU/TURN جديدين.

**شغّل الإعداد الآلي مرة واحدة فقط.** إذا كان متغير `REALTIME_SFU_APP_ID` موجوداً مسبقاً، سيرفض الإعداد إنشاء موارد مكررة. لا ترسل Cloudflare API Token أو App Secret أو TURN secret داخل المحادثة أو في ملفات المستودع.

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
النشر المستهدف هو Cloudflare Workers مع Static Assets وDurable Objects. GitHub Pages ليس خادم التطبيق ولا يشغّل Durable Objects أو إشارات WebRTC. رابط Worker النهائي يظهر في سجل GitHub Actions بعد أول نشر ناجح. النشر التلقائي اللاحق يستخدم متغيري SFU/TURN المحفوظين حتى لا يفقد إعداد الصوت أو TURN عند تحديث الكود.

## حدود الخطة المجانية والتكلفة
خطة Workers المجانية تتضمن 100,000 طلب Worker يومياً، كما أن Durable Objects لها حصة مجانية مستقلة تشمل 100,000 طلب يومياً و13,000 GB-s يومياً. لدى Realtime SFU وTURN حصة مشتركة قدرها 1,000 GB من البيانات الصادرة شهرياً، ثم 0.05 دولار لكل GB. رسائل WebSocket إلى Durable Objects تُحتسب ضمن طلبات Durable Objects؛ لذلك المجانية مناسبة لبدء صغير وليست ضماناً لتشغيل جمهور كبير بلا تكلفة. راجع الأسعار الحالية واضبط Spending Limits والتنبيهات قبل الإطلاق العام.

## الأمان والخصوصية
- رمز العضوية العشوائي يُخزن على الخادم كـ SHA-256 hash فقط.
- لا توجد كلمات مرور حسابات أو أرقام هواتف.
- الغرف والرسائل والحضور بيانات مؤقتة وليست أرشيفاً دائماً.
- الصوت لا يُسجّل ولا يُرفع كملف.
- App Secret يبقى في Worker secret.
- راجع `public/PRIVACY.md` و`public/TERMS.md` قبل الإتاحة العامة.

## ما يلزم قبل إطلاق عام
اختبار الصوت على شبكات مختلفة وأجهزة Android/iOS، اختبار reconnect والخروج والتنظيف، اختبار TURN على شبكات الهاتف المقيدة، إضافة حماية أوسع لمعدل الطلبات ومكافحة السبام، بناء أدوات بلاغات وإشراف موثوقة، مراجعة حدود SFU، واختبار سيناريوهات الحظر والإساءة. هذه النسخة تمثل أساس MVP حقيقياً؛ لا ينبغي وصفها بأنها خالية من كل الأخطاء قبل إتمام اختبارات تشغيلية حقيقية.
