import { createServer } from 'node:http';
import pg from 'pg';
import { createApp } from './server.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
createServer(createApp(pool)).listen(process.env.PORT ?? 3000);
