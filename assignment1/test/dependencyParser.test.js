import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ECOSYSTEMS, MAX_FILE_BYTES, MAX_BATCH_SIZE, isExactNpmVersion,
  validatePackage, deduplicatePackages, parseDependencyFile,
} from '../src/utils/dependencyParser.js'

// All dependency documents in this file are synthetic fixtures.
const parse = (data, filename = 'package-lock.json') => parseDependencyFile(JSON.stringify(data), filename)
const lodash = { name: 'lodash', ecosystem: 'npm', version: '4.17.15' }

for (const lockfileVersion of [2, 3]) {
  test(`lockfile v${lockfileVersion}: resolved, nested, scoped, aliased, duplicate, and local packages`, () => {
    const result = parse({ lockfileVersion, packages: {
      '': { name: 'root', version: '1.0.0' },
      'node_modules/lodash': { version: '4.17.15' },
      'node_modules/parent/node_modules/lodash': { version: '4.17.15' },
      'node_modules/other/node_modules/lodash': { version: '4.17.20' },
      'node_modules/@scope/tool': { version: '2.3.4' },
      'node_modules/renamed': { name: 'real-package', version: '1.2.3', resolved: 'https://registry.npmjs.org/real-package/-/real-package-1.2.3.tgz' },
      'node_modules/legacy-alias': { version: 'npm:@scope/real@1.2.3' },
      'node_modules/local': { link: true, resolved: '../local' },
      'packages/local': { name: 'local', version: '1.0.0' },
      'node_modules/git': { version: '1.0.0', resolved: 'git+https://example.com/repo.git' },
      'node_modules/file': { version: '1.0.0', resolved: 'file:../package.tgz' },
      'node_modules/no-version': {},
      'node_modules/invalid': null,
    }, dependencies: { lodash: { version: 'DO-NOT-READ-LEGACY-TREE' } } })
    assert.deepEqual(result.packages.map(({ name, version }) => [name, version]), [
      ['lodash', '4.17.15'], ['lodash', '4.17.20'], ['@scope/tool', '2.3.4'],
      ['real-package', '1.2.3'], ['@scope/real', '1.2.3'],
    ])
    assert.equal(result.duplicates, 1)
    assert.equal(result.skipped.length, 6)
    assert.ok(result.skipped.every((item) => item.entry && item.reason))
  })
}

test('package.json imports exact declarations, honors optional overrides, and explains ranges and peers', () => {
  const result = parse({
    dependencies: { lodash: '4.17.15', range: '^1.0.0', wildcard: '*', git: 'git+https://example.com/repo', renamed: 'npm:@scope/actual@1.2.3', overridden: '1.0.0' },
    devDependencies: { lodash: '4.17.15', prerelease: '1.2.3-rc.1+build.4' },
    optionalDependencies: { overridden: '~2.0.0' },
    peerDependencies: { peer: '1.0.0' },
  }, 'package.json')
  assert.deepEqual(result.packages.map((pkg) => pkg.name), ['lodash', '@scope/actual', 'prerelease'])
  assert.equal(result.duplicates, 1)
  assert.equal(result.skipped.length, 6)
  assert.match(result.note, /does not prove which versions are installed/)
  assert.ok(result.skipped.some((item) => /Overridden/.test(item.reason)))
})

test('npm exact-version detection rejects ranges, tags, URLs, partials, and malformed numeric versions', () => {
  for (const version of ['^1.2.3', '~1.2.3', '>=1.2.3', '1.x', '1.2', '*', 'latest', 'workspace:*', 'file:../a', '01.2.3', '1.2.3-01', '', null]) {
    assert.equal(isExactNpmVersion(version), false, String(version))
  }
  for (const version of ['0.0.0', '1.2.3', '1.2.3-beta.1', '1.2.3+build.04']) {
    assert.equal(isExactNpmVersion(version), true, version)
  }
})

test('all six ecosystems support representative exact versions', () => {
  const inputs = [lodash,
    { name: 'jinja2', ecosystem: 'PyPI', version: '2.4.1' },
    { name: 'org.apache.logging.log4j:log4j-core', ecosystem: 'Maven', version: '2.14.1' },
    { name: 'golang.org/x/text', ecosystem: 'Go', version: 'v0.3.0' },
    { name: 'Newtonsoft.Json', ecosystem: 'NuGet', version: '12.0.1' },
    { name: 'time', ecosystem: 'crates.io', version: '0.1.44' },
  ]
  assert.deepEqual(inputs.map((pkg) => validatePackage(pkg).ecosystem), ECOSYSTEMS)
  assert.equal(validatePackage({ ...lodash, name: ' lodash ' }).name, 'lodash')
})

test('manual validation rejects missing fields, unknown ecosystems, ranges, invalid Maven names, and malformed text', () => {
  for (const input of [null, {}, { ...lodash, name: '' }, { ...lodash, version: '^4.17.15' },
    { ...lodash, ecosystem: 'unknown' }, { ...lodash, version: 4 }, { ...lodash, name: '\uD800' },
    { ...lodash, name: 'bad name' }, { ...lodash, ecosystem: 'Maven', name: 'log4j' },
    { ...lodash, ecosystem: 'PyPI', version: '>=1.0' }, { ...lodash, ecosystem: 'NuGet', version: '1.x' }]) {
    assert.throws(() => validatePackage(input))
  }
})

test('deduplication uses name, ecosystem, and version without mutating input', () => {
  const input = Object.freeze([Object.freeze(lodash), lodash, { ...lodash, version: '4.17.20' }, { ...lodash, ecosystem: 'PyPI' }])
  assert.equal(deduplicatePackages(input).length, 3)
  assert.equal(input.length, 4)
})

test('unsupported files, old lockfiles, malformed JSON, and invalid document shapes fail clearly', () => {
  assert.throws(() => parseDependencyFile('{}', 'yarn.lock'), /Unsupported file format/)
  assert.throws(() => parseDependencyFile('{', 'package.json'), /not valid JSON/)
  assert.throws(() => parse(null), /JSON object/)
  assert.throws(() => parse({ lockfileVersion: 1, dependencies: {} }), /Version 1 is unsupported/)
  assert.throws(() => parse({ lockfileVersion: 3, packages: [] }), /packages object/)
  assert.throws(() => parse({ dependencies: [] }, 'package.json'), /dependencies must be an object/)
})

test('empty supported files yield an explicit empty package list and UTF-8 BOM is accepted', () => {
  assert.deepEqual(parse({ lockfileVersion: 3, packages: {} }).packages, [])
  assert.deepEqual(parseDependencyFile('\uFEFF{}', 'package.json').packages, [])
})

test('file size limit measures UTF-8 bytes, not just JavaScript characters', () => {
  assert.throws(() => parseDependencyFile(' '.repeat(MAX_FILE_BYTES + 1), 'package.json'), /2 MiB/)
  assert.throws(() => parseDependencyFile('é'.repeat(MAX_FILE_BYTES / 2 + 1), 'package.json'), /2 MiB/)
})

test('batch limit rejects the whole file instead of returning truncated results', () => {
  const packages = Object.fromEntries(Array.from({ length: MAX_BATCH_SIZE + 1 }, (_, index) => [
    `node_modules/package-${index}`, { version: '1.0.0' },
  ]))
  assert.throws(() => parse({ lockfileVersion: 3, packages }), /nothing was imported/)
  delete packages[`node_modules/package-${MAX_BATCH_SIZE}`]
  assert.equal(parse({ lockfileVersion: 3, packages }).packages.length, MAX_BATCH_SIZE)
})
