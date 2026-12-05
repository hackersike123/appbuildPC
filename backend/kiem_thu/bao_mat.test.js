const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const auth = require('../dich_vu/tai_khoan');

test('password hashes are salted scrypt records and verify safely', async () => {
  const password = 'correct horse battery staple';
  const firstHash = await auth.hashPassword(password);
  const secondHash = await auth.hashPassword(password);

  assert.match(firstHash, /^scrypt\$v1\$/);
  assert.notEqual(firstHash, secondHash);
  assert.deepEqual(await auth.verifyPassword(password, firstHash), {
    valid: true,
    needsRehash: false
  });
  assert.deepEqual(await auth.verifyPassword('wrong password', firstHash), {
    valid: false,
    needsRehash: false
  });
  assert.deepEqual(await auth.verifyPassword(password, 'invalid'), {
    valid: false,
    needsRehash: false
  });
});

test('legacy SHA-256 passwords verify and are flagged for rehash', async () => {
  const password = 'legacy account password';
  const legacyHash = crypto.createHash('sha256').update(password).digest('hex');

  assert.deepEqual(await auth.verifyPassword(password, legacyHash), {
    valid: true,
    needsRehash: true
  });
  assert.deepEqual(await auth.verifyPassword('wrong password', legacyHash), {
    valid: false,
    needsRehash: false
  });
});

test('production requires a non-placeholder JWT secret of at least 32 characters', () => {
  assert.throws(
    () => auth.assertJwtSecretConfigured({ NODE_ENV: 'production' }),
    /JWT_SECRET/
  );
  assert.throws(
    () => auth.assertJwtSecretConfigured({
      NODE_ENV: 'production',
      JWT_SECRET: 'pcbuild-local-development-secret-change-me'
    }),
    /JWT_SECRET/
  );
  assert.throws(
    () => auth.assertJwtSecretConfigured({
      NODE_ENV: 'production',
      JWT_SECRET: 'replace-with-a-long-random-secret'
    }),
    /JWT_SECRET/
  );
  assert.throws(
    () => auth.assertJwtSecretConfigured({
      NODE_ENV: 'production',
      JWT_SECRET: 'too-short'
    }),
    /JWT_SECRET/
  );
  assert.doesNotThrow(() => auth.assertJwtSecretConfigured({
    NODE_ENV: 'production',
    JWT_SECRET: 'a-valid-secret-with-at-least-32-characters'
  }));
  assert.doesNotThrow(() => auth.assertJwtSecretConfigured({ NODE_ENV: 'development' }));
});
