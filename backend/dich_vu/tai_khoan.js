const crypto = require('node:crypto');
const { promisify } = require('node:util');
const nodemailer = require('nodemailer');
const sqlModels = require('../kho_sql');
const { send } = require('./http');
const DEV_JWT_SECRET = 'pcbuild-local-development-secret-change-me';
const EXAMPLE_JWT_SECRET = 'replace-with-a-long-random-secret';
const JWT_EXPIRES_IN = Number(process.env.JWT_EXPIRES_IN || 3600);
const API_ISSUER = 'pcbuild-local-api';
const API_AUDIENCE = 'pcbuild-local-app';
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const PASSWORD_HASH_BYTES = 64;
const PASSWORD_HASH_OPTIONS = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};
const scrypt = promisify(crypto.scrypt);

function assertJwtSecretConfigured(environment = process.env) {
  if (environment.NODE_ENV !== 'production') return true;
  const secret = String(environment.JWT_SECRET || '');
  if (
    Buffer.byteLength(secret, 'utf8') < 32 ||
    secret === DEV_JWT_SECRET ||
    secret === EXAMPLE_JWT_SECRET
  ) {
    throw new Error(
      'JWT_SECRET must be set to a unique random value of at least 32 bytes in production.'
    );
  }
  return true;
}

function jwtSecret(environment = process.env) {
  return environment.JWT_SECRET || DEV_JWT_SECRET;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derivedKey = await scrypt(
    String(password),
    salt,
    PASSWORD_HASH_BYTES,
    PASSWORD_HASH_OPTIONS
  );
  return `scrypt$v1$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`;
}

async function verifyPassword(password, storedHash) {
  const encoded = String(storedHash || '');
  if (/^[a-f0-9]{64}$/i.test(encoded)) {
    const expected = Buffer.from(encoded, 'hex');
    const actual = crypto.createHash('sha256').update(String(password)).digest();
    const valid = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    return { valid, needsRehash: valid };
  }

  const parts = encoded.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt' || parts[1] !== 'v1') {
    return { valid: false, needsRehash: false };
  }
  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[2], 'base64url');
    expected = Buffer.from(parts[3], 'base64url');
  } catch {
    return { valid: false, needsRehash: false };
  }
  if (salt.length !== 16 || expected.length !== PASSWORD_HASH_BYTES) {
    return { valid: false, needsRehash: false };
  }
  const actual = await scrypt(
    String(password),
    salt,
    PASSWORD_HASH_BYTES,
    PASSWORD_HASH_OPTIONS
  );
  return {
    valid: crypto.timingSafeEqual(expected, actual),
    needsRehash: false,
  };
}

function base64Url(value) {
  return Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function createAccessToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: user.id, email: user.email, iss: API_ISSUER, aud: API_AUDIENCE, iat: now, exp: now + JWT_EXPIRES_IN };
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const input = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', jwtSecret()).update(input).digest();
  return `${input}.${base64Url(signature)}`;
}
function verifyAccessToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const input = `${parts[0]}.${parts[1]}`;
  const expected = crypto.createHmac('sha256', jwtSecret()).update(input).digest();
  const received = Buffer.from(parts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (payload.iss !== API_ISSUER || payload.aud !== API_AUDIENCE || Number(payload.exp) <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function auth(req) {
  const header = String(req.headers.authorization || '');
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
  const cookieValue = String(req.headers.cookie || '')
    .split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith('pcbuild_session='))
    ?.slice('pcbuild_session='.length);
  const token = bearer || cookieValue;
  if (!token) return null;
  if (!bearer && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (!origin || !host) return null;
    try {
      if (new URL(origin).host !== host) return null;
    } catch {
      return null;
    }
  }
  const claims = verifyAccessToken(token);
  if (!claims) return null;
  // Load user from DB
  return await sqlModels.findUserById(claims.sub);
}
function sessionCookie(token, req, clear = false) {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = forwarded === 'https' || Boolean(req.socket?.encrypted);
  return `pcbuild_session=${clear ? '' : encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${clear ? '; Max-Age=0' : `; Max-Age=${JWT_EXPIRES_IN}`}`;
}
async function requireAuth(req, res) {
  const user = await auth(req);
  if (!user) {
    send(res, 401, { error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập để tiếp tục.' });
    return null;
  }
  return user;
}
function publicUser(user) {
  const { passwordHash, ...safe } = user;
  if (typeof safe.preferences === 'string') {
    try {
      safe.preferences = JSON.parse(safe.preferences);
    } catch {
      safe.preferences = {};
    }
  }
  return safe;
}
const resetTokenHash = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');
let mailTransport;
function getMailTransport() {
  if (mailTransport) return mailTransport;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('SMTP_USER và SMTP_PASS chưa được cấu hình.');
  }
  mailTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true') === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return mailTransport;
}
function resetUrlFor(token) {
  const baseUrl = String(process.env.APP_BASE_URL || '').replace(/\/+$/, '');
  if (!baseUrl) throw new Error('APP_BASE_URL chưa được cấu hình.');
  return `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
}
async function sendPasswordResetEmail(user, token) {
  const resetUrl = resetUrlFor(token);
  await getMailTransport().sendMail({
    from: `"PCBuild" <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: 'Khôi phục mật khẩu PCBuild',
    text: `Xin chào ${user.name},\n\nMở liên kết sau trong 15 phút để đặt lại mật khẩu:\n${resetUrl}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`,
    html: `<h2>Khôi phục mật khẩu</h2><p>Xin chào ${user.name},</p><p>Liên kết đặt lại mật khẩu có hiệu lực trong 15 phút:</p><p><a href="${resetUrl}">Đặt lại mật khẩu</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
  });
}

module.exports = {
  assertJwtSecretConfigured,
  base64Url,
  createAccessToken,
  verifyAccessToken,
  auth,
  requireAuth,
  publicUser,
  hashPassword,
  verifyPassword,
  resetTokenHash,
  RESET_TOKEN_TTL_MS,
  getMailTransport,
  resetUrlFor,
  sendPasswordResetEmail,
  JWT_EXPIRES_IN,
  sessionCookie,
};
