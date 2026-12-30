import crypto from 'node:crypto';

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) {
    // Compare against itself so the work is constant-ish even on a length mismatch.
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * Two ways in: the secret path segment, or a bearer token. Both are compared in
 * constant time. A wrong path is a 404, not a 401, so the endpoint does not
 * confirm that it exists to someone guessing.
 */
export function isAuthorized(req, config, pathSegment) {
  if (pathSegment && config.secretPath && safeEqual(pathSegment, config.secretPath)) return true;
  if (config.bearerToken) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (match && safeEqual(match[1], config.bearerToken)) return true;
  }
  return false;
}

export function newSecret(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}
