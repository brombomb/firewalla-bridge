import { Router } from 'express';
import { refreshCache } from '../client/firewalla.js';
import { getNetworkStats } from '../client/cache.js';
import { parseQualityMetrics } from '../utils/quality.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

const handleQualityRequest = asyncHandler(async (req, res) => {
  await refreshCache();
  const netStats = getNetworkStats();
  const quality = parseQualityMetrics(netStats);

  if (!quality.available) {
    return res.json(quality);
  }

  const includeHistory = req.query.history === 'true';
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);

  const responsePayload = {
    available: true,
    summary: quality.summary,
    wans: quality.wans,
  };

  if (includeHistory) {
    responsePayload.history = quality.history.slice(-limit);
  }

  res.json(responsePayload);
});

// GET /v2/quality: Current ping latency, packet loss, and WAN health metrics
router.get('/v2/quality', handleQualityRequest);

// GET /v2/network/quality: Standardized network quality alias
router.get('/v2/network/quality', handleQualityRequest);

export default router;
