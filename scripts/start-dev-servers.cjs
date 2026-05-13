const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const children = [];
let shuttingDown = false;

function start(label, command, args, options = {}) {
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
      console.error(`${label} exited with ${signal || code}`);
      shutdown(code || 1);
    }
  });
}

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

const backendPort = process.env.HITAS_BACKEND_PORT || '4000';
const frontendPort = process.env.HITAS_FRONTEND_PORT || '3000';
const backendTarget = process.env.VITE_BACKEND_PROXY_TARGET || `http://127.0.0.1:${backendPort}`;

start('backend', process.execPath, [path.join(root, 'backend', 'server.js')], {
  env: { HITAS_BACKEND_PORT: backendPort },
});

start('frontend', process.execPath, [viteBin, '--host', '127.0.0.1', '--port', frontendPort], {
  env: { VITE_BACKEND_PROXY_TARGET: backendTarget },
});
