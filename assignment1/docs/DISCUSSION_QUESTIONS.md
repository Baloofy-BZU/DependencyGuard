# Discussion Questions — DependencyGuard

الأسئلة والإجابات النموذجية بالإنجليزية، يلي كل إجابة توضيح عربي مختصر. جميع الإشارات تخص الكود الموجود في [src](../src/). لا تحفظ الإجابات فقط؛ افتح function المذكورة وتتبّع التنفيذ.

### 1. What is the client and what is the server in this application?
**Answer:** The browser is the client. OSV is the remote API server. Vite serves frontend files during development; the project has no application backend.
**توضيح:** لا تخلط development server مع backend لتحليل vulnerabilities.

### 2. Why are `queryPackage`, `queryBatch`, and `getVulnerability` exported?
**Answer:** Named exports let `main.js` import the public API operations while helpers such as `request` remain internal to `osvApi.js`.
**توضيح:** هذه حدود module واضحة، وليست security boundary.

### 3. What does an `async` function return?
**Answer:** It always returns a Promise. `queryPackage()` resolves to the result object or rejects with an Error; it does not synchronously return OSV data.
**توضيح:** حتى return object داخل async يصبح fulfillment value للـ Promise.

### 4. Does `await fetch()` freeze the interface?
**Answer:** No. It suspends that async function while the browser can process other work. The UI disables scan controls intentionally through `setBusy()`.
**توضيح:** تعطيل الزر قرار UX، وليس نتيجة تجميد JavaScript بالـ await.

### 5. Does Fetch reject automatically for HTTP 404?
**Answer:** No. A received 404 usually resolves to a Response. `request()` checks `response.ok` and throws an `http` error.
**توضيح:** network error يختلف عن server response ناجح النقل لكنه unsuccessful status.

### 6. What is serialized in a single query?
**Answer:** `packageQuery()` creates `{ package: { name, ecosystem }, version }`. `request()` serializes it with `JSON.stringify()` into the POST body.
**توضيح:** object داخل JavaScript ليس هو JSON text المنقول عبر الشبكة.

### 7. Why does the module use `response.text()` followed by `JSON.parse()`?
**Answer:** It retains the original response body for the Inspector, including invalid JSON or text error pages, while still returning parsed data on successful JSON responses.
**توضيح:** هذا اختيار متعلق بالـ observability؛ ليس لأن response.json غير صحيح.

### 8. What does `Content-Type: application/json` mean?
**Answer:** It describes the format of the request body. It does not authenticate the caller and is not the same as the `Accept` header.
**توضيح:** header يشرح representation المرسلة، لا هوية المستخدم.

### 9. Why does OSV use POST for queries rather than creating records?
**Answer:** These documented POST endpoints accept structured search criteria in the body. In this API, POST performs a query; it does not create a vulnerability record.
**توضيح:** لا تفسر كل POST على أنه Create دون قراءة API semantics.

### 10. What is a path parameter in this project?
**Answer:** `{id}` in `/vulns/{id}` identifies the vulnerability resource. `getVulnerability()` inserts an encoded ID into the path.
**توضيح:** version في query body ليست path parameter.

### 11. Why use `encodeURIComponent(id)` and reject `.` and `..`?
**Answer:** Encoding keeps separators and query markers inside one path segment. Dot segments are rejected because URL normalization can treat them as path navigation even after ordinary component encoding.
**توضيح:** validation وencoding يحافظان على بنية request URL.

### 12. What does the API result's top-level `status` represent?
**Answer:** The actual status of the final request. For paginated operations, all individual statuses remain in `requests`.
**توضيح:** لا تختزل كل الصفحات إلى status مصطنع مثل 200.

### 13. Why can an error have HTTP status 200?
**Answer:** HTTP transport may succeed while JSON parsing, response-shape validation, or pagination validation fails. The application preserves the received 200 and reports a separate error kind.
**توضيح:** success في HTTP لا يثبت صلاحية data للتطبيق.

### 14. Why is a network failure's status `null`?
**Answer:** No HTTP response may have reached application code. Assigning 500 or 0 as if it were a received server status would be misleading.
**توضيح:** غياب evidence لا يتحول إلى status تخميني.

### 15. How is the timeout implemented?
**Answer:** `request()` starts a 30,000 ms timer that calls `AbortController.abort()`. Fetch receives its signal. The timer stays active during body reading and is cleared in `finally`.
**توضيح:** الحد لكل request، وليس للعملية متعددة الصفحات كاملة.

### 16. How does single-query pagination work?
**Answer:** `queryPackage()` appends each page's records and sends `next_page_token` as `page_token` until there is no token. Token-only pages are still followed.
**توضيح:** missing vulns لا تعني نهاية pagination إذا بقي token.

### 17. How does batch pagination avoid mixing packages?
**Answer:** Each pending item retains its original `index`. Returned results correspond to the pending request order, but records are appended to `results[item.index]` in original input order.
**توضيح:** موضع query في request الثانية قد يختلف عن موضعها الأصلي.

### 18. What stops a broken server from causing endless pagination?
**Answer:** Per-query Sets detect repeated tokens. A shared 100-request-per-operation cap also stops endlessly changing tokens. Both cases reject with incomplete results.
**توضيح:** لا نعيد أول 100 صفحة كأنها النتائج الكاملة.

### 19. Why replace `push(...page.vulns)` with a loop?
**Answer:** Spread turns every array item into a function argument and can exceed engine argument limits on very large pages. Iterative appends avoid that specific failure.
**توضيح:** هذا لا يحل كل memory أو rendering performance problems.

### 20. What happens if page two fails after page one succeeds?
**Answer:** The operation rejects. `scan()` clears complete-result output and shows an incomplete error. Metadata from earlier pages remains available in the Inspector.
**توضيح:** partial findings لا تُعرض كأن scan اكتملت.

### 21. Why does Postman success not prove browser CORS success?
**Answer:** Browser-origin restrictions govern the web page's Fetch requests. Postman is not that page and does not establish that OSV permits its origin.
**توضيح:** نحتاج real browser test منفصلاً.

### 22. Why are OPTIONS requests absent from the Inspector?
**Answer:** The Inspector receives metadata from the application's Fetch calls. Browser-generated preflight exchanges are not exposed as those Response objects; DevTools is needed to inspect them.
**توضيح:** لا ننشئ OPTIONS row افتراضية لإكمال شكل العرض.

### 23. Are all HTTP headers shown?
**Answer:** No. Request headers are the application-set ones. Response headers are those Fetch exposes under browser/CORS rules. Browser-managed or hidden headers are not fabricated.
**توضيح:** قد ترى headers إضافية في DevTools لا يراها التطبيق.

### 24. Does this API client support XML representations?
**Answer:** No. This client sends and parses JSON. Alternative server representations have not been verified, and local pretty-printing is not HTTP content negotiation.
**توضيح:** REST لا يفرض أن التطبيق الحالي يدعم XML بجانب JSON.

### 25. How does `package-lock.json` differ from `package.json` here?
**Answer:** Supported lockfiles provide resolved package entries, including transitive dependencies. A manifest provides declarations; only exact supported versions are imported, without proving what is installed.
**توضيح:** لا تستنتج installed version من range مثل ^1.2.3.

### 26. How are npm aliases handled?
**Answer:** Lockfile entries prefer the explicit real `name` when present. `npmDependency()` also understands exact `npm:actual-name@version` specifications, including scoped names.
**توضيح:** alias directory قد لا يساوي الاسم الذي يجب إرساله إلى OSV.

### 27. Why are peer dependencies skipped?
**Answer:** They describe requirements on the consuming environment, not confirmed installed resolutions in this manifest. The parser records a reason rather than guessing.
**توضيح:** skipped list جزء من النتيجة، وليست أخطاء مخفية.

### 28. How are duplicate packages detected?
**Answer:** `deduplicatePackages()` validates each item and uses a Map keyed by the serialized `[name, ecosystem, version]` tuple. Different versions remain separate.
**توضيح:** إزالة التكرار لا تعني دمج vulnerabilities أو aliases.

### 29. What prevents a large uploaded file from being processed without bounds?
**Answer:** `main.js` checks `File.size` before reading; `parseDependencyFile()` also checks UTF-8 byte length. Files above 2 MiB and imports above 100 unique packages are rejected.
**توضيح:** فحص bytes أدق من string.length للـ Unicode.

### 30. Is the uploaded file sent to OSV?
**Answer:** No. `File.text()` reads it locally. Only extracted package identifiers, ecosystems, and versions are sent when the user starts scanning.
**توضيح:** أسماء private packages نفسها قد تكون حساسة رغم عدم إرسال الملف.

### 31. How does the app prevent DOM-based XSS from an API summary?
**Answer:** `element()` assigns external text using `textContent`; it does not use `innerHTML`. Markup remains text rather than executable DOM.
**توضيح:** HTML escaping لا يُترك لحسن نية API provider.

### 32. Why is safe text rendering not enough for external links?
**Answer:** A text-safe URL could still use `javascript:` or an untrusted host. `safeReferenceUrl()` separately validates HTTPS, an exact host allowlist, credentials, and port.
**توضيح:** context الخاص بـ href يحتاج validation خاصاً.

### 33. How are fixes restricted to the selected package?
**Answer:** `vulnerabilityView()` filters affected entries through `matchesPackage()`. Only explicit `fixed` events from those entries become displayed fixes; `limit` and `last_affected` do not.
**توضيح:** وجود fix في record لا يعني أنه مناسب لكل package فيها.

### 34. Why is missing severity shown as Unknown?
**Answer:** The application has no evidence for a severity score. It preserves provided labels/vectors and does not calculate or invent missing values.
**توضيح:** Unknown ليست LOW أو صفر.

### 35. Are 23 vulnerability records necessarily 23 unique vulnerabilities?
**Answer:** No. Different databases can describe the same underlying issue. The interface explicitly counts records and shows aliases without claiming a definitive unique-issue count.
**توضيح:** العد الفعلي للrecords لا يساوي deduplication للأحداث الأمنية.

### 36. What is stored in sessionStorage, and is it authentication?
**Answer:** Only a display name and guest flag under `dependencyguard.demo-session`. It restores local UI preferences but verifies no identity and authorizes nothing.
**توضيح:** يستطيع المستخدم تعديلها؛ لا password ولا server session.

### 37. How does logout handle a late scan response?
**Answer:** `resetWorkspace()` increments `state.generation`. Async operations compare their captured generation before updating state. Old requests may finish but cannot populate the new workspace.
**توضيح:** منع stale UI update ليس إلغاء request سبق إرساله.

### 38. Why is scan history lost on reload while the name survives?
**Answer:** Results, history, and exchanges are in JavaScript memory. Only demo-name information is written to sessionStorage. Reload recreates the module state.
**توضيح:** هذا قرار واضح لتجنب تخزين response bodies الكبيرة محلياً بصورة دائمة.

### 39. How does navigation avoid treating arbitrary URL hashes as commands?
**Answer:** `showPage()` checks the fixed `pages` object with `Object.hasOwn()`, falls back to overview, and toggles predefined sections. It does not evaluate the hash as code or HTML.
**توضيح:** hash ليس اسم module يتم تحميله من مصدر غير موثوق.

### 40. What does `trackedRequest()` add without changing API results?
**Answer:** It captures requests from either a resolved result or rejected error for the current generation, then returns the result or rethrows the error unchanged.
**توضيح:** وظيفة orchestration، وليست HTTP implementation ثانية.

### 41. Practical: how would you add support for another ecosystem?
**Answer:** Add its documented OSV ecosystem identifier to `ECOSYSTEMS`, review `validatePackage()` naming/version rules and `canonicalName()` matching, add tests, and verify a live query. Do not merely add a dropdown label.
**توضيح:** هذا اقتراح تعديل للنقاش؛ لم نضف ecosystem جديدة في الوثائق.

### 42. Practical: how would you change the batch limit from 100 to 50?
**Answer:** Change `MAX_BATCH_SIZE`, update explanatory HTML and tests that assert the limit, and verify both file imports and manual queue merging. The API's request-count cap is a different limit.
**توضيح:** عدد packages لا يساوي عدد HTTP pages.

### 43. Practical: how would you test a failed second page?
**Answer:** Mock Fetch to return a first JSON page with a token, then an unsuccessful Response. Assert rejection, `complete: false`, and preservation of both exchange statuses. In the browser, verify no complete results are shown.
**توضيح:** هذا synthetic test ويجب وصفه كذلك.

### 44. Practical: what should change to support a whole-scan deadline?
**Answer:** Add operation-level cancellation/deadline handling propagated through each request, preserve available metadata, and test cancellation between pages and during body reading. Increasing the existing per-request timer does not implement a total deadline.
**توضيح:** هذه إمكانية مستقبلية؛ ليست feature موجودة حالياً.

### 45. What do passing tests and a successful build actually prove?
**Answer:** Tests establish their asserted behaviors for the tested cases. The build confirms bundling succeeds. Neither proves universal security, provider availability, cross-browser correctness, or acceptable performance for every input.
**توضيح:** اذكر tests التي لم تُجرَ ولا تحول نجاح build إلى ادعاء أمان شامل.
