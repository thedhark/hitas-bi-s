const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const testDataDir = path.join(root, '.tmp', 'playwright-data');
const children = [];

fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });

function start(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...options.env,
    },
  });

  children.push(child);
  child.on('exit', (code, signal) => {
    if (!shuttingDown && code !== 0) {
      console.error(`${command} exited with ${signal || code}`);
      shutdown(code || 1);
    }
  });
}

let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('exit', () => {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
});

const backendPort = process.env.HITAS_BACKEND_PORT || '4100';
const frontendPort = process.env.HITAS_FRONTEND_PORT || '3100';
const backendTarget = process.env.VITE_BACKEND_PROXY_TARGET || `http://127.0.0.1:${backendPort}`;

start(process.execPath, [path.join(root, 'backend', 'server.js')], {
  env: {
    HITAS_BACKEND_PORT: backendPort,
    HITAS_DATA_DIR: process.env.HITAS_DATA_DIR || testDataDir,
    HITAS_ALLOW_STATE_IMPORT: process.env.HITAS_ALLOW_STATE_IMPORT || 'true',
  },
});
start(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', frontendPort], {
  env: { VITE_BACKEND_PROXY_TARGET: backendTarget },
});
