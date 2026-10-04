import { Router } from 'express';
import { refreshCache, sendCommandToBox, getFwGroup, initFirewalla } from '../client/firewalla.js';
import { getInitData } from '../client/cache.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { mutationGuard } from '../middleware/actions.js';

const router = Router();

// GET /v2/rules (matches MSP /v2/rules)
router.get('/v2/rules', asyncHandler(async (req, res) => {
  await refreshCache();
  const initData = getInitData();
  const rawRules = initData.policyRules || [];

  const actionFilter = typeof req.query.action === 'string' ? req.query.action.toLowerCase() : '';
  const typeFilter = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : '';

  let filtered = rawRules;

  if (actionFilter) {
    filtered = filtered.filter((r) => (r.action || '').toLowerCase() === actionFilter);
  }

  if (typeFilter) {
    filtered = filtered.filter((r) => (r.type || r['if.type'] || '').toLowerCase() === typeFilter);
  }

  const results = filtered.map((r, idx) => {
    const id = r.pid || r.aid || r.id || String(idx + 1);
    const target = r.target || r.target_name || r.target_ip || r['if.target'] || '';
    const name = r.target_name || target || `Rule #${id}`;
    const action = r.action || 'block';
    const status = r.paused ? 'paused' : 'active';
    const type = r.type || r['if.type'] || 'traffic';
    const category = r.category || r.reason || 'custom';
    let ts = parseFloat(r.timestamp || r.activatedTime || (Date.now() / 1000));
    if (ts > 1e11) ts = Math.floor(ts / 1000);

    return {
      id: String(id),
      name,
      status,
      action,
      type,
      target,
      category,
      direction: r.direction || 'bidirection',
      ts: Math.floor(ts),
    };
  });

  const parsedLimit = parseInt(req.query.limit, 10);
  const limit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : results.length;

  res.json({
    count: results.length,
    results: results.slice(0, limit),
  });
}));

// GET /v2/trends/rules (matches MSP /v2/trends/rules)
router.get('/v2/trends/rules', asyncHandler(async (req, res) => {
  await refreshCache();
  const initData = getInitData();
  const rawRules = initData.policyRules || [];

  const nowSec = Math.floor(Date.now() / 1000);
  const hourlyCounts = new Array(24).fill(0);

  // Group real rule activations by timestamp into 24 one-hour buckets
  for (const r of rawRules) {
    let ts = parseFloat(r.lastActivatedTime || r.activatedTime || r.timestamp || 0);
    if (!ts) continue;
    if (ts > 1e11) ts = Math.floor(ts / 1000);
    if (ts > nowSec) ts = nowSec;
    const hoursAgo = Math.floor((nowSec - ts) / 3600);
    if (hoursAgo >= 0 && hoursAgo < 24) {
      hourlyCounts[23 - hoursAgo]++;
    }
  }

  const results = hourlyCounts.map((count, idx) => ({
    ts: nowSec - (23 - idx) * 3600,
    value: count,
  }));

  res.json(results);
}));

// POST /v2/rules/:id/pause: Pauses a rule (optionally for a specific duration in minutes)
router.post('/v2/rules/:id/pause', mutationGuard, asyncHandler(async (req, res) => {
  const ruleId = String(req.params.id || '').trim();
  if (!ruleId || !/^[a-zA-Z0-9_-]{1,64}$/.test(ruleId)) {
    return res.status(400).json({ error: 'Valid rule ID is required (alphanumeric/hyphen up to 64 chars)' });
  }

  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const rawDuration = parseInt(req.body && req.body.durationMinutes, 10);
  let safeDuration = null;
  let idleTs = '';

  if (Number.isInteger(rawDuration) && rawDuration > 0) {
    safeDuration = Math.min(Math.max(rawDuration, 1), 525600); // 1 minute to 1 year
    idleTs = Math.floor(Date.now() / 1000) + (safeDuration * 60);
  }

  const value = {
    id: ruleId,
    disabled: 1, // 1 = disabled (paused)
    updatedTime: Math.floor(Date.now() / 1000),
    idleTs: idleTs || '',
  };

  await sendCommandToBox('policy:update', value);

  res.json({
    success: true,
    id: ruleId,
    status: 'paused',
    durationMinutes: safeDuration,
    pausedUntil: idleTs ? new Date(idleTs * 1000).toISOString() : null,
    message: `Rule ${ruleId} paused successfully${safeDuration ? ` for ${safeDuration} minute(s)` : ''}.`,
  });
}));

// POST /v2/rules/:id/resume: Resumes an active rule
router.post('/v2/rules/:id/resume', mutationGuard, asyncHandler(async (req, res) => {
  const ruleId = String(req.params.id || '').trim();
  if (!ruleId || !/^[a-zA-Z0-9_-]{1,64}$/.test(ruleId)) {
    return res.status(400).json({ error: 'Valid rule ID is required (alphanumeric/hyphen up to 64 chars)' });
  }

  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const value = {
    id: ruleId,
    disabled: 0, // 0 = enabled (active)
    updatedTime: Math.floor(Date.now() / 1000),
    idleTs: '',
  };

  await sendCommandToBox('policy:update', value);

  res.json({
    success: true,
    id: ruleId,
    status: 'active',
    message: `Rule ${ruleId} resumed successfully.`,
  });
}));

export default router;
