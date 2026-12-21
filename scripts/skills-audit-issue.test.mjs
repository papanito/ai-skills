import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isAuditIssue,
  publishIssue,
  renderIssueBody,
  shouldFileIssue,
} from './skills-audit-issue.mjs';

test('files an issue when either audit tool fails', () => {
  assert.equal(shouldFileIssue({ skillCheckStatus: 0, skillDoctorStatus: 0 }), false);
  assert.equal(shouldFileIssue({ skillCheckStatus: 1, skillDoctorStatus: 0 }), true);
  assert.equal(shouldFileIssue({ skillCheckStatus: 0, skillDoctorStatus: 1 }), true);
  assert.equal(shouldFileIssue({ skillCheckStatus: 1, skillDoctorStatus: 1 }), true);
});

test('renders a fast-route issue body without a Spec line', () => {
  const body = renderIssueBody({
    date: '2026-12-21',
    commitSha: 'abc1234',
    pipelineUrl: 'https://gitlab.com/papanito/ai-skills/-/pipelines/9',
    skillCheck: {
      status: 1,
      json: {
        summary: { skillCount: 34, errorCount: 1, warningCount: 0 },
        diagnostics: [
          {
            file: 'skills/broken/SKILL.md',
            line: 3,
            severity: 'error',
            ruleId: 'frontmatter.description_required',
            message: 'description is required',
          },
        ],
      },
    },
    skillDoctor: {
      status: 1,
      json: {
        passed: false,
        failures: { security: 0, conflicts: 0, contextOverBudget: true },
        summary: { resources: 34, issues: 1, high: 0, medium: 0, low: 0, conflicts: 0 },
        context: { totalEstimatedTokens: 4100, budgetTokens: 3500, overBudget: true },
      },
    },
  });

  assert.match(body, /^## What is wrong$/m);
  assert.match(body, /^## Out of scope$/m);
  assert.match(body, /^## What a person can observe afterwards$/m);
  assert.doesNotMatch(body, /^Spec:/m);
  assert.match(body, /skills\/broken\/SKILL\.md/);
  assert.match(body, /frontmatter\.description_required/);
  assert.match(body, /4,100 startup tokens/);
  assert.match(body, /3,500/);
  assert.match(body, /exits 0/);
});

test('adds a separate criterion for security failures alongside context budget', () => {
  const body = renderIssueBody({
    date: '2026-12-21',
    skillCheck: { status: 0, json: {} },
    skillDoctor: {
      status: 1,
      json: {
        passed: false,
        failures: { security: 1, conflicts: 0, contextOverBudget: true },
        summary: { high: 1, conflicts: 0 },
        context: { totalEstimatedTokens: 4100, budgetTokens: 3500, overBudget: true },
      },
    },
  });

  assert.match(body, /reports at most 3,500 startup tokens/);
  assert.match(body, /reports no high security findings/);
});

test('recognises an open audit issue by title prefix', () => {
  assert.equal(isAuditIssue({ title: 'Skills audit: weekly findings' }), true);
  assert.equal(isAuditIssue({ title: 'Split agents/AGENTS.md' }), false);
});

test('creates the fast-route issue and sets route::fast before factory', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body });
    if (calls.length === 1) {
      return jsonResponse([]);
    }
    if (calls.length === 2) {
      return jsonResponse({ iid: 17, web_url: 'https://gitlab.com/papanito/ai-skills/-/issues/17' });
    }
    return jsonResponse({ iid: 17 });
  };

  const result = await publishIssue({
    apiUrl: 'https://gitlab.com/api/v4',
    projectId: '81022216',
    token: 'test-token',
    title: 'Skills audit: weekly findings',
    body: 'body text',
    fetchImpl: fakeFetch,
  });

  assert.equal(result.action, 'created');
  assert.equal(result.issue.iid, 17);
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST', 'PUT']);
  const create = JSON.parse(calls[1].body);
  assert.equal(create.labels, 'route::fast');
  assert.equal(create.title, 'Skills audit: weekly findings');
  const label = JSON.parse(calls[2].body);
  assert.equal(label.add_labels, 'factory');
  assert.doesNotMatch(calls[2].body, /factory::/);
});

test('skips when an open audit issue exists', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET' });
    return jsonResponse([
      { iid: 4, title: 'Skills audit: weekly findings', state: 'opened' },
    ]);
  };

  const result = await publishIssue({
    apiUrl: 'https://gitlab.com/api/v4',
    projectId: '81022216',
    token: 'test-token',
    title: 'Skills audit: weekly findings',
    body: 'body text',
    fetchImpl: fakeFetch,
  });

  assert.equal(result.action, 'skipped');
  assert.equal(result.issue.iid, 4);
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
