import { Router } from 'express';
import { refreshCache, getNetworkService, getFwGroup, initFirewalla } from '../client/firewalla.js';
import { getInitData } from '../client/cache.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { mutationGuard } from '../middleware/actions.js';

const router = Router();
let lastSpeedtestTimestamp = 0;
const SPEEDTEST_COOLDOWN_MS = 60 * 1000; // 60-second debounce to protect Firewalla CPU/WAN

// GET /v2/speedtest
router.get('/v2/speedtest', asyncHandler(async (req, res) => {
  await refreshCache();
  const initData = getInitData();
  const history = initData.internetSpeedtestResults || [];

  const latest = history.length > 0 ? history[0] : null;

  if (!latest) {
    return res.json({
      available: false,
      message: 'No speed test results available yet.',
      latest: null,
    });
  }

  let latestTs = parseFloat(latest.timestamp || 0);
  if (latestTs > 1e11) latestTs = Math.floor(latestTs / 1000);

  const result = {
    available: true,
    latest: {
      timestamp: Math.floor(latestTs),
      downloadMbps: Math.round(((latest.result && latest.result.download) || 0) * 10) / 10,
      uploadMbps: Math.round(((latest.result && latest.result.upload) || 0) * 10) / 10,
      latencyMs: Math.round(((latest.result && latest.result.latency) || 0) * 10) / 10,
      jitterMs: Math.round(((latest.result && latest.result.jitter) || 0) * 10) / 10,
      packetLoss: (latest.result && latest.result.ploss) || 0,
      isp: (latest.client && latest.client.isp) || '',
      publicIp: (latest.client && latest.client.publicIp) || '',
      server: (latest.server && `${latest.server.sponsor || ''} (${latest.server.location || ''})`.trim()) || '',
    },
  };

  if (req.query.history === 'true') {
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 50);
    result.history = history.slice(0, limit).map((h) => {
      let hTs = parseFloat(h.timestamp || 0);
      if (hTs > 1e11) hTs = Math.floor(hTs / 1000);
      return {
        timestamp: Math.floor(hTs),
        downloadMbps: Math.round(((h.result && h.result.download) || 0) * 10) / 10,
        uploadMbps: Math.round(((h.result && h.result.upload) || 0) * 10) / 10,
        latencyMs: Math.round(((h.result && h.result.latency) || 0) * 10) / 10,
      };
    });
  }

  res.json(result);
}));

// POST /v2/speedtest/run: Triggers an on-demand speed test on the Firewalla box
const handleSpeedtestRun = asyncHandler(async (req, res) => {
  const now = Date.now();
  if (now - lastSpeedtestTimestamp < SPEEDTEST_COOLDOWN_MS) {
    const remainingSec = Math.ceil((SPEEDTEST_COOLDOWN_MS - (now - lastSpeedtestTimestamp)) / 1000);
    return res.status(429).json({
      error: `A speed test was already initiated recently. Please wait ${remainingSec}s before running another test.`,
    });
  }

  const wanUUID = String((req.body && req.body.wanUUID) || '').trim();
  const serverId = String((req.body && req.body.serverId) || '').trim();

  // Validate parameter format to prevent malformed payloads
  if (wanUUID && !/^[a-zA-Z0-9_-]{1,64}$/.test(wanUUID)) {
    return res.status(400).json({ error: 'Invalid wanUUID parameter format' });
  }
  if (serverId && !/^[a-zA-Z0-9_-]{1,64}$/.test(serverId)) {
    return res.status(400).json({ error: 'Invalid serverId parameter format' });
  }

  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const noUpload = Boolean(req.body && req.body.noUpload);
  const noDownload = Boolean(req.body && req.body.noDownload);

  const networkService = getNetworkService();
  if (!networkService) {
    return res.status(503).json({ error: 'Network service unavailable' });
  }

  lastSpeedtestTimestamp = now;
  await networkService.runSpeedtest(wanUUID, serverId, noUpload, noDownload);

  res.json({
    success: true,
    message: 'Internet speed test initiated on Firewalla box.',
    wanUUID: wanUUID || 'default',
  });
});

router.post('/v2/speedtest/run', mutationGuard, handleSpeedtestRun);
router.post('/v2/speedtest', mutationGuard, handleSpeedtestRun);

export default router;
