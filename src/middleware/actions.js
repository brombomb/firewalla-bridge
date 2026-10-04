/**
 * Middleware for gating mutation and write action endpoints.
 * Guarantees that firewalla-bridge remains strictly read-only by default
 * unless explicitly enabled via ENABLE_MUTATIONS=true or ENABLE_ACTIONS=true.
 */

export function areMutationsEnabled() {
  const envVal = (process.env.ENABLE_MUTATIONS || process.env.ENABLE_ACTIONS || '').toLowerCase().trim();
  return envVal === 'true' || envVal === '1' || envVal === 'yes';
}

/**
 * Express middleware that blocks POST / write action requests with 403 Forbidden
 * unless ENABLE_MUTATIONS=true is explicitly configured in the environment.
 */
export function mutationGuard(req, res, next) {
  if (!areMutationsEnabled()) {
    return res.status(403).json({
      error: 'Action controls are disabled by default. Set ENABLE_MUTATIONS=true in your container environment to enable write operations (speed tests, Wake-on-LAN, rule pausing, and alarm triaging).',
    });
  }
  next();
}
