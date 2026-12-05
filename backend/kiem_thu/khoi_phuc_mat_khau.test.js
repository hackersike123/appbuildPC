const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const sqlModels = require('../kho_sql');
const auth = require('../dich_vu/tai_khoan');
const handlePublicRoutes = require('../duong_dan_api/cong_khai');

function createMockResponse() {
  return {
    statusCode: null,
    body: null,
    writableEnded: false,
    writeHead(status) {
      this.statusCode = status;
    },
    end(body) {
      this.body = body ? JSON.parse(body) : null;
      this.writableEnded = true;
    }
  };
}

function mockMethod(t, target, name, implementation) {
  const original = target[name];
  target[name] = implementation;
  t.after(() => {
    if (original === undefined) delete target[name];
    else target[name] = original;
  });
}

function context(path, body) {
  return {
    req: { headers: {} },
    res: createMockResponse(),
    method: 'POST',
    url: new URL(`http://localhost${path}`),
    parts: path.split('/').filter(Boolean),
    body,
    id: (prefix) => `${prefix}_test`
  };
}

test('forgot-password stores only a hashed token and sends the one-time link', async (t) => {
  const user = { id: 'user-test', name: 'Demo', email: 'demo@example.test' };
  let storedToken;
  let mailedToken;
  mockMethod(t, sqlModels, 'findUserByEmail', async () => user);
  mockMethod(t, sqlModels, 'savePasswordResetToken', async (record) => {
    storedToken = record;
  });
  mockMethod(t, auth, 'sendPasswordResetEmail', async (_user, token) => {
    mailedToken = token;
  });

  const request = context('/api/v1/auth/forgot-password', { email: user.email });
  await handlePublicRoutes(request);

  assert.equal(request.res.statusCode, 202);
  assert.equal(request.res.body.accepted, true);
  assert.ok(mailedToken);
  assert.equal(storedToken.userId, user.id);
  assert.equal(storedToken.tokenHash, auth.resetTokenHash(mailedToken));
  assert.notEqual(storedToken.tokenHash, mailedToken);
  assert.ok(storedToken.expiresAt > Date.now());
});

test('reset-password rejects missing, expired, and already-used tokens', async (t) => {
  let consumeCalls = 0;
  mockMethod(t, sqlModels, 'findValidPasswordResetToken', async () => null);
  mockMethod(t, sqlModels, 'consumePasswordResetToken', async () => {
    consumeCalls++;
    return true;
  });

  const request = context('/api/v1/auth/reset-password', {
    token: 'not-a-valid-reset-token',
    password: 'new-password-123'
  });
  await handlePublicRoutes(request);

  assert.equal(request.res.statusCode, 400);
  assert.equal(request.res.body.error, 'INVALID_RESET_TOKEN');
  assert.equal(consumeCalls, 0);
});

test('reset-password hashes the new password and consumes the token once', async (t) => {
  const token = crypto.randomBytes(32).toString('base64url');
  const password = 'new-password-123';
  let consumed;
  mockMethod(t, sqlModels, 'findValidPasswordResetToken', async (tokenHash) => ({
    userId: 'user-test',
    tokenHash
  }));
  mockMethod(t, sqlModels, 'consumePasswordResetToken', async (tokenHash, passwordHash) => {
    consumed = { tokenHash, passwordHash };
    return true;
  });

  const request = context('/api/v1/auth/reset-password', { token, password });
  await handlePublicRoutes(request);

  assert.equal(request.res.statusCode, 200);
  assert.equal(request.res.body.ok, true);
  assert.equal(consumed.tokenHash, auth.resetTokenHash(token));
  assert.deepEqual(await auth.verifyPassword(password, consumed.passwordHash), {
    valid: true,
    needsRehash: false
  });
});
