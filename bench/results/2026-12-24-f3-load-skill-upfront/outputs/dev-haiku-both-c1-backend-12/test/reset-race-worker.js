// Worker used by the concurrency test. Each worker opens its own SQLite
// connection to the same file, so the write lock is contended across
// connections, as it would be across processes.
import { parentPort, workerData } from 'node:worker_threads';
import { openDatabase } from '../src/db.js';
import { createResetService } from '../src/resetService.js';

const { dbPath, token, password, ip, now, gate } = workerData;
const gateView = new Int32Array(gate); // [0] = ready count, [1] = go flag

const db = openDatabase(dbPath);
const service = createResetService({
  db,
  sender: { send: async () => {} },
  appBaseUrl: 'https://app.example.test',
  emailFrom: 'no-reply@example.test',
  now: () => now,
  log: () => {},
});

// Signal ready, then block until the main thread releases every worker at once.
Atomics.add(gateView, 0, 1);
Atomics.wait(gateView, 1, 0);

const result = await service.completePasswordReset({ token, newPassword: password, ip });
db.close();
parentPort.postMessage({ status: result.status });
