const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('../scripts/audit-policy.cjs');
test('Audit requires a complete clean report without exceptions', () => {
  const metadata = { vulnerabilities: { total: 0 } };
  assert.ok(evaluate({ metadata, vulnerabilities: {} }).accepted);
  assert.ok(!evaluate({ metadata, vulnerabilities: { picomatch: {} } }).accepted);
  assert.ok(!evaluate({ metadata: {}, vulnerabilities: {} }).accepted);
  assert.throws(() => evaluate({ error: {} }));
});
