// Runs the REAL script from one-batch.yml against a mocked GitHub. `node tests/one-batch.test.js`
const fs = require('fs'), path = require('path');
const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/one-batch.yml'), 'utf8');
const src = yml.match(/script: \|\n([\s\S]*)$/)[1].split('\n').map(l => l.replace(/^ {12}/, '')).join('\n');
const run = new (Object.getPrototypeOf(async function () {}).constructor)('github', 'context', src);
const APP = { login: 'petebeke-agent[bot]', type: 'Bot' }, OWNER = { login: 'petebeke', type: 'User' };
const iss = (number, created_at, extra = {}) => ({ number, created_at, title: 'Batch for x', state: 'open', user: APP, ...extra });
async function t(name, older, fresh, refused, closedOld) {
  const calls = [];
  const github = { paginate: async () => older, rest: { issues: { listForRepo: 1,
    createComment: async a => calls.push(['comment', a.issue_number]), update: async a => calls.push([a.state_reason, a.issue_number]) } } };
  await run(github, { repo: { owner: 'petebeke', repo: '.github' }, payload: { issue: fresh } });
  const gotRefused = calls.some(c => c[0] === 'not_planned');
  const gotOld = calls.filter(c => c[0] === 'completed').map(c => c[1]);
  const ok = gotRefused === refused && JSON.stringify(gotOld) === JSON.stringify(closedOld);
  console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) process.exitCode = 1;
}
(async () => {
  const yesterday = iss(1, '2026-12-19T18:05:00Z');
  await t('noon batch is accepted and closes the older one', [yesterday], iss(2, '2026-12-20T18:05:00Z'), false, [1]);
  await t('a second batch the same day is refused', [iss(2, '2026-12-20T18:05:00Z')], iss(3, '2026-12-20T20:00:00Z'), true, []);
  await t('a batch before noon Central is refused', [yesterday], iss(2, '2026-12-20T15:00:00Z'), true, []);
  await t('a refused or pre-noon batch does not block the noon one', [iss(2, '2026-12-20T15:00:00Z', { state: 'closed', state_reason: 'not_planned' })], iss(3, '2026-12-20T18:10:00Z'), false, []);
  await t('the owner is never refused', [iss(2, '2026-12-20T18:05:00Z')], iss(3, '2026-12-20T20:00:00Z', { user: OWNER }), false, [2]);
})();
