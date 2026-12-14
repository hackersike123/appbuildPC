const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const sqlModels = require('../kho_sql');
const auth = require('../dich_vu/tai_khoan');
const handlePublicRoutes = require('../duong_dan_api/cong_khai');
const handleAccountRoutes = require('../duong_dan_api/tai_khoan');

function createMockResponse() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    writableEnded: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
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

function context(path, body, user) {
  return {
    req: { headers: {} },
    res: createMockResponse(),
    method: 'POST',
    url: new URL(`http://localhost${path}`),
    parts: path.split('/').filter(Boolean),
    body,
    user,
    id: (prefix) => `${prefix}_test`
  };
}

test('registration stores a salted password hash and never returns it', async (t) => {
  let createdUser;
  mockMethod(t, sqlModels, 'findUserByEmail', async () => null);
  mockMethod(t, sqlModels, 'listAreas', async () => [{ id: 'hcm', name: 'TP. Hồ Chí Minh' }]);
  mockMethod(t, sqlModels, 'createUser', async (user) => {
    createdUser = user;
    return user;
  });
  mockMethod(t, sqlModels, 'createAlert', async () => null);

  const request = context('/api/v1/auth/register', {
    name: 'Demo User',
    email: 'demo@example.test',
    password: 'secure-password-123',
    areaId: 'hcm'
  });
  await handlePublicRoutes(request);

  assert.equal(request.res.statusCode, 201);
  assert.match(createdUser.passwordHash, /^scrypt\$v1\$/);
  assert.deepEqual(await auth.verifyPassword('secure-password-123', createdUser.passwordHash), {
    valid: true,
    needsRehash: false
  });
  assert.equal('passwordHash' in request.res.body.user, false);
  assert.match(request.res.headers['set-cookie'], /^pcbuild_session=/);
});

test('login upgrades a valid legacy SHA-256 hash to scrypt', async (t) => {
  const password = 'legacy-password-123';
  const user = {
    id: 'user-test',
    name: 'Demo User',
    email: 'demo@example.test',
    areaId: 'hcm',
    passwordHash: crypto.createHash('sha256').update(password).digest('hex')
  };
  let upgradedHash;
  mockMethod(t, sqlModels, 'findUserByEmail', async () => user);
  mockMethod(t, sqlModels, 'updateUserPassword', async (_id, passwordHash) => {
    upgradedHash = passwordHash;
  });

  const request = context('/api/v1/auth/login', {
    email: user.email,
    password
  });
  await handlePublicRoutes(request);

  assert.equal(request.res.statusCode, 200);
  assert.match(upgradedHash, /^scrypt\$v1\$/);
  assert.deepEqual(await auth.verifyPassword(password, upgradedHash), {
    valid: true,
    needsRehash: false
  });
  assert.equal('passwordHash' in request.res.body.user, false);
});

test('change-password validates the current password and writes a scrypt hash', async (t) => {
  const oldPassword = 'old-password-123';
  const newPassword = 'new-password-123';
  const user = {
    id: 'user-test',
    passwordHash: crypto.createHash('sha256').update(oldPassword).digest('hex')
  };
  let savedHash;
  mockMethod(t, sqlModels, 'updateUserPassword', async (_id, passwordHash) => {
    savedHash = passwordHash;
  });

  const request = context('/api/v1/auth/change-password', {
    currentPassword: oldPassword,
    newPassword
  }, user);
  await handleAccountRoutes(request);

  assert.equal(request.res.statusCode, 200);
  assert.match(savedHash, /^scrypt\$v1\$/);
  assert.deepEqual(await auth.verifyPassword(newPassword, savedHash), {
    valid: true,
    needsRehash: false
  });
});
