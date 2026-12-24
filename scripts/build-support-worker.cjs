const { loadEnvConfig } = require('@next/env');
const { buildSync } = require('esbuild');

loadEnvConfig(process.cwd(), process.argv.includes('--dev'));
const settings = ['API_KEY', 'APP_ID', 'MESSAGING_SENDER_ID', 'PROJECT_ID', 'VAPID_KEY'];
const define = {};
for (const name of settings) {
  const key = 'NEXT_PUBLIC_FIREBASE_' + name;
  define['process.env.' + key] = JSON.stringify(process.env[key] || '');
}

buildSync({
  entryPoints: ['scripts/firebase-messaging-sw.js'],
  outfile: 'public/firebase-messaging-sw.js',
  platform: 'browser', format: 'iife', bundle: true, minify: true,
  target: 'es2020', define
});
