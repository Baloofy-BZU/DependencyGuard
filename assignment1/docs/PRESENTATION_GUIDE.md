# DependencyGuard — دليل عرض جامعي لمدة 10 دقائق

**Birzeit University · Web Services Technologies · Project 1 — Consuming RESTful Web Service APIs**  
**First Semester 2026/2027**

أسماء وأرقام الفريق: **[أدخل الأسماء وStudent IDs الحقيقية قبل العرض]**.

## تجهيز العرض مسبقاً

- من `assignment1`: شغّل `npm ci` عند الحاجة، ثم `npm test` و`npm run build` و`npm run dev`.
- افتح URL الذي يطبعه Vite، وPostman، وBrowser DevTools على Network.
- جهز POST `/query`، GET `/vulns/{id}`، POST `/querybatch` كما في [README](../README.md).
- استخدم lodash / npm / 4.17.15 وjinja2 / PyPI / 2.4.1. لا تثبت هذه packages.
- اختبر الاتصال قبل العرض. لا تحفظ count متوقعاً في الشريحة وكأنه ثابت؛ بيانات OSV تتغير.
- حضر ملفاً صغيراً باسم `package.json` بالمحتوى التالي، بوصفه **demo input** وليس ملف dependencies للمشروع:

```json
{
  "dependencies": {
    "lodash": "4.17.15",
    "express": "^4.18.0"
  }
}
```

الهدف أن تظهر lodash كـ exact declaration وأن يظهر express كـ skipped range. لا تعدّل `assignment1/package.json` لهذا العرض؛ احفظ demo input في directory مؤقت منفصل.

## الخطة الزمنية — مجموعها 10:00 دقائق

| الوقت | الموضوع | ما تعرضه | Suggested speaking notes |
| --- | --- | --- | --- |
| 0:00–0:45 | المشكلة والهدف | عنوان المشروع | «نستخدم open source dependencies بكثرة، لكن بعض versions لها vulnerabilities معروفة. هدفنا استهلاك REST API لفحص metadata وفهم الأدلة، وليس تنفيذ packages أو إثبات أنها آمنة.» |
| 0:45–1:30 | OSV وREST resources | About: architecture/endpoints | «OSV هو service provider. Browser هو client والـ OSV API هو server. Base URL هو `https://api.osv.dev/v1`. vulnerability record هو resource يمكن تحديده بـ ID.» |
| 1:30–2:30 | HTTP وJSON | endpoint table وrequest body | «GET `/vulns/{id}` يسترجع record محددة. POST `/query` و`/querybatch` يرسلان query data؛ استخدام POST هنا لا يعني إنشاء vulnerability. نستخدم `Content-Type: application/json` و`JSON.stringify` للـ serialization.» |
| 2:30–3:45 | Postman demonstration | POST query ثم GET للتفاصيل | «أرسل package object وversion. أقرأ actual status وbody وContent-Type. أنسخ ID من الرد وأضعه مكان `{id}` في GET. لا أخمن ID ولا أخفي error response.» |
| 3:45–4:30 | دخول التطبيق وOverview | welcome وGuest/اسم | «هذا local demo session فقط. الاسم في sessionStorage وليس حساباً حقيقياً. البطاقات فارغة قبل scan، فلا توجد demo statistics مصطنعة.» |
| 4:30–5:30 | Single scan والتفاصيل | lodash scan وDetails | «ندخل الاسم وecosystem وexact version. نعرض vulnerability records، لا unique issues بالضرورة. Unknown تعني أن severity غير متاحة. نفتح Details لشرح aliases وaffected ranges وfixes الخاصة بالpackage نفسها.» |
| 5:30–6:30 | Batch وfile parsing | manual queue أوdemo file ثم batch | «نضيف jinja2 وlodash ونستخدم queryBatch. نحافظ على association لكل package. الملف يُقرأ محلياً؛ range مثل `^4.18.0` لا تحدد installed version، لذلك نتجاوزها مع توضيح السبب.» |
| 6:30–8:00 | API Inspector وCORS | actual exchanges وJSON disclosure | «هذه metadata من الطلبات الفعلية. أشاهد method وURL وheaders وbody وstatus وduration. Copy ينسخ JSON. Browser قد يرسل OPTIONS preflight، لكن Inspector لا يدّعي أنه شاهده؛ نفتح DevTools لذلك.» |
| 8:00–9:15 | Architecture وerror handling | module diagram ومقطع `request()` | «الفصل بين HTTP وparsing وrendering يبقي الكود قابلاً للفهم والاختبار. async/await لا يجمد الصفحة. response.ok يفحص HTTP success. timeout يوقف الطلب بعد 30 ثانية، وpagination لا تُعلن كاملة إذا فشلت صفحة.» |
| 9:15–10:00 | الاختبارات والحدود والخلاصة | نتائج تشغيلك الفعلية + limitations | «نستخدم native Node tests وsynthetic fixtures معلّمة. Live tests تثبت الاتصال في لحظة الاختبار. zero records ليست guarantee of security. الإنجاز هو client واضح يستهلك ثلاث REST endpoints ويعرض الأدلة بأمان.» |

## خطوات Postman الدقيقة

1. Method: POST. URL: `https://api.osv.dev/v1/query`.
2. Body → raw → JSON:

```json
{"package":{"name":"lodash","ecosystem":"npm"},"version":"4.17.15"}
```

3. تأكد أن header الفعلي هو `Content-Type: application/json`.
4. Send ثم ناقش actual status والـ `vulns` إن وجدت. غياب `vulns` لا يعني malformed response بالضرورة.
5. انسخ أحد `id` values إلى GET `https://api.osv.dev/v1/vulns/ACTUAL_ID`.
6. اعرض batch request مجهزاً مسبقاً؛ يمكن تنفيذه سريعاً إذا بقي وقت:

```json
{"queries":[{"package":{"name":"lodash","ecosystem":"npm"},"version":"4.17.15"},{"package":{"name":"jinja2","ecosystem":"PyPI"},"version":"2.4.1"}]}
```

Postman ليس Browser page، لذلك نجاحه لا يثبت CORS. أثبت browser integration من التطبيق نفسه. هذه خطوات عرض مقترحة؛ هذا المستند لا يدّعي أن المساعد شغّل Postman GUI في جلسة إعداد الوثائق.

## Response representations — نقطة مهمة للنقاش

التطبيق يستهلك JSON، والـ OSV documentation تصف JSON request/response structures. `Content-Type` يصف format للbody؛ ليس هو نفسه `Accept` الذي يمكن أن يعبّر عن preferred response format.

لا يقدم هذا المشروع XML/HTML representation لنفس المورد، ولم نتحقق من دعم OSV لها. لا تدّع أن REST يتطلب من كل API دعم عدة representations. لا تغير `Content-Type` إلى XML مع إبقاء JSON body، ولا تقل إن pretty-print داخل Inspector هو server content negotiation.

إذا سأل المدرس عن alternatives: «اختيار representations تحدده capabilities الموثقة للprovider. استهلكنا JSON، ولا ننسب إلى API دعماً لم نختبره.»

## ما الذي يثبت pagination فعلاً؟

الqueries الصغيرة قد لا ترجع tokens. لا تعد الجمهور بأن live demo سيولد pagination. اشرح `next_page_token` → `page_token`، ثم اعرض unit test ذي **synthetic fixture** من `test/osvApi.test.js`. في batch، كل pending query تحتفظ بـ original index. تكرار token أو تجاوز 100 HTTP requests ينتج incomplete error بدلاً من نتيجة مضللة.

## إذا انقطع الإنترنت أثناء العرض

- اعرض actual network error وغياب HTTP status إذا لم يصل response.
- لا تعرض fixture وكأنها live OSV response.
- اعرض tests الحالية وشرح request body وmodule flow، وصرّح أن live provider verification غير متاح الآن.
- لا تستخدم proxy لتجاوز CORS ولا تعدّل security settings في Browser.

## ملفات مفيدة للأسئلة بعد العرض

- HTTP وtimeout/pagination: [`src/api/osvApi.js`](../src/api/osvApi.js).
- file parsing: [`src/utils/dependencyParser.js`](../src/utils/dependencyParser.js).
- relevant fixes وUnknown: [`src/utils/vulnerabilityUtils.js`](../src/utils/vulnerabilityUtils.js).
- state وlogout isolation: [`src/main.js`](../src/main.js).
- safe rendering وcopy: [`src/ui/render.js`](../src/ui/render.js).
- observed metadata: [`src/ui/inspector.js`](../src/ui/inspector.js).
- demo persistence: [`src/utils/session.js`](../src/utils/session.js).
