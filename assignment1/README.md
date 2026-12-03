# DependencyGuard

**Open Source Dependency Vulnerability Analyzer**

| Academic information | Value |
| --- | --- |
| University | Birzeit University |
| Course | Web Services Technologies |
| Assignment | Project 1 — Consuming RESTful Web Service APIs |
| Semester | First Semester 2026/2027 |

## Team

Replace the placeholders before submission. Add or remove rows to match the actual team.

| Team member name | Student ID |
| --- | --- |
| basel bahbouh | 1222263 |
| Jehad hammad |  1222251|
| Saed alamleh | **[IF APPLICABLE: student ID]** |

## Description and problem statement

Applications depend on open source packages whose releases may have known vulnerabilities. Checking exact versions against published advisory records helps developers investigate dependency risk without installing or executing the packages.

DependencyGuard is a browser application that consumes the public OSV REST API. It supports individual package queries, dependency batches, full vulnerability records, and an API Inspector that makes the HTTP communication visible for a Web Services demonstration. It does not perform source-code analysis or prove that a dependency is secure.

## Technologies

- Vanilla JavaScript with ES modules, HTML, CSS, and SVG.
- Native Fetch API, AbortController, DOM APIs, File API, and sessionStorage.
- Vite 8.4.0 for development and production builds.
- Node.js built-in `node:test` and `node:assert/strict`; no third-party test framework.
- OSV REST API over HTTPS; no application backend, database, proxy, or authentication service.

## Main features

- Dark responsive dashboard, keyboard-accessible navigation, and a native details dialog.
- Local demo session with a display name or Guest access, reload restoration, and logout.
- Exact-version queries for npm, PyPI, Maven, Go, NuGet, and crates.io.
- Manual package queues and local npm dependency-file imports.
- `package-lock.json` v2/v3 parsing, including nested/scoped packages and aliases.
- Exact `package.json` dependency declarations; unsupported ranges and sources are reported as skipped.
- Package deduplication and correct per-package batch pagination.
- Record IDs, summaries, reported severity/vectors, publication dates, aliases, affected ranges, and package-specific fixes.
- Record search and filtering by severity availability.
- Actual scan statistics and the latest 10 scan attempts in page memory.
- API Inspector with request/response metadata, pagination exchanges, expandable bodies, and copy controls.

**The login is a local demonstration session, not real authentication.** It collects no passwords, verifies no identity, and provides no authorization or security boundary.

## Architecture

```text
HTML forms / local file selection
              |
          src/main.js  <---- sessionStorage (display name + guest flag only)
          /         \
 dependencyParser    osvApi.js -- HTTPS Fetch --> OSV API
                          |
                    parsed response + request metadata
                          |
                 vulnerabilityUtils.js
                          |
                 ui/render.js + ui/inspector.js
                          |
                        DOM
```

`main.js` coordinates interactions and state. The API module owns HTTP communication. Utility modules validate and transform data without manipulating the interface. UI modules create DOM nodes using text-safe rendering. API errors preserve the available HTTP status and previous page metadata.

## OSV provider and endpoint documentation

Provider: [OSV — Open Source Vulnerabilities](https://osv.dev/).

Base URL: `https://api.osv.dev/v1`

| Method | Endpoint | Purpose | Application function |
| --- | --- | --- | --- |
| POST | [`/query`](https://google.github.io/osv.dev/post-v1-query/) | Find records for one exact package version | `queryPackage(name, ecosystem, version)` |
| GET | [`/vulns/{id}`](https://google.github.io/osv.dev/get-v1-vulns/) | Retrieve one complete vulnerability record | `getVulnerability(id)` |
| POST | [`/querybatch`](https://google.github.io/osv.dev/post-v1-querybatch/) | Query multiple packages; results follow input order | `queryBatch(packages)` |

POST requests use `Content-Type: application/json`. Bodies are serialized with `JSON.stringify()`. Responses are read as text and parsed with `JSON.parse()` so the Inspector can also preserve raw non-JSON error bodies. Batch results provide IDs and modification information; use the detail endpoint for full records.

The application uses JSON responses. It does not implement XML/HTML content negotiation or claim that alternative representations have been verified. JSON formatting in the Inspector is a local display transformation, not a different server representation.

### HTTP request examples

These examples query metadata only. They do not install vulnerable packages. Results can change as OSV updates its data.

```bash
curl --request POST 'https://api.osv.dev/v1/query' \
  --header 'Content-Type: application/json' \
  --data '{"package":{"name":"lodash","ecosystem":"npm"},"version":"4.17.15"}'
```

Use an ID actually returned by the query; the following ID was successfully queried during verification:

```bash
curl 'https://api.osv.dev/v1/vulns/GHSA-29mw-wpgm-hmr9'
```

```bash
curl --request POST 'https://api.osv.dev/v1/querybatch' \
  --header 'Content-Type: application/json' \
  --data '{"queries":[{"package":{"name":"lodash","ecosystem":"npm"},"version":"4.17.15"},{"package":{"name":"jinja2","ecosystem":"PyPI"},"version":"2.4.1"}]}'
```

For single-query pagination, resend the query with the returned `next_page_token` in the request's `page_token` field. For batches, only resubmit unfinished queries and keep each token associated with its original package. The module performs this automatically.

### Application return/error contract

Successful functions resolve to `{ data, status, requests, complete: true }`. `status` is the final request's actual HTTP status; `requests` retains all exchanges. Single queries normalize missing vulnerability arrays to `[]`. Batch data has a `results` array in the original package order.

Rejected errors contain `kind`, `status`, `requests`, and `complete: false`. Categories include validation, HTTP, network, timeout, JSON, response-shape, and pagination errors. A missing HTTP response has `status: null`, not an invented status code.

## Installation and running

Prerequisites: npm and Node.js compatible with Vite (`^20.19.0 || >=22.12.0`). Development verification used Node.js 24.14.1. Use a current browser with native Fetch, dialog, and modern JavaScript support.

From the parent `DependencyGuard` directory:

```bash
cd assignment1
npm ci
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173/`. Do not open `index.html` directly through `file://`.

If npm reports a permission problem in an existing cache, use a separate temporary cache instead of changing unrelated files:

```bash
npm ci --cache "$(mktemp -d /tmp/dependencyguard-npm-cache.XXXXXX)"
```

The temporary-cache example is for macOS/Linux. A normal `npm ci` is sufficient when the cache is healthy.

## Commands and production build

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite's local development server |
| `npm test` | Run deterministic tests with Node's built-in test runner |
| `npm run build` | Build static production files into `dist/` |
| `npm run preview` | Serve the existing production build locally; does not deploy |
| `npm audit` | Check installed dependency versions against npm's advisory service |

```bash
npm test
npm run build
npm run preview
```

Do not commit `node_modules/` or `dist/`. Commit `package-lock.json`; it records exact dependency resolutions used by `npm ci`.

## Testing

The automated tests use explicitly labeled synthetic fixtures and mocked Fetch responses. They do not depend on live OSV availability. They cover parsing, validation, errors, timeout aborts, pagination, large-page aggregation, session storage, Inspector formatting, safe URLs, missing fields, and relevant fixes.

For a manual demonstration:

1. Start a named or Guest demo session.
2. Scan `lodash`, `npm`, `4.17.15`.
3. Open a vulnerability's Details panel and inspect aliases, affected ranges, and reported fixes.
4. Queue lodash and `jinja2`, `PyPI`, `2.4.1`; run a batch scan.
5. Open API Inspector, expand the actual requests, and copy response JSON.
6. Import a supported dependency file; inspect skipped ranges before scanning.
7. Reload to verify name restoration, then log out to clear the workspace.

A prior live Chrome run returned 5 lodash records and 18 jinja2 records. These are observed results, not hardcoded expectations or guaranteed future counts. Final verification results for this documentation pass are reported in the accompanying submission-preparation response.

## Project structure

```text
DependencyGuard/
└── assignment1/
    ├── README.md
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── src/
    │   ├── main.js
    │   ├── style.css
    │   ├── api/osvApi.js
    │   ├── ui/inspector.js
    │   ├── ui/render.js
    │   └── utils/
    │       ├── dependencyParser.js
    │       ├── session.js
    │       └── vulnerabilityUtils.js
    ├── test/
    │   ├── dependencyParser.test.js
    │   ├── inspector.test.js
    │   ├── osvApi.test.js
    │   ├── session.test.js
    │   └── vulnerabilityUtils.test.js
    └── docs/
        ├── CODE_WALKTHROUGH.md
        ├── PRESENTATION_GUIDE.md
        ├── DISCUSSION_QUESTIONS.md
        └── screenshots/
            ├── login.png
            └── overview.png
```

## Known limitations

- Zero records does not guarantee security. Counts represent advisory records, not unique underlying vulnerabilities.
- Missing severity is Unknown. CVSS vectors are displayed without calculating a new score. Fixes may apply to different release branches and are not universal upgrade recommendations.
- File limits: 2 MiB and 100 unique packages. Larger imports are rejected completely.
- npm lockfile versions other than 2/3, other package-manager formats, local/workspace/Git dependencies, and non-exact manifest ranges are unsupported and reported.
- Exact manifest declarations do not prove installed versions or enumerate transitive dependencies. Lockfiles can include optional platform entries not installed on the current machine.
- Non-npm/crates.io version validation is lightweight; it does not confirm that a release exists.
- Each request has a 30-second timeout; each operation has a 100-request limit. There is no automatic retry or whole-operation deadline. Failed pagination remains incomplete.
- Results and HTTP history are in page memory and clear on reload/logout. Long sessions and large responses can consume memory; large browser-result rendering has not been load-tested.
- The Inspector cannot observe browser-generated OPTIONS exchanges or headers hidden by browser restrictions. It records exchanges after an operation succeeds or fails.
- Browser verification has covered Chrome with desktop/tablet/mobile viewport emulation, not all browsers, physical devices, or a full screen-reader audit.

## Security and privacy

- Original dependency files are never uploaded. Scans send package names, ecosystems, and versions to OSV; detail queries send vulnerability IDs. Do not scan private package identifiers unless sharing that metadata is acceptable.
- Display names stay in local sessionStorage and are not sent to OSV. This is not an authentication system.
- Untrusted text is rendered through DOM `textContent`; the app does not inject raw API HTML.
- Clickable external references require approved HTTPS hosts, no embedded credentials, and safe new-tab attributes. Other references remain plain text. Publisher content is not independently verified.
- No API keys or passwords are required. `.gitignore` excludes local environment files, dependencies, generated builds, logs, and temporary test output.
- Never place secrets in a frontend bundle, including Vite environment variables. An example environment file must contain placeholders only.

## Learning and presentation material

- [Arabic code walkthrough](docs/CODE_WALKTHROUGH.md)
- [10-minute presentation guide](docs/PRESENTATION_GUIDE.md)
- [Discussion questions and answers](docs/DISCUSSION_QUESTIONS.md)

## Real interface screenshots

These are real Chrome captures from UI verification, not generated mockups. The overview shows the genuine empty workspace before scanning. Small wording changes after capture may differ from the current interface.

![DependencyGuard welcome screen](docs/screenshots/login.png)

![DependencyGuard empty dashboard](docs/screenshots/overview.png)

## GitHub submission preparation

Use one repository at the parent `DependencyGuard` directory, with this project under `assignment1/`. At preparation time, no Git repository was found in this project or its ancestor hierarchy. Git initialization, commits, remote creation, and pushing have **not** been performed.

After approval, replace the team placeholders and `OWNER` below. Use an empty GitHub repository URL that you have separately created or authorized. Run these commands from the parent directory; do not run `git init` inside `assignment1`.

```bash
cd /Users/Apple/Desktop/DependencyGuard
# Recheck before initializing; if this now finds a repository, inspect it first.
git rev-parse --show-toplevel
# Only if the preceding check confirms there is no existing repository:
git init -b main
git add assignment1
git status --short
git diff --cached --stat
git diff --cached --check
# Review staged contents and confirm no secrets or missing team details before committing.
git commit -m "Prepare DependencyGuard university submission"
git remote add origin https://github.com/OWNER/DependencyGuard.git
git push -u origin main
```

The first `rev-parse` command is expected to fail when no repository exists. Stop and inspect if it succeeds unexpectedly. If the remote already contains commits, do not force-push; reconcile that history separately.

Submission checklist:

- [ ] Replace required team name/ID placeholders; remove the optional row if unused.
- [ ] Review the course, semester, and assignment metadata.
- [ ] Run `npm ci`, `npm test`, and `npm run build` from `assignment1` in the submission environment.
- [ ] Check a live scan and the API Inspector before the presentation.
- [ ] Include README, docs, source, tests, `.gitignore`, `index.html`, and both package manifests.
- [ ] Exclude dependencies, builds, local environment files, logs, and temporary verification output.
- [ ] Inspect staged content and screenshots for private information.
- [ ] Keep exactly one repository at the intended parent directory.
- [ ] Commit/push only after approval, then verify the remote `assignment1/` layout.
