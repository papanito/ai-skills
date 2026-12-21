import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildReviewPrompt,
  chunkSkills,
  isContentReviewIssue,
  parseFindings,
  publishContentReviewIssue,
  renderReviewIssue,
} from './skills-content-review.mjs';

test('chunks skills by size without splitting a skill', () => {
  const skills = [
    { path: 'skills/a/SKILL.md', content: 'a'.repeat(30) },
    { path: 'skills/b/SKILL.md', content: 'b'.repeat(30) },
    { path: 'skills/c/SKILL.md', content: 'c'.repeat(30) },
  ];

  const chunks = chunkSkills(skills, 65);

  assert.equal(chunks.length, 2);
  assert.deepEqual(
    chunks.map((chunk) => chunk.map((skill) => skill.path)),
    [
      ['skills/a/SKILL.md', 'skills/b/SKILL.md'],
      ['skills/c/SKILL.md'],
    ],
  );
});

test('builds a prompt with the rubric, skill body and mechanical findings', () => {
  const prompt = buildReviewPrompt({
    chunk: [{ path: 'skills/demo/SKILL.md', content: 'Step one.' }],
    mechanical: {
      skillCheck: { summary: { errorCount: 0, warningCount: 1 } },
      skillDoctor: { summary: { resources: 1 }, context: { totalEstimatedTokens: 40 } },
    },
    chunkIndex: 1,
    chunkCount: 2,
  });

  assert.match(prompt, /trigger/i);
  assert.match(prompt, /stale/i);
  assert.match(prompt, /removal/i);
  assert.match(prompt, /skills\/demo\/SKILL\.md/);
  assert.match(prompt, /Step one\./);
  assert.match(prompt, /"warningCount":1/);
  assert.match(prompt, /chunk 1 of 2/);
});

test('parses findings from fenced JSON and normalises severity', () => {
  const findings = parseFindings(`\`\`\`json
{"findings":[{"skill":"skills/demo/SKILL.md","severity":"HIGH","category":"trigger","summary":"Too vague","evidence":"description is generic"}]}
\`\`\``);

  assert.deepEqual(findings, [
    {
      skill: 'skills/demo/SKILL.md',
      severity: 'high',
      category: 'trigger',
      summary: 'Too vague',
      evidence: 'description is generic',
    },
  ]);
});

test('rejects a model response that is not findings JSON', () => {
  assert.throws(() => parseFindings('not json'), /findings JSON/);
  assert.throws(() => parseFindings('{"message":"no"}'), /findings JSON/);
});

test('renders a review report with findings and the marker', () => {
  const body = renderReviewIssue({
    date: '2026-12-21',
    commitSha: 'abc1234',
    pipelineUrl: 'https://gitlab.com/papanito/ai-skills/-/pipelines/9',
    model: 'glm-5.4',
    findings: [
      {
        skill: 'skills/demo/SKILL.md',
        severity: 'high',
        category: 'stale',
        summary: 'References a removed command',
        evidence: 'step 3 uses the old flag',
      },
    ],
    mechanical: {
      skillCheck: { summary: { errorCount: 0, warningCount: 1 } },
      skillDoctor: { summary: { resources: 34 }, context: { totalEstimatedTokens: 40 } },
    },
  });

  assert.match(body, /^## Skills content review$/m);
  assert.match(body, /skills\/demo\/SKILL\.md/);
  assert.match(body, /References a removed command/);
  assert.match(body, /step 3 uses the old flag/);
  assert.match(body, /skill-check: 0 error\(s\), 1 warning\(s\)/);
  assert.match(body, /<!-- skills-content-review -->/);
});

test('recognises an open content-review issue', () => {
  assert.equal(isContentReviewIssue({ title: 'Skills content review: findings' }), true);
  assert.equal(isContentReviewIssue({ title: 'Skills audit: weekly findings' }), false);
});

test('creates an unlabelled report issue when no open review exists', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body });
    if (calls.length === 1) return jsonResponse([]);
    return jsonResponse({ iid: 22, web_url: 'https://gitlab.com/papanito/ai-skills/-/issues/22' });
  };

  const result = await publishContentReviewIssue({
    apiUrl: 'https://gitlab.com/api/v4',
    projectId: '81022216',
    token: 'test-token',
    title: 'Skills content review: findings',
    body: 'report',
    fetchImpl: fakeFetch,
  });

  assert.equal(result.action, 'created');
  assert.equal(result.issue.iid, 22);
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST']);
  const create = JSON.parse(calls[1].body);
  assert.equal(create.title, 'Skills content review: findings');
  assert.equal(create.description, 'report');
  assert.doesNotMatch(calls[1].body, /route::fast|factory/);
});

test('skips when an open content-review issue exists', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ method: options.method ?? 'GET' });
    return jsonResponse([
      { iid: 8, title: 'Skills content review: findings', description: '' },
    ]);
  };

  const result = await publishContentReviewIssue({
    apiUrl: 'https://gitlab.com/api/v4',
    projectId: '81022216',
    token: 'test-token',
    title: 'Skills content review: findings',
    body: 'report',
    fetchImpl: fakeFetch,
  });

  assert.equal(result.action, 'skipped');
  assert.equal(result.issue.iid, 8);
  assert.equal(calls.length, 1);
});

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    async text() {
      return JSON.stringify(body);
    },
    async json() {
      return body;
    },
  };
}
