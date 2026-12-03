# شرح الكود — DependencyGuard

هذا الدليل يشرح التطبيق الموجود فعلياً، وليس تصميماً مقترحاً. المصطلحات مثل `Promise` و`Fetch` و`DOM` تبقى بالإنجليزية لتسهيل ربط الشرح بالكود. ابدأ من [README](../README.md)، ثم افتح الملفات المذكورة بالتوازي مع القراءة.

## 1. الفكرة المعمارية

التطبيق يعمل في Browser. لا يوجد Backend خاص بالمشروع ولا Database. عند الضغط على Scan، يرسل Browser طلب HTTPS إلى OSV، وهو Server خارجي. وجود Vite development server لا يعني أننا أنشأنا Backend لمعالجة vulnerabilities؛ وظيفته تقديم ملفات الواجهة أثناء التطوير.

اخترنا الفصل بين المسؤوليات كي لا تختلط HTTP communication مع file parsing أو DOM rendering:

- [main.js](../src/main.js): التنسيق بين الأحداث وApplication state.
- [osvApi.js](../src/api/osvApi.js): جميع طلبات OSV والتعامل مع HTTP والصفحات.
- [dependencyParser.js](../src/utils/dependencyParser.js): تحويل المدخلات والملفات إلى packages واضحة.
- [vulnerabilityUtils.js](../src/utils/vulnerabilityUtils.js): استخراج بيانات العرض دون اختراع معلومات ناقصة.
- [session.js](../src/utils/session.js): demo display name في sessionStorage.
- [render.js](../src/ui/render.js) و[inspector.js](../src/ui/inspector.js): إنشاء عناصر DOM.

هذه ليست Classes أو framework معقداً؛ هي JavaScript ES modules ذات وظائف محددة. `export` يجعل function متاحة للملفات الأخرى، و`import` يحدد الاعتماد عليها صراحة. الملف الذي لا يصدر helper يبقيها داخل module.

## 2. ملفات التشغيل والإعداد

### `index.html`

[الملف](../index.html) هو document الأساسي: welcome screen، navigation، الصفحات ذات `data-page`، النماذج، مناطق status، و`dialog` للتفاصيل. لا يحتوي على functions أو return values؛ يحتوي على عناصر ثابتة تشير إليها JavaScript بواسطة IDs مثل `single-form` و`request-history`.

`<script type="module" src="/src/main.js">` يشغل entry module بعد parsing للـ HTML. لذلك تكون العناصر متاحة عند ربط listeners. الـ SVG symbols ثابتة من المشروع وليست نصاً قادماً من API. `label` يرتبط بـ input، و`role="status"` يعلن التغييرات للتقنيات المساعدة، و`hidden` يخفي الصفحات غير النشطة. لا يوجد password input.

### `src/style.css`

[الملف](../src/style.css) مسؤول عن الألوان، typography، cards، الجداول، focus outlines، sidebar وdialog. CSS custom properties مثل `--accent` تقلل تكرار القيم. Media queries تغير التخطيط عند أحجام الشاشة المختلفة؛ الجداول الطويلة تستخدم scroll داخل container بدلاً من توسيع الصفحة كلها. لا توجد function parameters أو JavaScript exceptions هنا؛ أخطاء التصميم تكشف عبر Browser وليس `node --check`.

### `package.json` و`package-lock.json` و`.gitignore`

[package.json](../package.json) يعلن `type: module`، ويعرّف scripts: `dev`، `build`، `preview`، `test`. الاعتماد المباشر الوحيد هو Vite كـ devDependency. `private: true` يمنع npm publication العرضي، لكنه لا يجعل GitHub repository خاصاً.

[package-lock.json](../package-lock.json) يثبت dependency resolutions وintegrity؛ لذلك نرفعه إلى Git ونستخدم `npm ci`. لا نعدله يدوياً. [.gitignore](../.gitignore) يمنع إدراج generated files والأسرار المحلية تلقائياً؛ لا يزيل سراً سبق تتبعه ولا يحمي محتوى frontend bundle.

## 3. `src/api/osvApi.js`: طبقة HTTP

### الثوابت والـ contract

- `BASE_URL = 'https://api.osv.dev/v1'` لتجنب تكرار العنوان.
- `REQUEST_TIMEOUT_MS = 30_000` لكل HTTP exchange، ويشمل قراءة body.
- `MAX_REQUESTS_PER_OPERATION = 100` لمنع pagination غير المنتهية ذات tokens متغيرة.
- `requests` array محلية لكل public operation، تحفظ metadata لكل exchange.

جميع public functions هي `async`، ولذلك تعيد `Promise`. النجاح يحل إلى:

```js
{ data, status, requests, complete: true }
```

`status` هو status آخر request، وليس قيمة نفترض أنها 200. `requests` تحفظ كل statuses. عند الفشل تُرفض Promise بـ Error يحتوي `kind`, `status`, `requests`, `complete: false`، و`cause` عندما يتوفر. إذا لم يصل response تكون `status` مساوية `null`.

| Function | Parameters | Return / side effect |
| --- | --- | --- |
| `apiError(kind, message, requests = [], cause)` | فئة الخطأ، الرسالة، exchanges، السبب | ينشئ Error مع metadata؛ لا يرميه بنفسه |
| `requiredString(value, label)` | قيمة واسم الحقل | string بعد trim، أو يرمي validation error |
| `packageQuery(name, ecosystem, version)` | ثلاثة strings | `{ package: { name, ecosystem }, version }` |
| `isObject(value)` | أي قيمة | boolean يستبعد null وArray |
| `request(path, method, body, requests, queryIndexes = [])` | path، GET/POST، body اختياري، سجل الطلبات، batch indexes | Promise للـ parsed JSON؛ يضيف metadata للسجل |
| `readPage(data, seenTokens, requests)` | JSON page، Set للـ tokens، metadata | `{ vulns, token }` أو error |
| `completed(data, requests)` | نتيجة مجمعة وسجل غير فارغ | success object المشترك |
| `queryPackage(name, ecosystem, version)` | اسم package وecosystem وversion | Promise؛ `data` هي `{ vulns }` بعد جميع الصفحات |
| `getVulnerability(id)` | string ID | Promise؛ `data` هي full record |
| `queryBatch(packages)` | Array غير فارغة من `{ name, ecosystem, version }` | Promise؛ `data` هي `{ results: [{ vulns }, ...] }` بالترتيب الأصلي |

### ماذا تفعل `request()` بالترتيب؟

1. تتحقق من حد عدد الطلبات قبل إرسال request جديد.
2. تنشئ `AbortController`، وتسجل الوقت باستخدام `performance.now()` وtimestamp باستخدام `Date`.
3. إذا كان هناك body، تحول object إلى JSON text باستخدام `JSON.stringify()` وتضع `Content-Type: application/json`.
4. تحفظ `record` في `requests` وتبدأ timer. عند انتهائه ينفذ `controller.abort()`.
5. تنفذ `await fetch(url, options)` مع `signal`.
6. تحفظ actual status وstatusText وresponse headers التي يتيحها Browser، ثم تقرأ `await response.text()`.
7. تفحص `response.ok`. Fetch لا يرفض Promise تلقائياً لمجرد HTTP 404 أو 503.
8. تحول text إلى JavaScript value باستخدام `JSON.parse()`؛ إبقاء النص الأصلي مهم للـ Inspector وللـ non-JSON error bodies.
9. `finally` يلغي timer ويثبت `durationMs` مهما كانت النتيجة.

`await` يوقف استمرار هذه function مؤقتاً، ولا يجمد Browser. إذا رُفضت Promise ينتقل التحكم إلى `catch`. إذا وصل HTTP error فتصنيفه يبقى `http` حتى لو فشلت قراءة body. إذا كان abort بسبب timer فالتصنيف `timeout`. parsing error يصبح `json`؛ network/CORS failure عادة يظهر كـ `network` لأن Browser لا يعطي JavaScript سبب CORS المفصل دائماً.

### Pagination

`queryPackage()` تجمع `vulns` في loop. `next_page_token` الموجود في response يصبح `page_token` في الطلب التالي. صفحة لا تحتوي `vulns` ولكن تحتوي token ليست نهاية النتائج. `readPage()` يحول missing/null array إلى `[]`، لكنه يرفض array ذات type غير صحيح أو token غير string. `seenTokens` يكشف تكرار token ويمنع الدوران.

`queryBatch()` تنشئ `pending`: كل item يحمل `query`, `index`, `seenTokens`. `index` يبقى موقع package في input الأصلي. بعد كل response، تُضاف records إلى `results[item.index]`، وتبقى فقط queries ذات token في `nextPending`. لهذا لا تنتقل records إلى package خاطئة عندما تنتهي بعض queries قبل غيرها.

التجميع يستخدم loop بدلاً من `push(...largeArray)` حتى لا يتجاوز JavaScript argument limit. عند فشل صفحة لاحقة أو بلوغ حد 100 requests تُرفض العملية ولا يُعاد partial success. تبقى response bodies السابقة في metadata للفحص.

`getVulnerability()` يستخدم `encodeURIComponent(id)` لمنع `/`, `?`, `#` من تغيير بنية URL. يرفض `.` و`..` لأن URL parsers قد تطبع dot segments. يفحص أيضاً أن response record له ID صالح. لا يفترض وجود summary أو severity.

## 4. `src/utils/dependencyParser.js`: المدخلات والملفات

هذا module لا يقرأ القرص ولا يرسل HTTP؛ `main.js` يقرأ `File.text()` ثم يمرر النص إليه.

| Function / constant | Input | Output / role |
| --- | --- | --- |
| `ECOSYSTEMS` | — | القائمة المدعومة في select inputs |
| `MAX_FILE_BYTES` | — | 2 MiB، محسوبة كـ bytes |
| `MAX_BATCH_SIZE` | — | 100 unique package combinations |
| `isObject(value)` | أي قيمة | boolean helper داخلي |
| `isExactNpmVersion(value)` | version محتملة | boolean؛ يفحص x.y.z وprerelease/build syntax |
| `validatePackage(input)` | package object | object جديد بثلاث strings بعد trim، أو Error |
| `deduplicatePackages(packages)` | Array | Array جديدة بلا تكرار للاسم وecosystem وversion معاً |
| `npmDependency(name, specifier)` | اسم وnpm specification | package object؛ يفك exact `npm:` aliases أو يرمي Error |
| `parseDependencyFile(text, filename)` | محتوى JSON واسم الملف | `{ packages, skipped, duplicates, note }` أو Error |

`Map` في deduplication يستخدم `JSON.stringify([name, ecosystem, version])` كـ key؛ استخدام Array serialization يمنع التباس المفاتيح عند وجود فواصل داخل النص. لا يعدل objects الأصلية. التطابق هنا للـ strings بعد trim، وليس توحيد جميع aliases بين ecosystems.

`validatePackage()` يرفض missing values وunsupported ecosystems وranges الشائعة. npm وcrates.io يستخدمان exact SemVer syntax. بقية ecosystems لها validation أخف، وليس implementation كاملاً لجميع version standards. Maven يتطلب `groupId:artifactId`.

`parseDependencyFile()` يتحقق من filename، ويقيس حجم UTF-8 باستخدام `TextEncoder`، ويزيل BOM إن وجد، ثم يستخدم `JSON.parse`. هذه ليست عملية تنفيذ JavaScript؛ لا يستخدم `eval`.

في lockfile v2/v3، يقرأ `packages` وليس legacy dependencies tree. يتجاهل root project، ويستخرج الاسم من مسار `node_modules` أو `entry.name` عندما يكون الاسم الحقيقي مختلفاً عن alias directory. يعتمد على resolved version، وليس range من package.json. يسجل links/workspaces/Git/local sources غير المدعومة في `skipped`.

في package.json يقرأ dependencies وdevDependencies وoptionalDependencies. الـ optional entry تتجاوز dependency تحمل الاسم نفسه. peerDependencies تُشرح كمتطلبات وليست installed resolutions. `^`, `~`, tags وURLs لا تتحول إلى versions تخمينية؛ تُسجل أسباب تجاوزها. تجاوز الحد يرفض import كاملاً، ولا يستورد أول 100 فقط.

## 5. `src/utils/vulnerabilityUtils.js`: بيانات غير موثوقة

هذا module لا ينشئ DOM. يحول raw record إلى view object ويحافظ على غياب المعلومات بدلاً من ملئه بتخمينات.

| Function | Parameters | Return |
| --- | --- | --- |
| `object`, `list`, `text`, `strings` | قيم خارجية | فحص object أو Array/string آمنة للمعالجة |
| `safeReferenceUrl(value)` | URL محتملة | normalized HTTPS URL أو null |
| `normalizeRecords(value)` | vulnerability array | نفس array بعد فحص IDs، أو Error |
| `canonicalName(name, ecosystem)` | اسم وecosystem | اسم للمقارنة وفق قواعد PyPI/NuGet/crates.io المستخدمة |
| `matchesPackage(affected, pkg)` | affected entry وselected package | boolean |
| `reportedSeverity(record, affected)` | record والـ matching affected entries | نص values المبلغ عنها أو `Unknown` |
| `vulnerabilityView(record, pkg)` | full/short OSV record وpackage | display object للـ ID والsummary والseverity والdate والaliases والranges والfixes والreferences |

`REFERENCE_HOSTS` هو allowlist. URL يجب أن يستخدم HTTPS ومن دون credentials أو port غير افتراضي. host مشابه مثل `github.com.evil.example` لا يطابق `github.com`.

`matchesPackage()` يمنع عرض fix خاص بpackage أخرى. `fixed` فقط هو الذي يصبح fix؛ `last_affected` و`limit` ليسا fixes. GIT fixes تُسمى commits بدلاً من versions. `Set` يزيل تكرار النصوص المعروضة. لا يتم حساب CVSS score من vector، ولا تحويل عدد records إلى عدد unique vulnerabilities. `published` غير القابل للتحويل إلى Date يعرض Unknown.

Optional fields ذات shapes غير متوقعة تُتجاهل عند إمكانية ذلك؛ record دون ID صالح يرفض كي لا يبدو الرد malformed كأنه scan نظيف.

## 6. `src/utils/session.js`: demo session

| Function | Parameters | Return |
| --- | --- | --- |
| `validateDisplayName(value)` | اسم محتمل | trimmed string بطول 1–40 أو Error |
| `loadSession(storage)` | Storage اختياري للاختبار | `{ displayName, isGuest }` أو null |
| `saveSession(displayName, isGuest = false, storage)` | اسم وguest flag وStorage اختياري | `{ session, persisted }` |
| `clearSession(storage)` | Storage اختياري | boolean يشير لنجاح الحذف |

`SESSION_KEY` يحدد مفتاح المشروع فقط؛ logout لا يمسح storage لتطبيقات أخرى. التخزين يستخدم `JSON.stringify`، والاسترجاع يستخدم `JSON.parse` مع validation. corrupt JSON أو denied storage لا يسبب crash؛ `loadSession` يعيد null. إذا فشل الحفظ، يمكن استعمال الصفحة الحالية مع رسالة أن restoration لن يعمل.

sessionStorage خاص بـ origin وpage session، ويستمر خلال reload. لا يحتوي session token أو password. يستطيع المستخدم تعديل البيانات من DevTools؛ لذلك لا يمثل authentication أو authorization. الـ optional storage parameter يسمح باختبار functions باستخدام fake Storage من دون Browser.

## 7. `src/ui/render.js`: DOM آمن

| Function | Parameters | Return / effect |
| --- | --- | --- |
| `element(tag, value, className)` | tag ونص وCSS class اختياريان | DOM element؛ النص عبر textContent |
| `emptyState(title, description)` | عنوان ووصف | empty-state element |
| `formatPayload(value)` | object أو raw body string | `{ text, isJson }`؛ يحتفظ بالنص إذا لم يكن JSON |
| `jsonView(label, value)` | label وبيانات | details element مع summary وpre وCopy |
| `table(headings, label, className)` | عناوين وaccessible label وclass | `{ wrap, body }` لإضافة rows |
| `renderResults(container, groups, filter, mode, onDetails)` | DOM container، package groups، search/severity filter، mode، callback | يحدّث DOM ويعيد نص عدد records الظاهرة |
| `detailList(parent, title, items, emptyText)` | parent وlist data | يضيف heading وlist أو empty text؛ لا يعيد قيمة |
| `renderDetails(record, pkg)` | record والpackage ذات الصلة | DOM element لتفاصيل record |

`renderResults()` لا يغير نتائج API المخزنة؛ ينشئ view حسب filter. كل group تحمل `{ pkg, records }`. callback `onDetails` تستقبل record وموقعها، ولا ترسل request من هذا module. `renderDetails` يستخدم `vulnerabilityView()` لعرض fixes الصحيحة، ويعرض full raw JSON في disclosure منفصل.

النص الذي يحتوي `<script>` أو `<img>` يعرض كنص، لأننا لا نستخدم `innerHTML`. Links تُنشأ فقط من `href` الذي اجتاز `safeReferenceUrl`، مع `noopener noreferrer` و`no-referrer`. Copy يعتمد على Clipboard API؛ عند رفض permission تظهر رسالة manual-copy بدلاً من نجاح مزيف.

## 8. `src/ui/inspector.js`: عرض HTTP evidence

`describeRequest(record)` يستقبل captured metadata ويعيد `{ baseUrl, endpoint, status, duration }`. لا يتصل بالإنترنت؛ base URL مبني على OSV v1 URL، وstatus null يظهر `No HTTP status`. مدة 0 ms لا تتحول إلى Unavailable.

`renderInspector(container, exchanges)` يعدل DOM ولا يعيد بيانات API. يعرض exchanges بترتيب الأحدث أولاً. كل exchange تحمل `record`, `operation`, `page`, `pages`. هذه الأرقام ترتيب requests داخل العملية؛ ليست status codes ولا قيماً من server.

JSON views تحتوي request headers التي ضبطها التطبيق فقط، وresponse headers المتاحة عبر Fetch. Browser قد يضيف headers لا نستطيع قراءتها. OPTIONS preflight غير موجود في metadata الخاصة بـ `fetch` الأصلي، ولذلك لا نصطنع row له. network failure بلا body يعرض رسالة واضحة، وHTML error body يبقى نصاً مصنفاً not valid JSON.

## 9. `src/main.js`: التنسيق وApplication state

### المتغيرات المهمة

- `state.session`: display name وguest flag، وليس authenticated identity.
- `state.packages`: current batch queue.
- `state.busy`: يمنع overlap بين scan/import actions؛ يعطل fieldsets.
- `state.results`: آخر groups لكل من single وbatch.
- `state.exchanges`: HTTP evidence في الذاكرة.
- `state.history`: آخر 10 attempts.
- `state.completed` و`state.latest`: actual completed-scan metrics.
- `state.generation`: رقم يتغير عند reset/logout؛ يمنع late responses من الكتابة في session جديدة.
- `pages`: allowlist للـ hash routes؛ لا نعامل hash كـ HTML أو اسم function قابل للتنفيذ.
- `mobile`: نتيجة `matchMedia` لتغيير navigation.
- `detailRequest` و`detailReturnKey`: منع stale dialog updates وإعادة keyboard focus إلى الزر المناسب.

### Functions وعلاقاتها

| Function | Parameters | Return / responsibility |
| --- | --- | --- |
| `byId(id)` | DOM ID | العنصر المطلوب |
| `status(mode, value, kind)` | scanner mode ورسالة وحالة | side effect: يغير النص وdata-state |
| `setBusy(busy)` | boolean | يغير state ويعطل/يفعل fieldsets |
| `errorMessage(error)` | Error | نص يحتفظ بالـ statuses المتاحة |
| `packageLabel(pkg)` | package | string للعرض |
| `formPackage(form)` | HTML form | validated package باستخدام FormData |
| `updateMenu(open = false)` | boolean | يضبط hidden وaria-expanded |
| `showPage(focus = true)` | هل ينقل focus؟ | يقرأ hash، يختار route، يغير title/navigation |
| `showSession(session, persisted = true)` | session أو null، نجاح storage | يبدل welcome/application ويعرض storage warning عند الحاجة |
| `refreshResults(mode)` | single أو batch | يستدعي renderResults بالـ filters الحالية |
| `refreshOverview()` | لا شيء | يعرض metrics وrecent table من state فقط |
| `captureRequests(requests, operation)` | metadata array واسم العملية | يخزن ويرتب exchanges ويحدث Inspector |
| `trackedRequest(operation, action, generation)` | label وfunction تعيد Promise ورقم session generation | Promise لنتيجة action؛ يلتقط success/error metadata ثم يعيد/يرمي الأصل |
| `rememberScan(mode, packages, startedAt, recordCount = null)` | نوع ومحاولات ووقت وعدد | يضيف attempt؛ null يعني incomplete وليس zero records |
| `scan(mode, packages)` | mode وpackages validated | Promise<void>؛ يدير lifecycle لعملية scan |
| `openDetails({ record, pkg, mode, groupIndex, recordIndex, key })` | record ومكانها | Promise<void>؛ يستدعي getVulnerability ويملأ dialog |
| `updateQueue(packages)` | array الجديدة | يعيد رسم queue ويمسح batch results القديمة |
| `mergeQueue(packages)` | packages مرشحة للإضافة | عدد المضاف فعلاً؛ يفشل قبل تغيير queue إذا تجاوز الحد |
| `resetWorkspace()` | لا شيء | يمسح بيانات الصفحة ويزيد generation ويعيد UI للحالة الابتدائية |

معظم functions التي تعدل DOM لا تعيد قيمة مفيدة: implicit return هو `undefined`. `scan` و`openDetails` تبقيان `async` لكن المطلوب منهما UI side effects، وليس إعادة API data إلى المستخدم.

### Event listeners وexecution order

1. يبدأ تحميل imports، ثم ينشأ state والثوابت وfunction declarations.
2. تضاف ecosystem options وتربط search/filter listeners.
3. تربط login/guest/logout وhashchange وmobile-menu وdialog listeners.
4. تربط form submit وqueue/import listeners.
5. في أسفل الملف: `resetWorkspace()`، ثم `updateMenu()`، ثم `showSession(loadSession())`.
6. ينتظر Browser تفاعل المستخدم؛ لا يبدأ OSV scan تلقائياً.

submit listeners تستخدم `event.preventDefault()` كي لا يعيد Browser تحميل الصفحة. `FormData` يستخرج fields، وvalidation يحدث قبل HTTP. scan failures تُعرض كـ incomplete؛ `finally` يعيد تفعيل controls. `void scan(...)` يعني أن listener لا ينتظر return value؛ المعالجة الداخلية لـ scan تتولى الأخطاء.

file listener يقرأ `input.files[0]`، يفحص الحجم، ثم `await file.text()`. بعد الانتظار يتحقق من generation قبل تعديل state. فشل parsing لا يغير queue. في `finally` يعيد input إلى قيمة فارغة كي يمكن اختيار الملف نفسه مجدداً.

### رحلة scan كاملة

مثال: lodash / npm / 4.17.15:

1. `formPackage()` ينشئ validated object.
2. `scan('single', [pkg])` يمسح results القديمة ويعلن loading.
3. `trackedRequest()` يستدعي `queryPackage()`.
4. `request()` يرسل JSON POST، يقرأ response، ويفحص HTTP/JSON.
5. `queryPackage()` يتابع pagination إن وجدت ويعيد complete result.
6. `trackedRequest()` يسجل metadata في Inspector.
7. `scan()` يفحص complete وassociation ثم يستدعي `normalizeRecords()`.
8. `refreshResults()` يمرر البيانات إلى `renderResults()`، التي تستخدم `vulnerabilityView()` ثم text-safe DOM.
9. `rememberScan()` يحدث actual metrics؛ `finally` ينهي busy state.
10. Details يستدعي GET مستقل، يسجل exchange، ويفحص تطابق ID قبل تحديث dialog والrecord المعروضة.

إذا فشل request في منتصف pagination، لا يعرض `scan()` partial data كأنها كاملة. إذا حدث logout أثناء انتظار request، يتغير generation؛ يمكن أن يكتمل الطلب الذي أُرسل، لكن نتيجته لا تُضاف إلى workspace الجديدة. هذا UI lifecycle protection، وليس security boundary.

## 10. الاختبارات وكيف تشرحها

ملفات [test](../test/) تستخدم `node:test` و`assert`. Fetch responses في unit tests هي synthetic fixtures معلّمة، وليست live evidence. `t.mock.method` يستبدل Fetch مؤقتاً، ثم تعيد test context المكونات الأصلية. الاختبارات تشمل malformed responses، tokens متكررة ومتغيرة، timeout قبل/بعد headers، وربط batch indexes.

`test/osvApi.test.js` يختبر أيضاً حد 100 requests وتجميع 150,000 synthetic records من دون argument-limit failure. هذا لا يعني أن عرض 150,000 row في Browser اجتاز load testing. tests لا تعادل browser accessibility checks؛ كل نوع يثبت جزءاً مختلفاً.

شغّل `npm test` ثم `npm run build`. اقرأ أسماء الاختبارات والـ assertions: النتيجة الصحيحة ليست فقط عدم حدوث exception، بل الحفاظ على status، completeness، associations، privacy، والبيانات الناقصة كما هي.
