const { spawn } = require('child_process');
const path = require('path');
const BaseParser = require('./parserInterface');

const WORKER_PATH = path.join(__dirname, 'pythonWorker.py');
const TIMEOUT_MS = 10_000;

class PythonParser extends BaseParser {
  get language() {
    return 'python';
  }

  async parse(filePath, source) {
    return new Promise((resolve) => {
      const child = spawn('python', ['-I','-X','utf8',WORKER_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });

      let stdout = '';
      let stderr = '';
      let settled = false;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        child.kill();
        finish(this._err(filePath, 'Python worker timed out'));
      }, TIMEOUT_MS);

      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });

      child.on('close', () => {
        try {
          finish(JSON.parse(stdout.trim()));
        } catch {
          finish(this._err(filePath, `Worker output parse failed: ${stderr || stdout}`));
        }
      });

      child.on('error', (err) => {
        finish(this._err(filePath, `Failed to spawn Python worker: ${err.message}`));
      });

      child.stdin.on('error', () => finish(this._err(filePath, 'Worker input failed')));
      child.stdin.write(JSON.stringify({ source, filePath }));
      child.stdin.end();
    });
  }
}

module.exports = new PythonParser();
