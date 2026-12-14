// Runs server and client together without extra dependencies.
import { spawn } from 'node:child_process';

const procs = ['dev:server', 'dev:client'].map((s) =>
  spawn(`npm run ${s}`, { stdio: 'inherit', shell: true }));
const stop = () => { procs.forEach((p) => p.kill()); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
