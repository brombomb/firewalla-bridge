import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleStatus, pauseCommand, resumeCommand } from '../src/utils/rules.js';

test('ruleStatus reads the box disabled flag', () => {
  assert.equal(ruleStatus({ disabled: '1' }), 'paused');
  assert.equal(ruleStatus({ disabled: 1 }), 'paused');
  assert.equal(ruleStatus({ disabled: '0' }), 'active');
  assert.equal(ruleStatus({}), 'active');
});

test('indefinite pause uses policy:disable', () => {
  assert.deepEqual(pauseCommand('718', ''), ['policy:disable', { policyID: '718' }]);
});

test('timed pause updates the rule by pid', () => {
  assert.deepEqual(pauseCommand('718', 1800000000), [
    'policy:update',
    { pid: '718', disabled: 1, idleTs: 1800000000 },
  ]);
});

test('resume uses policy:enable', () => {
  assert.deepEqual(resumeCommand('718'), ['policy:enable', { policyID: '718' }]);
});
