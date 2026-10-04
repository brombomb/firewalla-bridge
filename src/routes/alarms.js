import { Router } from 'express';
import { refreshCache, getAlarmService, getFwGroup, initFirewalla } from '../client/firewalla.js';
import { getAlarmList, getInitData } from '../client/cache.js';
import { getActiveAlarms } from '../utils/alarms.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { mutationGuard } from '../middleware/actions.js';

const router = Router();

// GET /v2/alarms (matches MSP /v2/alarms)
router.get('/v2/alarms', asyncHandler(async (req, res) => {
  await refreshCache();
  const rawAlarms = getAlarmList();
  const initData = getInitData();
  const rules = initData.exceptionRules || [];
  const appConfs = initData.appConfs || {};

  const securityOnly = req.query.securityOnly === 'true' || req.query.filter === 'security';
  const alarms = getActiveAlarms(rawAlarms, rules, appConfs, securityOnly);

  const results = alarms.map((a, idx) => {
    let ts = parseFloat(a.timestamp || a.alarmTimestamp || (Date.now() / 1000));
    if (ts > 1e11) ts = Math.floor(ts / 1000);
    return {
      aid: a.aid || a.id || String(idx + 1),
      type: a.type || 'ALARM',
      message: a.message || a.desc || a.title || 'Security alert',
      ts: Math.floor(ts),
    };
  });

  res.json({
    count: results.length,
    results,
  });
}));

// GET /v2/trends/alarms (matches MSP /v2/trends/alarms)
router.get('/v2/trends/alarms', asyncHandler(async (req, res) => {
  await refreshCache();
  const rawAlarms = getAlarmList();
  const initData = getInitData();
  const rules = initData.exceptionRules || [];
  const appConfs = initData.appConfs || {};

  const alarms = getActiveAlarms(rawAlarms, rules, appConfs, false);
  const nowSec = Math.floor(Date.now() / 1000);
  const oneDay = 86400;

  const dailyCounts = [0, 0, 0, 0, 0, 0, 0];
  alarms.forEach((a) => {
    let ts = parseFloat(a.timestamp || a.alarmTimestamp || nowSec);
    if (ts > 1e11) ts = Math.floor(ts / 1000);
    if (ts > nowSec) ts = nowSec;
    const daysAgo = Math.floor((nowSec - ts) / oneDay);
    if (daysAgo >= 0 && daysAgo < 7) {
      dailyCounts[6 - daysAgo] += 1;
    }
  });

  const results = dailyCounts.map((count, idx) => ({
    ts: nowSec - (6 - idx) * oneDay,
    value: count,
  }));

  res.json(results);
}));

// POST /v2/alarms/:id/ignore: Ignores/archives a single alarm
router.post('/v2/alarms/:id/ignore', mutationGuard, asyncHandler(async (req, res) => {
  const alarmId = String(req.params.id || '').trim();
  if (!alarmId || !/^[a-zA-Z0-9_-]{1,64}$/.test(alarmId)) {
    return res.status(400).json({ error: 'Valid alarm ID is required (alphanumeric/hyphen up to 64 chars)' });
  }

  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const alarmService = getAlarmService();
  if (!alarmService) {
    return res.status(503).json({ error: 'Alarm service unavailable' });
  }

  await alarmService.ignoreById(alarmId);

  res.json({
    success: true,
    message: `Alarm ${alarmId} ignored/archived successfully.`,
    aid: alarmId,
  });
}));

// POST /v2/alarms/ignore-all: Ignores/archives all active alarms
router.post('/v2/alarms/ignore-all', mutationGuard, asyncHandler(async (req, res) => {
  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const alarmService = getAlarmService();
  if (!alarmService) {
    return res.status(503).json({ error: 'Alarm service unavailable' });
  }

  await alarmService.ignoreAll();

  res.json({
    success: true,
    message: 'All active alarms ignored/archived successfully.',
  });
}));

export default router;

