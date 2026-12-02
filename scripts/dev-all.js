#!/usr/bin/env node
'use strict';

/**
 * SpendWise development startup.
 *
 * The application is now a browser-only React app: data lives in localStorage
 * and there is no backend, database, or Python service to start. This script
 * launches Vite on the stable development URL http://localhost:5173.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT, 'frontend');
const HOST = 'localhost';
const PORT = 5173;

// On Windows, .cmd shims such as npm.cmd must run through cmd.exe.
function npmInvocation(args) {
  if (process.platform === 'win32') {
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', ['npm', ...args].join(' ')],
    };
  }
  return { command: 'npm', args };
}

console.log('SpendWise uses browser localStorage; starting the Vite frontend only.');
console.log(`Expected URL: http://${HOST}:${PORT}`);

if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules', 'vite'))) {
  console.log('Frontend dependencies are missing; running npm install...');
  const installCall = npmInvocation(['install']);
  const install = spawnSync(installCall.command, installCall.args, {
    cwd: FRONTEND_DIR,
    stdio: 'inherit',
    env: process.env,
  });
  if (install.status !== 0) {
    console.error('Frontend dependency installation failed.');
    process.exit(install.status ?? 1);
  }
}

const startCall = npmInvocation([
  'run',
  'dev',
  '--',
  '--host',
  HOST,
  '--port',
  String(PORT),
  '--strictPort',
]);
const child = spawn(startCall.command, startCall.args, {
  cwd: FRONTEND_DIR,
  stdio: 'inherit',
  env: process.env,
});

let shuttingDown = false;

function stop(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nStopping SpendWise development server...');
  if (child && child.pid) {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else if (!child.killed) {
      child.kill(signal || 'SIGINT');
    }
  }
  setTimeout(() => process.exit(0), 300);
}

child.on('error', (error) => {
  console.error(`Could not start Vite: ${error.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (!shuttingDown) {
    if (signal) {
      console.error(`Vite stopped with signal ${signal}.`);
    } else if (code !== 0) {
      console.error(`Vite exited with code ${code}.`);
    }
    process.exit(code ?? 0);
  }
});

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
