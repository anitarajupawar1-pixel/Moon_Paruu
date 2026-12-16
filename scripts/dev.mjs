import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const children = [
  spawn(process.execPath, ['--env-file=.env', path.join(root, 'server', 'index.mjs'), '--api-only', '--port=3001'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, ['--env-file=.env', viteBin, '--host', '0.0.0.0'], { cwd: root, stdio: 'inherit' }),
];
let shuttingDown = false;

function stop(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill('SIGTERM');
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on('error', (error) => {
    console.error('Could not start a development process:', error.message);
    stop(1);
  });
  child.on('exit', (code, signal) => {
    if (!shuttingDown) stop(code ?? (signal ? 1 : 0));
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
