import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setupTestDatabase, resetTestDatabase, closeTestDatabase, testDatabaseEnabled } from '../test-support/db-helper.js';

await setupTestDatabase();
const { addAccount, getAccounts, linkGoogleAccount } = await import('../models/accounts.js');

test('Google sign-in links verified emails and rejects a different linked identity', { skip: !testDatabaseEnabled }, async () => {
  await resetTestDatabase();
  const email = `google-${randomUUID()}@example.test`;
  const account = { email, name: 'Existing User', salt: 'salt', hash: 'a'.repeat(128) };
  await addAccount(account);
  const linked = await linkGoogleAccount({ sub: 'google-subject-1', email, name: 'Google Name' });
  assert.equal(linked.name, account.name);
  assert.equal(linked.googleSub, 'google-subject-1');
  await assert.rejects(linkGoogleAccount({ sub: 'google-subject-2', email, name: 'Other User' }), { status: 409 });
  const googleOnly = await linkGoogleAccount({ sub: 'google-subject-3', email: `new-${email}`, name: 'New User' });
  assert.ok(googleOnly.salt);
  assert.equal((await getAccounts()).length, 2);
});

test.after(async () => { await closeTestDatabase(); });
