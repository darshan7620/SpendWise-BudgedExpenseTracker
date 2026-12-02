#!/usr/bin/env node
'use strict';

/**
 * SpendWise one-command development startup.
 *
 * Uses only Node.js built-in modules. It validates the local environment,
 * checks prerequisite tools, verifies MySQL connectivity, creates the
 * application database when missing (never dropping or truncating anything),
 * starts the Spring Boot backend, waits for it to become ready, then starts
 * the Vite frontend. Output from both services is shown in the terminal with
 * [backend] / [frontend] prefixes. Ctrl+C terminates both process trees.
 */

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const readline = require('node:readline');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT, 'backend-spendWise');
const FRONTEND_DIR = path.join(ROOT, 'frontend');
const ENV_FILE = path.join(ROOT, '.env');
const ENV_EXAMPLE = path.join(ROOT, '.env.example');
const BACKEND_PORT = 8080;
const FRONTEND_PORT = 5173;
const READINESS_TIMEOUT_MS = 180000;
const FRONTEND_TIMEOUT_MS = 90000;

const IS_WINDOWS = process.platform === 'win32';
const secrets = new Set();
const children = [];
let shuttingDown = false;

/* ------------------------------------------------------------------ logging */

function sanitize(text) {
  let result = String(text == null ? '' : text);
  for (const secret of secrets) {
    if (secret) result = result.split(secret).join('***');
  }
  return result;
}

function step(message) {
  console.log(`\n[startup] ${sanitize(message)}`);
}

function info(message) {
  console.log(`[info]   ${sanitize(message)}`);
}

function warn(message) {
  console.warn(`[warn]   ${sanitize(message)}`);
}

function error(message) {
  console.error(`[error]  ${sanitize(message)}`);
}

function fatal(message) {
  error(message);
  console.error('[error]  Startup aborted. No application processes were started by this run.');
  process.exitCode = 1;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------- env handling */

function parseEnvFile(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;

  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice(7) : line;
    const separator = normalized.indexOf('=');
    if (separator < 1) continue;

    const key = normalized.slice(0, separator).trim();
    let value = normalized.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function readConfig() {
  const fileValues = parseEnvFile(ENV_FILE);
  for (const [key, value] of Object.entries(fileValues)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  const config = {
    dbHost: process.env.DB_HOST || 'localhost',
    dbPort: Number(process.env.DB_PORT || 3306),
    dbName: process.env.DB_NAME || 'spendwise_db',
    dbUser: process.env.DB_USERNAME,
    dbPassword: process.env.DB_PASSWORD,
    corsOrigins: process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:3000',
    profile: process.env.SPRING_PROFILES_ACTIVE || 'dev',
    apiBaseUrl: process.env.VITE_API_BASE_URL || `http://localhost:${BACKEND_PORT}/api/v1`,
  };

  if (config.dbPassword) secrets.add(config.dbPassword);

  return config;
}

function validateConfig(config) {
  const missing = [];
  if (!config.dbUser) missing.push('DB_USERNAME');
  if (config.dbPassword === undefined) missing.push('DB_PASSWORD');

  if (missing.length > 0) {
    const example = fs.existsSync(ENV_EXAMPLE) ? '.env.example' : 'the README';
    fatal(`Missing required configuration: ${missing.join(', ')}. Copy ${example} to .env and fill in your local values (the .env file is git-ignored).`);
    return false;
  }

  if (!/^[A-Za-z0-9_]+$/.test(config.dbName)) {
    fatal(`DB_NAME contains unsupported characters: ${config.dbName}. Use letters, digits and underscores only.`);
    return false;
  }
  if (!Number.isInteger(config.dbPort) || config.dbPort < 1 || config.dbPort > 65535) {
    fatal(`DB_PORT is invalid: ${config.dbPort}. Expected a port number between 1 and 65535.`);
    return false;
  }
  if (config.dbPassword === '') {
    warn('DB_PASSWORD is empty. If MySQL rejects the login, set the correct password in .env.');
  }
  return true;
}

/* --------------------------------------------------------- prerequisite checks */

function runCapture(command, args, options = {}) {
  try {
    return spawnSync(command, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 30000,
      ...options,
    });
  } catch (err) {
    return { status: 1, stdout: '', stderr: err.message, error: err };
  }
}

function checkTool(name, versionArgs) {
  const result = runCapture(name, versionArgs);
  if (result.error || result.status !== 0) {
    fatal(`${name} is not available on PATH. Install it or add it to PATH, then rerun npm run dev:all.`);
    return null;
  }
  return (result.stdout || result.stderr || '').split(/\r?\n/).find(Boolean) || name;
}

function findOnPath(name) {
  const lookup = runCapture(IS_WINDOWS ? 'where.exe' : 'which', [name]);
  if (lookup.error || lookup.status !== 0) return null;
  const first = (lookup.stdout || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  return first && fs.existsSync(first) ? first : null;
}

function resolveMaven() {
  for (const name of (IS_WINDOWS ? ['mvn.cmd', 'mvn.bat', 'mvn'] : ['mvn'])) {
    const found = findOnPath(name);
    if (!found) continue;
    // .cmd files cannot be spawned directly by Node on Windows; startProcess()
    // wraps all Windows commands in cmd.exe, which handles them correctly.
    return { command: found, label: `system Maven (${found})` };
  }
  const wrapper = path.join(BACKEND_DIR, IS_WINDOWS ? 'mvnw.cmd' : 'mvnw');
  if (fs.existsSync(wrapper)) {
    return { command: wrapper, label: 'Maven wrapper' };
  }
  fatal('Maven is not installed and no Maven wrapper was found in backend-spendWise.');
  return null;
}

function checkPrerequisites(config) {
  step('Validating environment');
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < 20) {
    fatal(`Node.js 20+ is required (found ${process.versions.node}).`);
    return false;
  }
  info(`Node.js ${process.versions.node}, npm available`);

  const javaVersion = checkTool('java', ['-version']);
  if (!javaVersion) return false;
  info(`Java: ${javaVersion}`);

  const maven = resolveMaven();
  if (!maven) return false;
  info(`Maven: ${maven.label}`);

  if (!fs.existsSync(path.join(BACKEND_DIR, 'pom.xml'))) {
    fatal(`Backend project not found at ${BACKEND_DIR}.`);
    return false;
  }
  if (!fs.existsSync(path.join(FRONTEND_DIR, 'package.json'))) {
    fatal(`Frontend project not found at ${FRONTEND_DIR}.`);
    return false;
  }

  config.maven = maven;
  return true;
}

/* ------------------------------------------------------------- MySQL helpers */

function findMySqlCli() {
  const fromPath = runCapture(IS_WINDOWS ? 'where.exe' : 'which', ['mysql']);
  if (!fromPath.error && fromPath.status === 0) {
    const first = (fromPath.stdout || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  }

  const candidates = [];
  for (const base of ['C:\\Program Files\\MySQL', 'C:\\Program Files (x86)\\MySQL']) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      if (/^MySQL Server/i.test(entry)) {
        candidates.push(path.join(base, entry, 'bin', 'mysql.exe'));
      }
    }
  }
  candidates.push('C:\\xampp\\mysql\\bin\\mysql.exe');
  candidates.push('/usr/bin/mysql', '/usr/local/bin/mysql');
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function mysqlQuery(config, cli, args, sql) {
  const mysqlArgs = [
    '--host', config.dbHost,
    '--port', String(config.dbPort),
    '--protocol=TCP',
    '--user', config.dbUser,
    '--batch',
    '--skip-column-names',
    ...args,
    '-e', sql,
  ];
  const result = spawnSync(cli, mysqlArgs, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    env: { ...process.env, MYSQL_PWD: config.dbPassword },
  });
  if (result.error) throw new Error(result.error.message);
  if (result.status !== 0) {
    const message = sanitize((result.stderr || result.stdout || `mysql exited with code ${result.status}`).trim());
    const failure = new Error(message);
    failure.code = (message.match(/ERROR\s+(\d+)/) || [])[1];
    throw failure;
  }
  return (result.stdout || '').trim();
}

function describeMySqlError(err, config) {
  const message = sanitize(err.message);
  if (err.code === '1045' || /access denied/i.test(message)) {
    return `MySQL access denied for user '${config.dbUser || '<unset>'}'. Check DB_USERNAME and DB_PASSWORD in .env.`;
  }
  if (err.code === '2003' || /can't connect|unknown host|connection refused/i.test(message)) {
    return `Cannot connect to MySQL at ${config.dbHost}:${config.dbPort}. Verify the MySQL server/service is running (on Windows: service MySQL80) and that DB_HOST/DB_PORT are correct.`;
  }
  if (err.code === '1044' || /create database.*denied|privilege/i.test(message)) {
    return `The configured MySQL account lacks permission to create a database. Grant CREATE on *.* to '${config.dbUser || '<unset>'}', or create ${config.dbName || 'the database'} once manually.`;
  }
  return message;
}

function prepareDatabase(config) {
  step('Checking MySQL availability');
  const cli = findMySqlCli();
  if (!cli) {
    fatal('The MySQL command-line client (mysql.exe) was not found on PATH or in a standard MySQL Server installation directory. Add it to PATH to enable database initialization.');
    return false;
  }
  info(`Using MySQL client: ${cli}`);

  try {
    const version = mysqlQuery(config, cli, [], 'SELECT VERSION();');
    info(`MySQL server ${version || '(version not reported)'} reachable at ${config.dbHost}:${config.dbPort}`);
  } catch (err) {
    fatal(describeMySqlError(err, config));
    return false;
  }

  step(`Preparing database '${config.dbName}'`);
  const escapedName = config.dbName.replace(/'/g, "''");
  try {
    const existing = mysqlQuery(
      config,
      cli,
      [],
      `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${escapedName}';`,
    );
    if (existing) {
      info('Database already exists; preserving it and all existing data.');
      const charset = mysqlQuery(
        config,
        cli,
        [],
        `SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${escapedName}';`,
      );
      info(`Existing database character set: ${charset || 'unknown'}`);
    } else {
      mysqlQuery(
        config,
        cli,
        [],
        `CREATE DATABASE IF NOT EXISTS \`${config.dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
      );
      info('Database created (utf8mb4 / utf8mb4_unicode_ci).');
    }
  } catch (err) {
    fatal(describeMySqlError(err, config));
    return false;
  }

  info('Schema migrations are applied by Flyway when the backend starts (baseline-on-migrate preserves existing schemas).');
  info('Development seed data (predefined categories) is applied by the dev-profile seeder; existing records are never overwritten.');
  return true;
}

/* ------------------------------------------------------------- port checking */

function isPortOccupied(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(true));
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(false));
    });
  });
}

async function describePortOwner(port) {
  if (!IS_WINDOWS) return '';
  const result = runCapture('powershell.exe', [
    '-NoProfile',
    '-Command',
    `$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; "$($p.ProcessName) (PID $($c.OwningProcess))" }`,
  ]);
  return sanitize((result.stdout || '').trim());
}

async function checkPorts() {
  step('Checking application ports');
  for (const [port, service] of [[BACKEND_PORT, 'backend'], [FRONTEND_PORT, 'frontend']]) {
    if (!(await isPortOccupied(port))) {
      info(`Port ${port} is free for the ${service}.`);
      continue;
    }
    const owner = await describePortOwner(port);
    fatal(`Port ${port} is already in use${owner ? ` by ${owner}` : ''}. Stop that process or change its port before running npm run dev:all. This script will not terminate unrelated processes.`);
    return false;
  }
  return true;
}

/* --------------------------------------------------------------- child processes */

function shellCommand(command, args) {
  const parts = [command, ...args].map((part) => {
    const text = String(part);
    return /[\s&|<>^"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  });
  return parts.join(' ');
}

function startProcess(label, command, args, cwd, env, onUnexpectedExit) {
  const child = IS_WINDOWS
    ? spawn('cmd.exe', ['/d', '/s', '/c', shellCommand(command, args)], {
        cwd,
        env: { ...process.env, ...env },
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    : spawn(command, args, {
        cwd,
        env: { ...process.env, ...env },
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

  child._label = label;
  children.push(child);

  const attach = (stream, isError) => {
    readline.createInterface({ input: stream, crlfDelay: Infinity }).on('line', (line) => {
      const text = sanitize(line);
      if (isError) console.error(`[${label}] ${text}`);
      else console.log(`[${label}] ${text}`);
    });
  };
  attach(child.stdout, false);
  attach(child.stderr, true);

  child.on('error', (err) => {
    error(`Failed to start ${label}: ${sanitize(err.message)}`);
  });
  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      error(`${label} exited unexpectedly (code ${code ?? 'n/a'}, signal ${signal ?? 'n/a'}).`);
      onUnexpectedExit();
    }
  });
  return child;
}

function stopProcessTree(child) {
  if (!child || child.exitCode !== null) return;
  if (!IS_WINDOWS) {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
    return;
  }
  // /T terminates the whole console process tree (cmd -> java / npm -> node).
  const result = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0 && result.error === undefined) {
    const message = sanitize((result.stderr || result.stdout || '').trim());
    // Process may have exited between the check and taskkill; only warn on real failures.
    if (!/not found|not exist|no process is on the other end/i.test(message)) {
      warn(`Could not cleanly stop ${child._label}: ${message}`);
    }
  }
}

async function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  step('Stopping SpendWise services');
  for (const child of [...children].reverse()) stopProcessTree(child);
  await delay(250);
  process.exit(exitCode);
}

process.on('SIGINT', () => { void shutdown(0); });
process.on('SIGTERM', () => { void shutdown(0); });
process.on('SIGHUP', () => { void shutdown(0); });

/* ------------------------------------------------------------- readiness checks */

async function waitForHttp(url, accept, timeoutMs, label, child) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (shuttingDown) throw new Error('Startup was cancelled.');
    if (child && child.exitCode !== null) {
      throw new Error(`${label} stopped before becoming ready (exit code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (accept(response)) return response;
    } catch { /* service not up yet */ }
    await delay(1000);
  }
  throw new Error(`${label} did not become ready within ${Math.round(timeoutMs / 1000)} seconds. Check the ${label} log output above.`);
}

/* -------------------------------------------------------------- frontend deps */

function ensureFrontendDependencies() {
  const modules = path.join(FRONTEND_DIR, 'node_modules');
  const lockFile = path.join(FRONTEND_DIR, 'package-lock.json');
  if (fs.existsSync(modules) && fs.existsSync(path.join(modules, 'vite'))) {
    info('Frontend dependencies are already installed.');
    return true;
  }
  step('Installing frontend dependencies');
  const command = IS_WINDOWS ? 'npm.cmd' : 'npm';
  const args = fs.existsSync(lockFile)
    ? ['ci', '--no-audit', '--no-fund']
    : ['install', '--no-audit', '--no-fund'];
  const result = spawnSync(command, args, { cwd: FRONTEND_DIR, stdio: 'inherit', windowsHide: false });
  if (result.status !== 0) {
    fatal(`Frontend dependency installation failed (${args[0]} exited with code ${result.status}).`);
    return false;
  }
  return true;
}

function ensureFrontendEnv(config) {
  const frontendEnv = path.join(FRONTEND_DIR, '.env');
  if (!fs.existsSync(frontendEnv)) {
    fs.writeFileSync(frontendEnv, `VITE_API_BASE_URL=${config.apiBaseUrl}\n`, 'utf8');
    info(`Created frontend/.env with VITE_API_BASE_URL=${config.apiBaseUrl}`);
  }
}

/* ------------------------------------------------------------------- main flow */

async function main() {
  console.log('============================================================');
  console.log(' SpendWise - one-command development startup');
  console.log('============================================================');

  const config = readConfig();
  if (!fs.existsSync(ENV_FILE)) {
    warn(`.env not found; using configuration from the current shell. Copy .env.example to .env for local development.`);
  }
  if (!validateConfig(config)) return;
  if (!checkPrerequisites(config)) return;
  if (!prepareDatabase(config)) return;
  if (!(await checkPorts())) return;
  if (!ensureFrontendDependencies()) return;
  ensureFrontendEnv(config);

  step('Starting Spring Boot backend');
  const backendEnv = {
    SPRING_PROFILES_ACTIVE: config.profile,
    SPRING_DATASOURCE_URL: `jdbc:mysql://${config.dbHost}:${config.dbPort}/${config.dbName}`,
    SPRING_DATASOURCE_USERNAME: config.dbUser,
    SPRING_DATASOURCE_PASSWORD: config.dbPassword,
    DB_USERNAME: config.dbUser,
    DB_PASSWORD: config.dbPassword,
    CORS_ALLOWED_ORIGINS: config.corsOrigins,
  };
  const backend = startProcess(
    'backend',
    config.maven.command,
    ['-DskipTests', 'spring-boot:run'],
    BACKEND_DIR,
    backendEnv,
    () => { void shutdown(1); },
  );

  step('Waiting for backend readiness');
  try {
    await waitForHttp(
      `http://127.0.0.1:${BACKEND_PORT}/api/v1/categories`,
      (response) => response.ok,
      READINESS_TIMEOUT_MS,
      'Backend',
      backend,
    );
  } catch (err) {
    fatal(sanitize(err.message));
    await shutdown(1);
    return;
  }
  info(`Backend is ready: http://localhost:${BACKEND_PORT}/api/v1`);

  step('Starting React/Vite frontend');
  const frontendEnv = { VITE_API_BASE_URL: config.apiBaseUrl };
  startProcess(
    'frontend',
    IS_WINDOWS ? 'npm.cmd' : 'npm',
    ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(FRONTEND_PORT)],
    FRONTEND_DIR,
    frontendEnv,
    () => { void shutdown(1); },
  );

  step('Waiting for frontend readiness');
  try {
    await waitForHttp(
      `http://127.0.0.1:${FRONTEND_PORT}/`,
      (response) => response.ok,
      FRONTEND_TIMEOUT_MS,
      'Frontend',
    );
  } catch (err) {
    fatal(sanitize(err.message));
    await shutdown(1);
    return;
  }

  console.log('\n============================================================');
  console.log(' SpendWise is running');
  console.log(` Frontend:  http://localhost:${FRONTEND_PORT}`);
  console.log(` Backend:   http://localhost:${BACKEND_PORT}/api/v1`);
  console.log(` Profile:   ${config.profile}`);
  console.log(' Swagger:   not configured in this project');
  console.log(' Press Ctrl+C to stop both services cleanly.');
  console.log('============================================================');
}

main().catch(async (err) => {
  fatal(sanitize(err && err.stack ? err.stack : err));
  await shutdown(1);
});
