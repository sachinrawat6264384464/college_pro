import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');

function waitForServer(url, timeoutMs = 45_000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error(`Timed out waiting for Next.js server at ${url}`));
        return;
      }
      setTimeout(check, 250);
    };

    check();
  });
}

function stopServerProcess(child) {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
    return;
  }
  child.kill('SIGTERM');
}

async function main() {
  const passthroughArgs = process.argv.slice(2);
  const playwrightBin = path.join(webRoot, 'node_modules', '@playwright', 'test', 'cli.js');

  if (process.env.E2E_BASE_URL) {
    const directRun = spawnSync(
      process.execPath,
      [playwrightBin, 'test', ...passthroughArgs],
      {
        cwd: webRoot,
        stdio: 'inherit',
        env: process.env,
      },
    );
    process.exit(directRun.status ?? 1);
  }

  const port = process.env.E2E_PORT ?? '3103';
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.join(webRoot, 'node_modules', 'next', 'dist', 'bin', 'next');

  const server = spawn(process.execPath, [nextBin, 'start', '-p', port], {
    cwd: webRoot,
    stdio: 'ignore',
    detached: false,
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  });

  try {
    await waitForServer(`${baseUrl}/login`);
    const result = spawnSync(
      process.execPath,
      [playwrightBin, 'test', ...passthroughArgs],
      {
        cwd: webRoot,
        stdio: 'inherit',
        env: {
          ...process.env,
          E2E_BASE_URL: baseUrl,
        },
      },
    );
    stopServerProcess(server);
    process.exit(result.status ?? 1);
  } catch (error) {
    stopServerProcess(server);
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

void main();
