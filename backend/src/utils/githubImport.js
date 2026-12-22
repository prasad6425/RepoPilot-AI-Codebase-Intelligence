const axios = require('axios');
const { extractFiles, MAX_ARCHIVE_BYTES } = require('./archiveExtractor');

const DOWNLOAD_TIMEOUT = 30_000; // 30 s

// ─── URL validation ───────────────────────────────────────────────────────────

// Accepts only: https://github.com/<owner>/<repo>
const GITHUB_URL_RE =
  /^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(\.git)?\/?$/;

function parseGithubUrl(rawUrl) {
  if (typeof rawUrl !== 'string') throw new Error('Invalid URL');

  const trimmed = rawUrl.trim();

  // Block internal network destinations (SSRF prevention)
  if (
    /localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\./i.test(trimmed)
  ) {
    throw new Error('Internal network URLs are not allowed');
  }

  const match = trimmed.match(GITHUB_URL_RE);
  if (!match) {
    throw new Error(
      'Invalid GitHub URL. Expected format: https://github.com/owner/repository'
    );
  }

  return { owner: match[1], repo: match[2] };
}

// ─── GitHub API helpers ───────────────────────────────────────────────────────

function githubApiClient() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return axios.create({
    baseURL: 'https://api.github.com', maxRedirects: 0,
    headers,
    timeout: DOWNLOAD_TIMEOUT,
  });
}

async function fetchRepoMetadata(owner, repo) {
  const client = githubApiClient();
  try {
    const { data } = await client.get(`/repos/${owner}/${repo}`);
    return {
      name:          data.name,
      description:   data.description || '',
      defaultBranch: data.default_branch,
      private:       data.private,
    };
  } catch (err) {
    if (err.response?.status === 404) {
      throw new Error(`Repository "${owner}/${repo}" not found or is private`);
    }
    if (err.response?.status === 403) {
      throw new Error(
        'GitHub API rate limit reached. Set GITHUB_TOKEN to increase limits.'
      );
    }
    throw new Error(`GitHub API error: ${err.message}`);
  }
}

async function downloadArchive(owner, repo, branch) {
  const url = `https://api.github.com/repos/${owner}/${repo}/zipball/${branch}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const response = await axios.get(url, {
    headers,
    responseType: 'arraybuffer',
    timeout: DOWNLOAD_TIMEOUT,
    maxContentLength: MAX_ARCHIVE_BYTES,
    maxRedirects: 5,
    beforeRedirect(options) {
      const allowed = ['github.com', 'codeload.github.com'];
      const host = new URL(options.href).hostname;
      if (options.protocol !== 'https:' || !allowed.includes(host)) {
        throw new Error(`Redirect to disallowed host: ${host}`);
      }
    },
  });

  const buffer = Buffer.from(response.data);
  if (buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error(
      `Repository archive exceeds the ${MAX_ARCHIVE_BYTES / 1024 / 1024} MB limit`
    );
  }

  return buffer;
}

// ─── Public API ───────────────────────────────────────────────────────────────

async function importFromGithub(rawUrl, strict = false) {
  const { owner, repo } = parseGithubUrl(rawUrl);

  const metadata = await fetchRepoMetadata(owner, repo);
  if (metadata.private) {
    throw new Error('Only public repositories are supported');
  }

  const archiveBuffer = await downloadArchive(owner, repo, metadata.defaultBranch);

  // GitHub archives always have a top-level "<owner>-<repo>-<sha>/" prefix
  const files = extractFiles(archiveBuffer, { stripTopLevel: true, strict });

  if (files.length === 0) {
    throw new Error('No supported source files found in this repository');
  }

  return { owner, repo, metadata, files };
}

module.exports = { importFromGithub };
