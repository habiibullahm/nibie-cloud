/**
 * Gives the live free instances that exist today one shared trial end date, and marks their accounts as having used their
 * free trial (one trial per account).
 *
 *   DATABASE_URL=... pnpm tsx scripts/set-free-trial-end.ts <ISO 8601 time with zone>
 *   e.g. pnpm tsx scripts/set-free-trial-end.ts 2027-01-06T23:59:00+07:00
 *
 * Prints counts only. Safe to run again: instances that already have an end date are left alone. This is an operator
 * step of the go-live order in docs/setup.md ("Free trial"); the backend only enforces the end once FREE_TRIAL_DAYS is
 * above 0, so running this first changes nothing for customers.
 */
import { createPrisma } from '../src/db/client.js';
import { parseTrialEnd, setFreeTrialEnd } from '../src/modules/instances/free-trial-backfill.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}
const now = new Date();
let endsAt: Date;
try {
  endsAt = parseTrialEnd(process.argv[2], now);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const prisma = createPrisma(databaseUrl);
try {
  const { instances, tenants } = await setFreeTrialEnd(prisma, endsAt, now);
  console.log(`Trial end ${endsAt.toISOString()}: ${instances} instance(s) updated, ${tenants} account(s) marked.`);
} finally {
  await prisma.$disconnect();
}
