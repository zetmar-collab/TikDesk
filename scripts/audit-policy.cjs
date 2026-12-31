function evaluate(audit) {
  if (
    !audit?.vulnerabilities ||
    !audit.metadata ||
    audit.error ||
    Array.isArray(audit.vulnerabilities) ||
    typeof audit.vulnerabilities !== 'object'
  )
    throw new Error('Nie otrzymano poprawnego raportu npm audit.');
  return {
    accepted: Object.keys(audit.vulnerabilities).length === 0 && audit.metadata.vulnerabilities?.total === 0,
  };
}
if (require.main === module) {
  const fs = require('node:fs');
  const { spawnSync } = require('node:child_process');
  if (!process.env.npm_execpath) throw new Error('Uruchom przez npm run audit:security.');
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'audit', '--json'], {
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  const audit = JSON.parse(result.stdout);
  fs.mkdirSync('artifacts', { recursive: true });
  fs.writeFileSync('artifacts/npm-audit.json', JSON.stringify(audit, null, 2));
  const outcome = evaluate(audit);
  if (!outcome.accepted) {
    console.error('Nierozwiązane alerty bezpieczeństwa. Szczegóły: artifacts/npm-audit.json');
    process.exitCode = 1;
  } else console.log('npm audit: 0 alertów.');
}
module.exports = { evaluate };
