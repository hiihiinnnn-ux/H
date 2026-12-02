import { Database, one } from '@darb/database';
import { email } from '@darb/shared';

const address = email.parse(process.argv[2]);
const db = new Database();
try {
  await db.transaction(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('darb_bootstrap_admin'))");
    if (await one(tx, "SELECT 1 FROM platform_grants WHERE role='super_admin'")) throw new Error('A super administrator already exists');
    const account = await one<{ id: string }>(tx, `SELECT id FROM accounts WHERE email=$1 AND email_verified_at IS NOT NULL
      AND mfa_secret IS NOT NULL AND suspended_at IS NULL FOR UPDATE`, [address]);
    if (!account) throw new Error('The intended account must verify its email and enroll in MFA first');
    await tx.query("INSERT INTO platform_grants VALUES ($1,'super_admin')", [account.id]);
    await tx.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [account.id]);
    await tx.query("INSERT INTO audit_logs (actor_id,action,resource_id,reason) VALUES ($1,'bootstrap_super_admin',$1,'operator maintenance command')", [account.id]);
  });
  console.log('Super administrator provisioned; a new MFA login is required.');
} finally { await db.close(); }
