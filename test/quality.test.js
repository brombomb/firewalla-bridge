import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseQualityMetrics, deriveQualityStatus } from '../src/utils/quality.js';

describe('Quality Utilities (src/utils/quality.js)', () => {
  describe('deriveQualityStatus()', () => {
    it('returns healthy for low latency and low loss', () => {
      assert.equal(deriveQualityStatus(15, 0), 'healthy');
      assert.equal(deriveQualityStatus(50, 2), 'healthy');
    });

    it('returns degraded when loss >= 5% or latency >= 150ms', () => {
      assert.equal(deriveQualityStatus(160, 0), 'degraded');
      assert.equal(deriveQualityStatus(20, 6), 'degraded');
    });

    it('returns critical when loss >= 20% or latency >= 300ms', () => {
      assert.equal(deriveQualityStatus(350, 0), 'critical');
      assert.equal(deriveQualityStatus(20, 25), 'critical');
    });
  });

  describe('parseQualityMetrics()', () => {
    it('handles null, undefined, and empty objects safely', () => {
      const resNull = parseQualityMetrics(null);
      assert.equal(resNull.available, false);
      assert.equal(resNull.summary, null);

      const resEmpty = parseQualityMetrics({});
      assert.equal(resEmpty.available, false);
      assert.equal(resEmpty.wans.length, 0);
    });

    it('parses structured networkMonitorData correctly', () => {
      const mockStats = {
        'metric:monitor:raw:ping:1.1.1.1:wan_0': {
          '1727820000': {
            stat: {
              mean: 14.23,
              min: 10.1,
              max: 25.5,
              median: 13.8,
              lossrate: 0.0,
            },
          },
          '1727820900': {
            stat: {
              mean: 15.67,
              min: 11.2,
              max: 28.0,
              median: 14.5,
              lossrate: 0.02,
            },
          },
        },
        'metric:monitor:raw:ping:8.8.8.8:wan_1': {
          '1727820900': {
            stat: {
              mean: 22.4,
              min: 18.0,
              max: 45.0,
              median: 21.0,
              lossrate: 0.06,
            },
          },
        },
      };

      const result = parseQualityMetrics(mockStats);
      assert.equal(result.available, true);
      assert.ok(result.summary);
      assert.equal(result.summary.lastUpdated, 1727820900);
      assert.equal(result.wans.length, 2);

      const wan0 = result.wans.find((w) => w.wanUuid === 'wan_0');
      assert.ok(wan0);
      assert.equal(wan0.target, '1.1.1.1');
      assert.equal(wan0.pingLatencyMs, 15.7);
      assert.equal(wan0.packetLossPercent, 2);
      assert.equal(wan0.status, 'healthy');

      const wan1 = result.wans.find((w) => w.wanUuid === 'wan_1');
      assert.ok(wan1);
      assert.equal(wan1.target, '8.8.8.8');
      assert.equal(wan1.packetLossPercent, 6);
      assert.equal(wan1.status, 'degraded');

      assert.equal(result.history.length, 3);
    });
  });
});
