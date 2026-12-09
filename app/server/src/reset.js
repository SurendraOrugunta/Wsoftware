// npm run reset  -> restores the seed state (server may keep running; it reuses the DB file)
import { resetDatabase } from './seed.js';
import { closeDb } from './db.js';
const r = resetDatabase();
closeDb();
console.log('Helio ServiceDesk database reset:', JSON.stringify(r));
