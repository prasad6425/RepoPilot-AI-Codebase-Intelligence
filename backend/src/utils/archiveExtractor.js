const AdmZip = require('adm-zip');
const path   = require('path');

// ─── Limits ───────────────────────────────────────────────────────────────────

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024; // 100 MB compressed
const MAX_FILE_BYTES    = 512 * 1024;         // 512 KB per individual file
const MAX_FILES         = 2000;
const MAX_EXPANSION_RATIO = 50;

// ─── Exclusion rules ──────────────────────────────────────────────────────────

const EXCLUDED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt',
  'venv', '.venv', 'env', '__pycache__', '.pytest_cache', '.mypy_cache',
  'coverage', '.nyc_output', '.cache', 'vendor', 'bower_components',
  'target', 'bin', 'obj',
]);

// Unix/Windows system root directories — a ZIP entry whose first segment is
// one of these almost certainly originated from a path-traversal attack
// (e.g. ../../../etc/passwd → AdmZip normalises to etc/passwd).
const SYSTEM_ROOT_DIRS = new Set([
  'etc', 'usr', 'var', 'proc', 'sys', 'dev', 'root', 'home',
  'tmp', 'boot', 'lib', 'lib64', 'sbin', 'run', 'mnt', 'media',
  'Windows', 'System32', 'Program Files', 'Users',
]);

const EXCLUDED_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.lib',
  '.zip', '.tar', '.gz', '.tgz', '.rar', '.7z',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp', '.bmp',
  '.mp4', '.mp3', '.wav', '.mov', '.avi',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.pdf', '.map',
  '.lock',
]);

const EXCLUDED_FILENAMES = new Set([
  '.env', '.env.local', '.env.production', '.env.development',
  '.env.staging', '.env.test',
  'id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa',
  '.pem', '.key', '.p12', '.pfx', '.jks',
  'credentials', 'secrets.json', 'secrets.yaml', 'secrets.yml',
  'service-account.json',
]);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function shouldExcludePath(normalizedPath) {
  if (require('./sourceSafety').sensitivePath(normalizedPath) || /^[a-z]:/i.test(normalizedPath)) return true;
  const parts = normalizedPath.split('/');

  for (const part of parts.slice(0, -1)) {
    if (EXCLUDED_DIRS.has(part) || part.startsWith('.')) return true;
  }

  const filename = parts[parts.length - 1];
  const ext      = path.extname(filename).toLowerCase();
  const base     = path.basename(filename).toLowerCase();

  if (EXCLUDED_FILENAMES.has(base))   return true;
  if (EXCLUDED_EXTENSIONS.has(ext))   return true;
  if (/\.min\.(js|css)$/.test(base))  return true;
  if (base.endsWith('.map'))           return true;

  return false;
}

function detectLanguage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.js', '.jsx', '.mjs', '.cjs'].includes(ext)) return 'javascript';
  if (['.py', '.pyw'].includes(ext))                  return 'python';
  return 'unknown';
}

/**
 * Parse raw filenames from BOTH the ZIP local file headers AND central directory.
 *
 * AdmZip normalises entry names (strips leading "../") before exposing them,
 * which would allow a crafted ZIP to bypass our traversal check.  We parse
 * both structures ourselves to get the unmodified byte strings.
 *
 * Local file header signature: 0x04034b50, filename length at offset 26, filename at offset 30.
 * Central directory signature: 0x02014b50, filename length at offset 28, filename at offset 46.
 *
 * @param {Buffer} buf  Raw ZIP buffer
 * @returns {Set<string>}  Raw filename strings as stored in the archive
 */
function parseRawEntryNames(buf) {
  const names = new Set();

  // ── Local file headers ────────────────────────────────────────────────────
  const LFH_SIG = 0x04034b50;
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) === LFH_SIG) {
      const filenameLen = buf.readUInt16LE(offset + 26);
      const extraLen    = buf.readUInt16LE(offset + 28);
      if (offset + 30 + filenameLen <= buf.length) {
        const rawFilename = buf.slice(offset + 30, offset + 30 + filenameLen).toString('utf8');
        names.add(rawFilename);
      }
      // Skip past this header + filename + extra + data (we don't know compressed size easily,
      // so just advance past the header and filename for name collection purposes)
      offset += 30 + filenameLen + extraLen;
    } else {
      offset++;
    }
  }

  // ── Central directory ─────────────────────────────────────────────────────
  const CD_SIG = 0x02014b50;
  offset = 0;
  while (offset + 46 <= buf.length) {
    if (buf.readUInt32LE(offset) !== CD_SIG) {
      offset++;
      continue;
    }
    const filenameLen = buf.readUInt16LE(offset + 28);
    const extraLen    = buf.readUInt16LE(offset + 30);
    const commentLen  = buf.readUInt16LE(offset + 32);

    if (offset + 46 + filenameLen > buf.length) break;

    const rawFilename = buf.slice(offset + 46, offset + 46 + filenameLen).toString('utf8');
    names.add(rawFilename);

    offset += 46 + filenameLen + extraLen + commentLen;
  }

  return names;
}

/**
 * Returns true if the raw filename contains path traversal sequences.
 * Checks both forward-slash and backslash variants.
 */
function hasTraversal(rawName) {
  // Normalise separators then check for .. segments
  const unified = rawName.replace(/\\/g, '/');
  // Starts with absolute path
  if (unified.startsWith('/')) return true;
  // Contains .. as a path segment
  const segments = unified.split('/');
  return segments.includes('..');
}

// ─── Core extractor ───────────────────────────────────────────────────────────

/**
 * Extracts safe text files from an in-memory ZIP buffer.
 *
 * Security guarantees:
 *  - Path traversal / ZIP Slip: raw central-directory filenames are parsed
 *    directly from the ZIP binary before AdmZip can normalise them.
 *    Any entry containing ".." or an absolute path is rejected.
 *  - Archive bomb: total uncompressed size is tracked against a floor-adjusted
 *    expansion ratio.
 *  - Binary detection: first 8 KB of each entry is scanned for null bytes.
 *  - Per-file and total-file count limits are enforced.
 */
function extractFiles(archiveBuffer, { stripTopLevel = false, strict = false } = {}) {
  // ── Parse raw entry names for traversal detection ─────────────────────────
  const rawEntryNames = parseRawEntryNames(archiveBuffer);

  // ── Archive-bomb pre-check ────────────────────────────────────────────────
  const zip     = new AdmZip(archiveBuffer);
  const entries = zip.getEntries();

  const declaredUncompressed = entries.reduce(
    (sum, e) => sum + (e.header.size || 0), 0
  );
  // Floor at 1 MB so tiny ZIPs with large-ish files aren't falsely rejected.
  const expansionBase = Math.max(archiveBuffer.length, 1024 * 1024);
  if (declaredUncompressed > expansionBase * MAX_EXPANSION_RATIO) {
    throw new Error(
      `Archive rejected: declared uncompressed size exceeds the ${MAX_EXPANSION_RATIO}× expansion limit`
    );
  }

  // ── Optional top-level prefix strip ──────────────────────────────────────
  let prefix = '';
  if (stripTopLevel && entries.length > 0) {
    const firstSegment = entries[0].entryName.split('/')[0];
    const allShare = entries.every((e) =>
      e.entryName.startsWith(firstSegment + '/')
    );
    if (allShare) prefix = firstSegment + '/';
  }

  const files = [];
  let totalUncompressedRead = 0;

  for (const entry of entries) {
    if (entry.isDirectory) continue;

    // ── Path traversal / ZIP Slip guard ──────────────────────────────────
    const entryNameNorm = entry.entryName.replace(/\\/g, '/');

    // 1. Check raw central-directory names for traversal sequences.
    //    AdmZip normalises entry names on write (strips leading "../"), so the
    //    raw bytes may already contain the normalised path.  We therefore also
    //    block entries whose first path segment is a known system root directory
    //    — the only reliable signal left after normalisation.
    if (rawEntryNames.size > 0) {
      const hasTraversalEntry = [...rawEntryNames].some((r) => {
        if (!hasTraversal(r)) return false;
        const unified = r.replace(/\\/g, '/');
        const segments = unified.split('/').filter((s) => s !== '' && s !== '.');
        const resolved = [];
        for (const seg of segments) {
          if (seg === '..') { resolved.pop(); } else { resolved.push(seg); }
        }
        const normalised = resolved.join('/');
        return normalised === entryNameNorm || normalised === entryNameNorm.replace(/^\.\//, '');
      });
      if (hasTraversalEntry) continue;
    }

    // 2. Block entries whose first segment is a known system root directory.
    //    AdmZip strips leading "../" on write, turning "../../../etc/passwd"
    //    into "etc/passwd" — the traversal is gone from the bytes but the
    //    resulting path is still dangerous.
    const firstSegment = entryNameNorm.split('/')[0];
    if (SYSTEM_ROOT_DIRS.has(firstSegment)) continue;

    // 3. Also check the AdmZip-normalised name as a second layer.
    const normalized = path.posix.normalize(entryNameNorm);
    if (normalized.startsWith('/') || normalized.startsWith('..')) continue;
    if (normalized.split('/').includes('..'))                       continue;

    // Strip optional prefix
    const stripped = prefix ? normalized.slice(prefix.length) : normalized;
    if (!stripped) continue;

    // ── Exclusion filters ─────────────────────────────────────────────────
    if (shouldExcludePath(stripped)) continue;

    // ── Per-file size guard ───────────────────────────────────────────────
    if (entry.header.size > MAX_FILE_BYTES) continue;

    // ── File count guard ──────────────────────────────────────────────────
    if (files.length >= MAX_FILES) {
      if (strict) throw Error('Archive exceeds file count limit')
      break
    }

    // ── Read and validate content ─────────────────────────────────────────
    let content;
    try {
      const raw = entry.getData();

      totalUncompressedRead += raw.length;
      const runtimeBase = Math.max(archiveBuffer.length, 1024 * 1024);
      if (totalUncompressedRead > runtimeBase * MAX_EXPANSION_RATIO) {
        throw new Error(
          `Archive rejected: actual uncompressed size exceeds the ${MAX_EXPANSION_RATIO}× expansion limit`
        );
      }

      // Binary detection via null-byte scan on first 8 KB
      if (raw.slice(0, 8192).includes(0x00)) continue;

      content = raw.toString('utf8');
    } catch (err) {
      if (strict || err.message.includes('expansion limit')) throw err;
      continue;
    }

    files.push({
      filePath: stripped,
      content,
      size:     entry.header.size,
      language: detectLanguage(stripped),
    });
  }

  return files;
}

module.exports = {
  extractFiles,
  shouldExcludePath,
  detectLanguage,
  MAX_ARCHIVE_BYTES,
  MAX_FILE_BYTES,
  MAX_FILES,
};
