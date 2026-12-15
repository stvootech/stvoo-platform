import { parentPort } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

parentPort.on('message', ({ id, action, password, hash }) => {
  try {
    if (!['compare', 'hash'].includes(action)) throw new Error('Unsupported password operation.');
    parentPort.postMessage({ id, result: action === 'compare' ? bcrypt.compareSync(password, hash) : bcrypt.hashSync(password, 12) });
  } catch { parentPort.postMessage({ id, failed: true }); }
});
