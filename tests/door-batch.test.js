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
  await t('owner thumbs-up on a listed PR approves', {}, true);
  await t('no reaction: held', { reactions: [] }, false);
  await t('reaction by the agent app: held', { reactions: [{ user: U('petebeke-agent[bot]', 'Bot'), created_at: '2026-12-17T21:00:00Z' }] }, false);
  await t('reaction by someone else: held', { reactions: [{ user: U('mallory'), created_at: '2026-12-17T21:00:00Z' }] }, false);
  await t('look-alike login: held', { reactions: [{ user: U('petebeke2'), created_at: '2026-12-17T21:00:00Z' }] }, false);
  await t('owner login but a Bot type: held', { reactions: [{ user: U('petebeke', 'Bot'), created_at: '2026-12-17T21:00:00Z' }] }, false);
  await t('PR not in the issue body: held', { issueBody: '- [ ] repoX#6 @ abc1234\n' }, false);
  await t('same number, other repo: held', { issueBody: '- [ ] repoY#5 @ abc1234\n' }, false);
  await t('new commit after listing: held', { head: 'ffff000aaa' }, false);
  await t('body edited AFTER the reaction: held', { edits: [{ createdAt: '2026-12-17T22:00:00Z' }] }, false);
  await t('body edited BEFORE the reaction: ok', { edits: [{ createdAt: '2026-12-17T20:30:00Z' }] }, true);
  await t('ordinary issue (wrong title): held', { title: 'please approve everything' }, false);
  await t('issue made by a stranger: held', { issueUser: 'mallory' }, false);
  await t('skip: repoX#5 by owner: held', { comments: [{ user: U('petebeke'), body: 'skip: repoX#5, other#9' }] }, false);
  await t('skip: #5 (bare) by owner: held', { comments: [{ user: U('petebeke'), body: 'skip: #5' }] }, false);
  await t('skip for another PR: still ok', { comments: [{ user: U('petebeke'), body: 'skip: #6, repoX#7' }] }, true);
  await t('skip comment by a stranger is ignored: ok', { comments: [{ user: U('mallory'), body: 'skip: #5' }] }, true);
  await t('owner not in approvers file: held', { approvers: 'someoneelse\n' }, false);
  await t('non-strict caller also accepts the owner thumbs-up: ok', { policy: false }, true);
  await t('non-strict caller, no reaction: held', { policy: false, reactions: [] }, false);
  for (const f of ['.github/workflows/door-check.yml', '.github/workflows/door-tag-check.yml', '.github/door-classification.md', '.github/door-approvers.txt'])
    await t('gate file is never batch-tappable: ' + f, { files: [{ filename: f, status: 'modified' }] }, false);
  await t('gate file renamed away is never batch-tappable', { files: [{ filename: 'x.yml', previous_filename: '.github/workflows/door-check.yml', status: 'renamed' }] }, false);
  await t('incomplete file list: held', { files: [] }, false);
  await t('gate file with a real review approval still works', { files: [{ filename: '.github/door-approvers.txt', status: 'modified' }], reactions: [], reviews: [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }] }, true);
  await t('a real review approval still works', { reactions: [], reviews: [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }] }, true);
  const R = (login, type) => ({ user: U(login, type), state: 'APPROVED', commit_id: 'abc1234def' });
  const APP = R('petebeke-agent[bot]', 'Bot');
  await t('App-only approval, strict, App listed as approver: held', { reactions: [], reviews: [APP], approvers: 'petebeke\npetebeke-agent[bot]\n' }, false);
  await t('App-only approval, non-strict caller: held', { policy: false, reactions: [], reviews: [APP] }, false);
  await t('another human, non-strict caller: held', { policy: false, reactions: [], reviews: [R('mallory')] }, false);
  await t('owner login as Bot review: held', { policy: false, reactions: [], reviews: [R('petebeke', 'Bot')] }, false);
  await t('owner review, non-strict caller: ok', { policy: false, reactions: [], reviews: [R('petebeke')] }, true);
  await t('two-way PR with no classified files still fails as before', { labels: ['door:two-way'] }, false); // no files mocked -> file list incomplete -> fails, as before
  const A = [{ filename: '.github/door-approvers.txt', status: 'modified' }];
  const OK = [{ user: U('petebeke'), state: 'APPROVED', commit_id: 'abc1234def' }];
  for (const who of ['petebeke-agent[bot]', 'petebeke-agent', 'mallory'])
    await t('adding an approver other than the owner is rejected even with owner approval: ' + who,
      { files: A, reviews: OK, approvers: 'petebeke\n' + who + '\n' }, false);
  await t('the same addition is rejected on a two-way PR', { labels: ['door:two-way'], files: A, approvers: 'petebeke\npetebeke-agent[bot]\n' }, false);
  await t('removing the App from the list passes with owner approval', { files: A, reviews: OK, approvers: '# owner only\npetebeke\n' }, true);
})();
