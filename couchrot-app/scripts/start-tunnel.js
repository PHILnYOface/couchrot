#!/usr/bin/env node
// Wrapper around `expo start --tunnel` that keeps EXPO_PUBLIC_INVITE_URL in
// .env.local in sync with the active ngrok tunnel URL. The tunnel URL
// rotates on every fresh start, and Expo bakes EXPO_PUBLIC_* vars into the
// bundle at build time — without this script the in-app "Invite a friend"
// button points at whichever URL was current the last time someone
// remembered to update the env file.
//
// Flow:
//   1. Spawn `npx expo start --tunnel` with inherited stdio so the user
//      sees the QR code and dev menu output as usual.
//   2. Poll ngrok's local API at http://localhost:4040 until the tunnel
//      shows up (typically ~3-5s after Metro starts).
//   3. Rewrite EXPO_PUBLIC_INVITE_URL in .env.local with the exp:// form
//      of the public_url. Done before any device connects, so the first
//      bundle Metro builds already has the right URL baked in.
//
// Usage: `npm run share`

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ENV_PATH = path.join(__dirname, '..', '.env.local');
const ENV_KEY = 'EXPO_PUBLIC_INVITE_URL';
const NGROK_API = 'http://localhost:4040/api/tunnels';
const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 90_000;

function log(msg) {
  console.log(`\x1b[36m[start-tunnel]\x1b[0m ${msg}`);
}

function warn(msg) {
  console.warn(`\x1b[33m[start-tunnel]\x1b[0m ${msg}`);
}

async function readTunnelUrl() {
  const res = await fetch(NGROK_API);
  if (!res.ok) return null;
  const data = await res.json();
  const httpsTunnel = data.tunnels?.find((t) => t.proto === 'https');
  return httpsTunnel?.public_url ?? null;
}

function rewriteEnv(httpsUrl) {
  const expUrl = httpsUrl.replace(/^https?:\/\//, 'exp://');
  let env = '';
  try {
    env = fs.readFileSync(ENV_PATH, 'utf8');
  } catch {
    warn(`${ENV_PATH} not found — not writing. Did you delete .env.local?`);
    return;
  }
  const re = new RegExp(`^${ENV_KEY}=.*$`, 'm');
  const next = re.test(env)
    ? env.replace(re, `${ENV_KEY}=${expUrl}`)
    : env.replace(/\n*$/, `\n${ENV_KEY}=${expUrl}\n`);
  if (next === env) {
    log(`${ENV_KEY} already up to date (${expUrl})`);
    return;
  }
  fs.writeFileSync(ENV_PATH, next);
  log(`updated .env.local → ${ENV_KEY}=${expUrl}`);
  log('reload the app on your phone (shake → Reload) to pick up the new URL.');
}

async function pollUntilReady() {
  const start = Date.now();
  while (Date.now() - start < POLL_TIMEOUT_MS) {
    try {
      const url = await readTunnelUrl();
      if (url) {
        rewriteEnv(url);
        return;
      }
    } catch {
      // ngrok API not up yet, keep polling
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  warn(
    `timed out after ${POLL_TIMEOUT_MS / 1000}s waiting for tunnel — env not updated.`,
  );
}

log('starting expo with --tunnel; will sync EXPO_PUBLIC_INVITE_URL once ready.');

const child = spawn('npx', ['expo', 'start', '--tunnel'], {
  stdio: 'inherit',
  shell: false,
});

pollUntilReady();

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
