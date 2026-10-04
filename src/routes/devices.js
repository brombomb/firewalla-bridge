import { Router } from 'express';
import { refreshCache, getHostService, getFwGroup, initFirewalla } from '../client/firewalla.js';
import { getHostList } from '../client/cache.js';
import { getMergeRule } from '../utils/merge.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { mutationGuard } from '../middleware/actions.js';

const router = Router();

// GET /v2/devices (matches MSP /v2/devices)
router.get('/v2/devices', asyncHandler(async (req, res) => {
  await refreshCache();
  const hosts = getHostList();

  const devMap = new Map();
  for (const h of hosts) {
    const rawId = (h.mac || h.devId || h.ip || '').toLowerCase();
    const mergeRule = getMergeRule(rawId) || (h.ip ? getMergeRule(h.ip) : null);

    const id = mergeRule ? mergeRule.primaryId : (h.mac || h.devId || h.ip);
    const name = mergeRule ? mergeRule.name : (h.name || h.bonjourName || h.bname || h.modelName || h.ip || 'Device');
    const ip = mergeRule ? mergeRule.ip : (h.ip || '');
    const isOnline = !h.stale && h.online !== false;

    const down = Number((h.flowsummary && h.flowsummary.inbytes) || h.download || h.totalDownload || 0);
    const up = Number((h.flowsummary && h.flowsummary.outbytes) || h.upload || h.totalUpload || 0);

    const groupKey = (id || '').toLowerCase();
    if (!devMap.has(groupKey)) {
      devMap.set(groupKey, {
        id,
        name,
        ip,
        online: isOnline,
        totalDownload: down,
        totalUpload: up,
      });
    } else {
      const existing = devMap.get(groupKey);
      existing.totalDownload += down;
      existing.totalUpload += up;
      existing.online = existing.online || isOnline;
      if (!existing.ip && ip) existing.ip = ip;
    }
  }

  res.json(Array.from(devMap.values()));
}));

// POST /v2/devices/:id/wake: Sends a Wake-on-LAN magic packet to the target host
router.post('/v2/devices/:id/wake', mutationGuard, asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  if (!targetId) {
    return res.status(400).json({ error: 'Device identifier or MAC address is required' });
  }

  const macRegex = /^([0-9a-fA-F]{2}[:-]){5}([0-9a-fA-F]{2})$/;
  let resolvedMac = null;

  if (macRegex.test(targetId)) {
    resolvedMac = targetId.replace(/-/g, ':').toLowerCase();
  } else {
    // Attempt lookup in host list by IP, ID, or name
    await refreshCache();
    const hosts = getHostList();
    const lowerTarget = targetId.toLowerCase();
    const match = hosts.find((h) =>
      (h.ip && h.ip.toLowerCase() === lowerTarget) ||
      (h.mac && h.mac.toLowerCase() === lowerTarget) ||
      (h.devId && h.devId.toLowerCase() === lowerTarget) ||
      (h.name && h.name.toLowerCase() === lowerTarget)
    );

    if (match && match.mac && macRegex.test(match.mac)) {
      resolvedMac = match.mac.replace(/-/g, ':').toLowerCase();
    }
  }

  if (!resolvedMac) {
    return res.status(400).json({
      error: `Could not resolve a valid MAC address for target '${targetId}'. Please specify a valid MAC directly (e.g. aa:bb:cc:dd:ee:ff).`,
    });
  }

  if (!getFwGroup()) {
    const ok = await initFirewalla();
    if (!ok) {
      return res.status(503).json({ error: 'Firewalla box not connected or offline' });
    }
  }

  const hostService = getHostService();
  if (!hostService) {
    return res.status(503).json({ error: 'Host service unavailable' });
  }

  await hostService.wakeHost(resolvedMac);

  res.json({
    success: true,
    message: `Wake-on-LAN magic packet sent to ${resolvedMac}`,
    mac: resolvedMac,
  });
}));

export default router;
