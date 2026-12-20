// Runs the REAL script from door-tag-check.yml against a mocked GitHub. `node tests/door-batch.test.js`
const fs = require('fs'), path = require('path');
const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/door-tag-check.yml'), 'utf8');
const m = yml.match(/script: \|\n([\s\S]*)$/);
const src = m[1].split('\n').map(l => l.replace(/^ {12}/, '')).join('\n');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('github', 'context', 'core', 'process', 'Buffer', src);

const T0 = Date.parse('2026-12-17T20:00:00Z');
function world(o = {}) {
  const w = {
    labels: ['door:one-way'], head: 'abc1234def', reviews: [], policy: true,
    issueBody: '- [ ] repoX#5 @ abc1234\n', issueUser: 'petebeke-agent[bot]',
    reactions: [{ user: { login: 'petebeke', type: 'User' }, created_at: '2026-12-17T21:00:00Z' }],
    edits: [], comments: [], approvers: 'petebeke\n', ...o };
  const failed = [], infos = [];
  const github = {
    rest: {
      pulls: { get: async () => ({ data: { labels: w.labels.map(name => ({ name })), head: { sha: w.head },
        base: { ref: 'main' }, changed_files: 1, body: 'Reversible because: x' } }), listReviews: 'LR', listFiles: 'LF' },
      repos: { getContent: async ({ path }) => ({ data: { content: Buffer.from(path.endsWith('approvers.txt') ? w.approvers : '```two-way\ndocs/**\n```\n').toString('base64') } }) },
      issues: { listForRepo: async () => ({ data: [{ number: 9, title: w.title || 'Batch for 17 Dec', body: w.issueBody, user: { login: w.issueUser } }] }), listComments: 'LC' },
      reactions: { listForIssue: 'RX' },
    },
    paginate: async (fn) => fn === 'LR' ? w.reviews : fn === 'RX' ? w.reactions : fn === 'LC' ? w.comments : fn === 'LF' ? (w.files || [{ filename: 'app.py', status: 'modified' }]) : [],
    graphql: async (q) => q.includes('userContentEdits')
      ? ({ repository: { issue: { userContentEdits: { nodes: w.edits } } } })
      : ({ repository: { issues: { nodes: [{ number: 9, title: w.title || 'Batch for 17 Dec', body: w.issueBody,
          author: { login: w.issueUser.replace('[bot]', '') } }] } } }),
  };
  const core = { setFailed: s => failed.push(s), info: s => infos.push(s) };
  const context = { repo: { owner: 'petebeke', repo: 'repoX' }, payload: { pull_request: { number: 5 } } };
  return { github, core, context, failed, infos, env: { DOOR_POLICY: String(w.policy) } };
}
async function t(name, o, expectOk) {
  const x = world(o);
  await run(x.github, x.context, x.core, { env: x.env }, Buffer);
  const ok = x.failed.length === 0;
  console.log((ok === expectOk ? 'PASS ' : 'FAIL ') + name + (ok === expectOk ? '' : '  -> ' + JSON.stringify(x.failed)));
  if (ok !== expectOk) process.exitCode = 1;
}
const U = (login, type = 'User') => ({ login, type });
(async () => {
  // Digest mode (owner ruling 2026-12-20, supersedes I2/I3): there is no tappable batch. Non-gate PRs merge on green;
  // only GATE files need the owner's individual review. The former batch-issue/reaction cases are retired.
  await t('digest mode: a non-gate PR passes without any approval', {}, true);
  await t('digest mode: a non-gate PR with no approval passes on a two-way label too', { labels: ['door:two-way'] }, true);
  for (const f of ['.github/workflows/door-check.yml', '.github/workflows/door-tag-check.yml', '.github/door-classification.md', '.github/door-approvers.txt'])
    await t('gate file never auto-merges (needs individual owner review): ' + f, { files: [{ filename: f, status: 'modified' }] }, false);
  await t('gate file renamed away never auto-merges (needs individual owner review)', { files: [{ filename: 'x.yml', previous_filename: '.github/workflows/door-check.yml', status: 'renamed' }] }, false);
  await t('incomplete file list: held', { files: [] }, false);
  await t('gate file with a real review approval still works', { files: [{ filename: '.github/door-approvers.txt', status: 'modified' }], reactions: [], reviews: [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }] }, true);
  await t('a real review approval still works', { reactions: [], reviews: [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }] }, true);
  const R = (login, type) => ({ user: U(login, type), state: 'APPROVED', commit_id: 'abc1234def' });
  const APP = R('petebeke-agent[bot]', 'Bot');
  const G = [{ filename: '.github/door-approvers.txt', status: 'modified' }]; // identity checks only bite on GATE PRs
  await t('App-only approval, strict, App listed as approver: held', { files: G, reactions: [], reviews: [APP], approvers: 'petebeke\npetebeke-agent[bot]\n' }, false);
  await t('App-only approval, non-strict caller: held', { files: G, policy: false, reactions: [], reviews: [APP] }, false);
  await t('another human, non-strict caller: held', { files: G, policy: false, reactions: [], reviews: [R('mallory')] }, false);
  await t('owner login as Bot review: held', { files: G, policy: false, reactions: [], reviews: [R('petebeke', 'Bot')] }, false);
  await t('owner review, non-strict caller: ok', { files: G, policy: false, reactions: [], reviews: [R('petebeke')] }, true);
    const A = [{ filename: '.github/door-approvers.txt', status: 'modified' }];
  const OK = [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }];
  for (const who of ['petebeke-agent[bot]', 'petebeke-agent', 'mallory'])
    await t('adding an approver other than the owner is rejected even with owner approval: ' + who,
      { files: A, reviews: OK, approvers: 'petebeke\n' + who + '\n' }, false);
  await t('the same addition is rejected on a two-way PR', { labels: ['door:two-way'], files: A, approvers: 'petebeke\npetebeke-agent[bot]\n' }, false);
  await t('removing the App from the list passes with owner approval', { files: A, reviews: OK, approvers: '# owner only\npetebeke\n' }, true);
})();
