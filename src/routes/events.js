import { Router } from 'express';
import { sendGetToBox, getFwGroup, initFirewalla } from '../client/firewalla.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

const handleEventsRequest = asyncHandler(async (req, res) => {
  if (!getFwGroup()) {
    await initFirewalla();
  }

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  try {
    const rawEvents = await sendGetToBox('events', {
      limit_count: limit,
      limit_offset: offset,
      parse_json: true,
      reverse: true,
    });

    const eventList = Array.isArray(rawEvents)
      ? rawEvents
      : (rawEvents && Array.isArray(rawEvents.events) ? rawEvents.events : []);

    const normalized = eventList.map((e, idx) => {
      let ts = parseFloat(e.timestamp || e.ts || e.time || (Date.now() / 1000));
      if (ts > 1e11) ts = Math.floor(ts / 1000);

      return {
        id: e.id || e._id || String(idx + 1),
        timestamp: Math.floor(ts),
        type: e.type || e.eventType || 'event',
        title: e.title || e.name || e.type || 'Network Event',
        message: e.message || e.desc || e.detail || '',
        severity: e.severity || e.level || 'info',
        raw: e,
      };
    });

    res.json({
      available: true,
      count: normalized.length,
      events: normalized,
    });
  } catch (err) {
    res.json({
      available: false,
      message: 'Failed to retrieve events from Firewalla box: ' + (err.message || err),
      count: 0,
      events: [],
    });
  }
});

// GET /v2/events: Network events timeline (WAN disconnects, ISP failover, network incidents)
router.get('/v2/events', handleEventsRequest);

// GET /v2/network/events: Standardized network events alias
router.get('/v2/network/events', handleEventsRequest);

export default router;
