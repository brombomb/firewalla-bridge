/**
 * Box commands and state for policy rules.
 * Command names and fields follow controllers/netbot.js in firewalla/firewalla.
 */

/** The box marks a paused rule with `disabled`, as a string or a number. */
export function ruleStatus(rule) {
  return String(rule.disabled) === '1' ? 'paused' : 'active';
}

/**
 * `policy:disable` cannot carry an end time, so a timed pause goes through
 * `policy:update`, which identifies the rule by `pid`.
 */
export function pauseCommand(ruleId, idleTs) {
  if (idleTs) {
    return ['policy:update', { pid: ruleId, disabled: 1, idleTs }];
  }
  return ['policy:disable', { policyID: ruleId }];
}

export function resumeCommand(ruleId) {
  return ['policy:enable', { policyID: ruleId }];
}
