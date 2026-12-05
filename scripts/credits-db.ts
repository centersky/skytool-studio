import { config } from 'dotenv';
import { createCreditPool, migrateCredits } from '../server/credits/database.ts';
config({ path: ['.env.local', '.env'], quiet: true });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const pool = createCreditPool(process.env.DATABASE_URL);
try { await migrateCredits(pool); console.log('Studio Credits schema and feature registry are up to date.'); }
finally { await pool.end(); }
