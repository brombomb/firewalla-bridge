import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import speedtestRouter from '../src/routes/speedtest.js';
import devicesRouter from '../src/routes/devices.js';
import alarmsRouter from '../src/routes/alarms.js';
import rulesRouter from '../src/routes/rules.js';
import qualityRouter from '../src/routes/quality.js';
import eventsRouter from '../src/routes/events.js';
import { cache } from '../src/client/cache.js';

// Helper to simulate express requests
async function simulateRequest(app, method, url, body = {}, query = {}) {
  return new Promise((resolve) => {
    const req = {
      method,
      url,
      params: {},
      query,
      body,
      headers: {},
      accepts: () => false,
    };

    // Route matching simulation via express router
    app.handle(req, {
      statusCode: 200,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(k, v) {
        this.headers[k] = v;
      },
      json(data) {
        resolve({ status: this.statusCode, body: data });
      },
      send(data) {
        resolve({ status: this.statusCode, body: data });
      },
      sendStatus(code) {
        resolve({ status: code });
      },
    }, (err) => {
      if (err) {
        resolve({ status: err.statusCode || 500, body: { error: err.message } });
      } else {
        resolve({ status: 404, body: { error: 'Not found' } });
      }
    });
  });
}

describe('Mutation Guard (Default Read-Only Safety)', () => {
  let app;
  const originalMutations = process.env.ENABLE_MUTATIONS;
  const originalActions = process.env.ENABLE_ACTIONS;

  beforeEach(() => {
    delete process.env.ENABLE_MUTATIONS;
    delete process.env.ENABLE_ACTIONS;

    app = express();
    app.use(express.json());
    app.use(speedtestRouter);
    app.use(devicesRouter);
    app.use(alarmsRouter);
    app.use(rulesRouter);
  });

  afterEach(() => {
    if (originalMutations !== undefined) process.env.ENABLE_MUTATIONS = originalMutations;
    if (originalActions !== undefined) process.env.ENABLE_ACTIONS = originalActions;
  });

  it('rejects POST /v2/devices/:id/wake with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/devices/aa:bb:cc:dd:ee:01/wake');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });

  it('rejects POST /v2/speedtest/run with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/speedtest/run');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });

  it('rejects POST /v2/alarms/:id/ignore with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/alarms/42/ignore');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });

  it('rejects POST /v2/alarms/ignore-all with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/alarms/ignore-all');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });

  it('rejects POST /v2/rules/:id/pause with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/rules/101/pause');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });

  it('rejects POST /v2/rules/:id/resume with 403 Forbidden by default', async () => {
    const res = await simulateRequest(app, 'POST', '/v2/rules/101/resume');
    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled by default/);
  });
});

describe('Action Routes (with ENABLE_MUTATIONS=true)', () => {
  const originalMutations = process.env.ENABLE_MUTATIONS;
  const originalActions = process.env.ENABLE_ACTIONS;

  beforeEach(() => {
    process.env.ENABLE_MUTATIONS = 'true';
  });

  afterEach(() => {
    if (originalMutations !== undefined) process.env.ENABLE_MUTATIONS = originalMutations;
    else delete process.env.ENABLE_MUTATIONS;
    if (originalActions !== undefined) process.env.ENABLE_ACTIONS = originalActions;
    else delete process.env.ENABLE_ACTIONS;
  });

  describe('Devices Actions (src/routes/devices.js)', () => {
    let app;
    beforeEach(() => {
      app = express();
      app.use(express.json());
      app.use(devicesRouter);
      cache.hosts = [
        {
          mac: 'aa:bb:cc:dd:ee:01',
          ip: '192.168.1.100',
          name: 'MediaServer',
          online: true,
        },
      ];
    });

    it('rejects targets with no resolvable MAC with 400 Bad Request', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/devices/unknown-device-name/wake');
      assert.equal(res.status, 400);
      assert.ok(res.body.error);
    });

    it('attempts wake for valid MAC and reports 503 if box is offline/unpaired', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/devices/aa:bb:cc:dd:ee:01/wake');
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });

    it('resolves hostname to MAC and attempts wake', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/devices/MediaServer/wake');
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });
  });

  describe('Speedtest Actions (src/routes/speedtest.js)', () => {
    let app;
    beforeEach(() => {
      app = express();
      app.use(express.json());
      app.use(speedtestRouter);
    });

    it('validates wanUUID format', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/speedtest/run', { wanUUID: 'invalid; inject' });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Invalid wanUUID/);
    });

    it('validates serverId format', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/speedtest/run', { serverId: 'bad id with spaces!' });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Invalid serverId/);
    });

    it('returns 503 cleanly when box is offline/unpaired', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/speedtest/run', { wanUUID: 'wan_0' });
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });
  });

  describe('Alarms Actions (src/routes/alarms.js)', () => {
    let app;
    beforeEach(() => {
      app = express();
      app.use(express.json());
      app.use(alarmsRouter);
    });

    it('rejects invalid alarm ID with 400 Bad Request', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/alarms/bad%20id/ignore');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Valid alarm ID/);
    });

    it('returns 503 cleanly when box is offline/unpaired on single ignore', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/alarms/42/ignore');
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });

    it('returns 503 cleanly when box is offline/unpaired on ignore-all', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/alarms/ignore-all');
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });
  });

  describe('Rules Actions (src/routes/rules.js)', () => {
    let app;
    beforeEach(() => {
      app = express();
      app.use(express.json());
      app.use(rulesRouter);
    });

    it('rejects invalid rule ID with 400 Bad Request', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/rules/invalid@rule!/pause');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Valid rule ID/);
    });

    it('returns 503 cleanly when box is offline/unpaired on pause', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/rules/101/pause', { durationMinutes: 30 });
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });

    it('returns 503 cleanly when box is offline/unpaired on resume', async () => {
      const res = await simulateRequest(app, 'POST', '/v2/rules/101/resume');
      assert.equal(res.status, 503);
      assert.ok(res.body.error);
    });
  });
});

describe('Quality Routes (src/routes/quality.js)', () => {
  let app;
  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use(qualityRouter);
    cache.networkStats = {
      'metric:monitor:raw:ping:1.1.1.1:wan_0': {
        '1727820000': {
          stat: { mean: 12.5, min: 10.0, max: 20.0, median: 12.0, lossrate: 0.0 },
        },
      },
    };
  });

  it('GET /v2/quality returns normalized latency and health summary', async () => {
    const res = await simulateRequest(app, 'GET', '/v2/quality');
    assert.equal(res.status, 200);
    assert.equal(res.body.available, true);
    assert.equal(res.body.summary.pingLatencyMs, 12.5);
    assert.equal(res.body.summary.status, 'healthy');
    assert.equal(res.body.wans.length, 1);
  });

  it('GET /v2/network/quality alias works identically', async () => {
    const res = await simulateRequest(app, 'GET', '/v2/network/quality');
    assert.equal(res.status, 200);
    assert.equal(res.body.available, true);
    assert.equal(res.body.summary.pingLatencyMs, 12.5);
  });
});

describe('Events Routes (src/routes/events.js)', () => {
  let app;
  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use(eventsRouter);
  });

  it('GET /v2/events returns available: false safely when box is offline/unpaired', async () => {
    const res = await simulateRequest(app, 'GET', '/v2/events');
    assert.equal(res.status, 200);
    assert.equal(res.body.available, false);
    assert.equal(res.body.count, 0);
    assert.deepEqual(res.body.events, []);
  });
});
