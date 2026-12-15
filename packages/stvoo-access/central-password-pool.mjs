import { Worker } from 'node:worker_threads';

// One lazy worker and a bounded queue keep central password hashing off the
// shared CRM event loop. Workers are part of this app, not background services.
export function createCentralPasswordPool({ queueLimit = 8, workerUrl = new URL('./central-password-worker.mjs', import.meta.url) } = {}) {
  let worker, active, closed = false, nextId = 0;
  const queue = [];
  const failure = () => Object.assign(new Error('Central password service unavailable.'), { status: 503 });
  function rejectAll(error) { if (active) active.reject(error); active = null; while (queue.length) queue.shift().reject(error); }
  function dispatch() {
    if (closed || active || !queue.length) return;
    if (!worker) {
      worker = new Worker(workerUrl);
      const current = worker;
      current.on('message', message => {
        if (current !== worker || !active || active.id !== message.id) return;
        const job = active; active = null;
        if (message.failed) job.reject(failure()); else job.resolve(message.result);
        if (!queue.length) current.unref();
        dispatch();
      });
      current.on('error', () => { if (worker === current) { worker = null; rejectAll(failure()); } });
      current.on('exit', () => { if (worker === current) { worker = null; rejectAll(failure()); } });
    }
    active = queue.shift(); worker.ref();
    worker.postMessage({ id: active.id, action: active.action, password: active.password, hash: active.hash });
  }
  function run(action, password, hash) {
    if (closed) return Promise.reject(failure());
    if (queue.length >= queueLimit) return Promise.reject(Object.assign(new Error('Sign-in is busy. Please try again shortly.'), { status: 429 }));
    return new Promise((resolve, reject) => { queue.push({ id: ++nextId, action, password, hash, resolve, reject }); dispatch(); });
  }
  return {
    compare: (password, hash) => run('compare', password, hash),
    hash: password => run('hash', password),
    async close() { closed = true; rejectAll(failure()); const current = worker; worker = null; if (current) await current.terminate(); }
  };
}
