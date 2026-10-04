/**
 * Utility for parsing and normalizing Firewalla internet quality and ping telemetry.
 */

const PING_METRIC_PREFIX = 'metric:monitor:raw:ping:';

/**
 * Derives connection health status from latency and packet loss.
 *
 * @param {number} latencyMs - Mean ping latency in milliseconds
 * @param {number} packetLossPercent - Packet loss percentage (0 - 100)
 * @returns {'healthy' | 'degraded' | 'critical'}
 */
export function deriveQualityStatus(latencyMs, packetLossPercent) {
  if (packetLossPercent >= 20 || latencyMs >= 300) {
    return 'critical';
  }
  if (packetLossPercent >= 5 || latencyMs >= 150) {
    return 'degraded';
  }
  return 'healthy';
}

/**
 * Parses raw Firewalla networkMonitorData into structured quality metrics.
 *
 * @param {object} networkStats - Raw networkMonitorData from Firewalla box
 * @returns {object} Normalized internet quality report
 */
export function parseQualityMetrics(networkStats = {}) {
  if (!networkStats || typeof networkStats !== 'object') {
    return {
      available: false,
      message: 'No internet quality monitor data available yet.',
      summary: null,
      wans: [],
      history: [],
    };
  }

  const samples = [];
  const wanMap = new Map();

  for (const [rawKey, rawBuckets] of Object.entries(networkStats)) {
    if (!rawKey.startsWith(PING_METRIC_PREFIX) || !rawBuckets || typeof rawBuckets !== 'object') {
      continue;
    }

    const keyParts = rawKey.split(':');
    if (keyParts.length < 2) continue;

    const target = keyParts[keyParts.length - 2] || 'default';
    const wanUuid = keyParts[keyParts.length - 1] || 'default';

    for (const [rawTs, rawBucket] of Object.entries(rawBuckets)) {
      if (!rawBucket || typeof rawBucket !== 'object') continue;
      const stat = rawBucket.stat || rawBucket;
      if (!stat || typeof stat !== 'object') continue;

      let ts = parseFloat(rawTs);
      if (isNaN(ts) || ts <= 0) continue;
      if (ts > 1e11) ts = Math.floor(ts / 1000);

      const meanLatency = parseFloat(stat.mean ?? stat.avg ?? 0);
      const minLatency = parseFloat(stat.min ?? meanLatency);
      const maxLatency = parseFloat(stat.max ?? meanLatency);
      const medianLatency = parseFloat(stat.median ?? meanLatency);
      const lossrate = parseFloat(stat.lossrate ?? stat.loss ?? 0);
      const lossPercent = Math.round(lossrate * 10000) / 100;

      const sample = {
        timestamp: Math.floor(ts),
        wanUuid,
        target,
        meanLatencyMs: Math.round(meanLatency * 10) / 10,
        minLatencyMs: Math.round(minLatency * 10) / 10,
        maxLatencyMs: Math.round(maxLatency * 10) / 10,
        medianLatencyMs: Math.round(medianLatency * 10) / 10,
        packetLossPercent: Math.max(0, Math.min(100, lossPercent)),
      };

      samples.push(sample);

      // Track latest per WAN
      const existingWan = wanMap.get(wanUuid);
      if (!existingWan || sample.timestamp > existingWan.timestamp) {
        wanMap.set(wanUuid, sample);
      }
    }
  }

  if (samples.length === 0) {
    return {
      available: false,
      message: 'No internet quality monitor data available yet.',
      summary: null,
      wans: [],
      history: [],
    };
  }

  // Sort chronological
  samples.sort((a, b) => a.timestamp - b.timestamp);

  // Latest overall sample
  const latest = samples[samples.length - 1];
  const overallStatus = deriveQualityStatus(latest.meanLatencyMs, latest.packetLossPercent);

  const wans = Array.from(wanMap.values()).map((w) => ({
    wanUuid: w.wanUuid,
    target: w.target,
    status: deriveQualityStatus(w.meanLatencyMs, w.packetLossPercent),
    pingLatencyMs: w.meanLatencyMs,
    pingLatencyMinMs: w.minLatencyMs,
    pingLatencyMaxMs: w.maxLatencyMs,
    pingLatencyMedianMs: w.medianLatencyMs,
    packetLossPercent: w.packetLossPercent,
    lastUpdated: w.timestamp,
  }));

  return {
    available: true,
    summary: {
      status: overallStatus,
      pingLatencyMs: latest.meanLatencyMs,
      pingLatencyMinMs: latest.minLatencyMs,
      pingLatencyMaxMs: latest.maxLatencyMs,
      pingLatencyMedianMs: latest.medianLatencyMs,
      packetLossPercent: latest.packetLossPercent,
      target: latest.target,
      wanUuid: latest.wanUuid,
      lastUpdated: latest.timestamp,
    },
    wans,
    history: samples.map((s) => ({
      timestamp: s.timestamp,
      wanUuid: s.wanUuid,
      target: s.target,
      pingLatencyMs: s.meanLatencyMs,
      packetLossPercent: s.packetLossPercent,
    })),
  };
}
