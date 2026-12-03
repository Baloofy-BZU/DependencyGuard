export const ECOSYSTEMS = ['npm', 'PyPI', 'Maven', 'Go', 'NuGet', 'crates.io']
export const MAX_FILE_BYTES = 2 * 1024 * 1024
export const MAX_BATCH_SIZE = 100

const npmName = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export function isExactNpmVersion(value) {
  if (typeof value !== 'string') return false
  const match = value.match(semver)
  return Boolean(match && (!match[4] || match[4].split('.').every((part) =>
    !/^\d+$/.test(part) || part === '0' || !part.startsWith('0')
  )))
}

export function validatePackage(input) {
  if (!isObject(input)) throw new Error('Enter a package name, ecosystem, and exact version.')
  const result = {}
  for (const field of ['name', 'ecosystem', 'version']) {
    const value = input[field]
    if (typeof value !== 'string' || !value.trim() || !value.isWellFormed()) {
      throw new Error(`${field} is required and must be valid text.`)
    }
    result[field] = value.trim()
  }
  if (!ECOSYSTEMS.includes(result.ecosystem)) throw new Error('Choose a supported ecosystem.')
  if (result.name.length > 300 || /[\s\x00-\x1f\x7f]/.test(result.name)) {
    throw new Error('Package names must be at most 300 characters and contain no whitespace or control characters.')
  }
  if (result.ecosystem === 'npm' && !npmName.test(result.name)) {
    throw new Error('Enter an npm package name, such as lodash or @scope/package.')
  }
  if (result.ecosystem === 'Maven' && !/^[\w.-]+:[\w.-]+$/.test(result.name)) {
    throw new Error('Maven names must use groupId:artifactId, such as org.apache.logging.log4j:log4j-core.')
  }
  const exact = result.ecosystem === 'npm' || result.ecosystem === 'crates.io'
    ? isExactNpmVersion(result.version)
    : /^v?\d[0-9A-Za-z._+!-]*$/.test(result.version)
  if (!exact || result.version.length > 200 || /(?:^|\.)[xX](?:\.|$)/.test(result.version)) {
    throw new Error('Enter one exact release version. Ranges, wildcards, tags, and dependency URLs are unsupported.')
  }
  return result
}

export function deduplicatePackages(packages) {
  const unique = new Map()
  for (const item of packages) {
    const pkg = validatePackage(item)
    const key = JSON.stringify([pkg.name, pkg.ecosystem, pkg.version])
    if (!unique.has(key)) unique.set(key, pkg)
  }
  return [...unique.values()]
}

function npmDependency(name, specifier) {
  if (typeof specifier !== 'string') throw new Error('Missing or invalid version.')
  const alias = specifier.match(/^npm:((?:@[^/]+\/)?[^@]+)@(.+)$/)
  if (alias) {
    name = alias[1]
    specifier = alias[2]
  }
  if (!isExactNpmVersion(specifier)) {
    throw new Error(`Unsupported version specification ${specifier}; an exact x.y.z version is required.`)
  }
  return validatePackage({ name, ecosystem: 'npm', version: specifier })
}

export function parseDependencyFile(text, filename) {
  if (!['package-lock.json', 'package.json'].includes(filename)) {
    throw new Error('Unsupported file format. Choose package-lock.json (v2/v3) or package.json. Yarn, pnpm, and other formats are not supported.')
  }
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_FILE_BYTES) {
    throw new Error('Dependency files must be no larger than 2 MiB.')
  }
  let data
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The dependency file is not valid JSON.')
  }
  if (!isObject(data)) throw new Error('The dependency file must contain a JSON object.')
  const found = []
  const skipped = []
  const add = (entry, name, version) => {
    try {
      found.push(npmDependency(name, version))
    } catch (error) {
      skipped.push({ entry, reason: error.message })
    }
  }

  if (filename === 'package-lock.json') {
    if (![2, 3].includes(data.lockfileVersion) || !isObject(data.packages)) {
      throw new Error('Only package-lock.json versions 2 and 3 with a packages object are supported. Version 1 is unsupported.')
    }
    for (const [path, entry] of Object.entries(data.packages)) {
      if (path === '') continue // The root project is not an installed dependency.
      const match = path.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/)
      if (!isObject(entry) || !match || entry.link) {
        skipped.push({ entry: path, reason: 'Local/workspace link or invalid package entry; no registry resolution to scan.' })
        continue
      }
      if (entry.resolved !== undefined && (typeof entry.resolved !== 'string' || !/^https?:\/\//.test(entry.resolved))) {
        skipped.push({ entry: path, reason: 'Git, local, or unsupported package source; registry identity cannot be confirmed.' })
        continue
      }
      // Aliases can have an installed directory name different from their real name.
      add(path, entry.name ?? match[1], entry.version)
    }
  } else {
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      if (data[field] !== undefined && !isObject(data[field])) {
        throw new Error(`${field} must be an object mapping package names to versions.`)
      }
    }
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      for (const [name, version] of Object.entries(data[field] ?? {})) {
        if (field === 'dependencies' && Object.hasOwn(data.optionalDependencies ?? {}, name)) {
          skipped.push({ entry: `${field}.${name}`, reason: 'Overridden by optionalDependencies.' })
          continue
        }
        add(`${field}.${name}`, name, version)
      }
    }
    for (const name of Object.keys(data.peerDependencies ?? {})) {
      skipped.push({ entry: `peerDependencies.${name}`, reason: 'Peer requirement, not an installed dependency resolution.' })
    }
  }

  const packages = deduplicatePackages(found)
  if (packages.length > MAX_BATCH_SIZE) {
    throw new Error(`This file contains ${packages.length} unique supported packages. The limit is ${MAX_BATCH_SIZE}; nothing was imported. Use a smaller dependency list.`)
  }
  return {
    packages,
    skipped,
    duplicates: found.length - packages.length,
    note: filename === 'package-lock.json'
      ? 'Resolved registry entries include direct, transitive, development, and optional dependencies. Platform-specific entries may not be installed on this machine.'
      : 'Exact declarations only; package.json does not prove which versions are installed and does not include transitive dependencies. Use a lockfile for resolved versions.',
  }
}
