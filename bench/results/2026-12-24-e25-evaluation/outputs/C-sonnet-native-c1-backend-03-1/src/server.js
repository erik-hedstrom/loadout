import { createServer } from 'node:http';
import { createApp } from './app.js';
import { createPool } from './db.js';

const db = await createPool();
createServer(createApp({ db })).listen(process.env.PORT ?? 3000);
