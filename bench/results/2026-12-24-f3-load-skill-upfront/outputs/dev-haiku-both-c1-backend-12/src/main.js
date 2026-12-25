import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createEmailSender } from './email.js';
import { log } from './logger.js';
import { createResetService } from './resetService.js';
import { createAppServer } from './server.js';

const config = loadConfig(process.env); // fails fast on missing or unsafe config
const db = openDatabase(config.databasePath);
const service = createResetService({
  db,
  sender: createEmailSender(config), // throws until a provider adapter exists
  appBaseUrl: config.appBaseUrl,
  emailFrom: config.emailFrom,
  log,
});

createAppServer({ service, trustProxy: config.trustProxy }).listen(config.port, () => {
  log('server_started', { port: config.port });
});
