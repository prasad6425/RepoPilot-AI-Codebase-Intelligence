/**
 * Auth tests — no MongoDB, no HTTP server.
 * Tests bcrypt hashing, JWT signing/verification, and the cookie helper.
 */

const bcrypt = require('bcrypt');
const jwt    = require('jsonwebtoken');

// ── generateToken / clearToken ────────────────────────────────────────────────

// Provide a stable secret before requiring the module
process.env.JWT_SECRET     = 'test-secret-at-least-32-chars-long!!';
process.env.JWT_EXPIRES_IN = '7d';

const { generateToken, clearToken, COOKIE_NAME } = require('../../src/utils/generateToken');

function mockRes() {
  const cookies = {};
  return {
    cookies,
    cookie(name, value, opts) { cookies[name] = { value, opts }; },
  };
}

describe('generateToken', () => {
  test('sets an httpOnly cookie with the correct name', () => {
    const res = mockRes();
    generateToken(res, 'user123');
    expect(res.cookies[COOKIE_NAME]).toBeDefined();
    expect(res.cookies[COOKIE_NAME].opts.httpOnly).toBe(true);
  });

  test('cookie value is a valid JWT containing the user id', () => {
    const res = mockRes();
    generateToken(res, 'user123');
    const token   = res.cookies[COOKIE_NAME].value;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    expect(decoded.id).toBe('user123');
  });

  test('JWT expires in ~7 days', () => {
    const res = mockRes();
    generateToken(res, 'user123');
    const token   = res.cookies[COOKIE_NAME].value;
    const decoded = jwt.decode(token);
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(decoded.exp * 1000 - decoded.iat * 1000).toBeCloseTo(sevenDaysMs, -4);
  });

  test('cookie maxAge is 7 days in ms', () => {
    const res = mockRes();
    generateToken(res, 'user123');
    expect(res.cookies[COOKIE_NAME].opts.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
  });
});

describe('clearToken', () => {
  test('sets cookie value to empty string with maxAge 0', () => {
    const res = mockRes();
    clearToken(res);
    expect(res.cookies[COOKIE_NAME].value).toBe('');
    expect(res.cookies[COOKIE_NAME].opts.maxAge).toBe(0);
  });
});

// ── JWT tamper detection ──────────────────────────────────────────────────────

describe('JWT tamper detection', () => {
  test('rejects a token signed with a different secret', () => {
    const bad = jwt.sign({ id: 'attacker' }, 'wrong-secret');
    expect(() => jwt.verify(bad, process.env.JWT_SECRET)).toThrow();
  });

  test('rejects a structurally valid but expired token', () => {
    const expired = jwt.sign({ id: 'u1' }, process.env.JWT_SECRET, { expiresIn: '-1s' });
    expect(() => jwt.verify(expired, process.env.JWT_SECRET)).toThrow(/expired/);
  });

  test('rejects a token with a tampered payload', () => {
    const token  = jwt.sign({ id: 'u1' }, process.env.JWT_SECRET);
    const parts  = token.split('.');
    // Replace payload with a different base64 blob
    const tampered = parts[0] + '.' + Buffer.from('{"id":"admin"}').toString('base64url') + '.' + parts[2];
    expect(() => jwt.verify(tampered, process.env.JWT_SECRET)).toThrow();
  });
});

// ── Password hashing ──────────────────────────────────────────────────────────

describe('password hashing', () => {
  test('bcrypt hash is not the plaintext password', async () => {
    const hash = await bcrypt.hash('MyP@ssw0rd!', 12);
    expect(hash).not.toBe('MyP@ssw0rd!');
  });

  test('correct password verifies successfully', async () => {
    const hash  = await bcrypt.hash('correct-horse', 12);
    const match = await bcrypt.compare('correct-horse', hash);
    expect(match).toBe(true);
  });

  test('wrong password does not verify', async () => {
    const hash  = await bcrypt.hash('correct-horse', 12);
    const match = await bcrypt.compare('wrong-horse', hash);
    expect(match).toBe(false);
  });

  test('two hashes of the same password are different (salt)', async () => {
    const h1 = await bcrypt.hash('same-password', 12);
    const h2 = await bcrypt.hash('same-password', 12);
    expect(h1).not.toBe(h2);
  });

  test('cost factor is at least 10', async () => {
    const hash = await bcrypt.hash('test', 12);
    // bcrypt hash format: $2b$<cost>$...
    const cost = parseInt(hash.split('$')[2], 10);
    expect(cost).toBeGreaterThanOrEqual(10);
  });
});
