#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TITLE = 'Skills audit: weekly findings';
const MARKER = '<!-- skills-audit-issue -->';
const BUDGET_TOKENS = 3500;
const CHECK = ['--yes', 'skill-check@1.2.0', 'check', '.', '--no-security-scan'];
const DOCTOR = [
  '--yes',
  '@evilstar2025/skill-doctor@0.7.1',
  'check',
  '--scope',
  'project',
  '--fail-on',
  'high',
  '--budget-tokens',
  String(BUDGET_TOKENS),
];

export function shouldFileIssue({ skillCheckStatus, skillDoctorStatus }) {
  return skillCheckStatus !== 0 || skillDoctorStatus !== 0;
}

export function isAuditIssue(issue) {
  return (
    (issue.title ?? '').startsWith('Skills audit:') ||
    (issue.description ?? '').includes(MARKER)
  );
}

export function renderIssueBody({
  date,
  commitSha,
  pipelineUrl,
  skillCheck,
  skillDoctor,
}) {
  const wrong = [];
  const criteria = [];

  if (skillCheck.status !== 0) {
    const summary = skillCheck.json?.summary ?? {};
    const errors = (skillCheck.json?.diagnostics ?? []).filter(
      (diagnostic) => diagnostic.severity === 'error',
    );
    wrong.push(
      `- \`skill-check@1.2.0\`: ${summary.errorCount ?? errors.length} error(s), ${
        summary.skillCount ?? 'unknown'
      } skill(s) (exit ${skillCheck.status}).`,
    );
    for (const error of errors) {
      wrong.push(
        `  - \`${error.file}${error.line ? `:${error.line}` : ''}\` — **${
          error.severity
        }** \`${error.ruleId}\`: ${error.message}`,
      );
    }
    if (errors.length === 0) {
      wrong.push(`  - No parseable diagnostics. Output: ${snippet(skillCheck)}`);
    }
    criteria.push(
      '`npx --yes skill-check@1.2.0 check . --no-security-scan` exits 0 with no errors.',
    );
  }

  if (skillDoctor.status !== 0) {
    const failures = skillDoctor.json?.failures ?? {};
    const summary = skillDoctor.json?.summary ?? {};
    const context = skillDoctor.json?.context ?? {};
    const details = [];
    const contextOver = failures.contextOverBudget || context.overBudget;
    const securityFailed = (failures.security ?? 0) > 0 || (summary.high ?? 0) > 0;
    const conflictsFailed =
      (failures.conflicts ?? 0) > 0 || (summary.conflicts ?? 0) > 0;
    if (contextOver) {
      details.push(
        `context over budget: ${formatNumber(context.totalEstimatedTokens)} startup tokens against a ${formatNumber(
          context.budgetTokens ?? BUDGET_TOKENS,
        )} budget`,
      );
      criteria.push(
        `\`npx --yes @evilstar2025/skill-doctor@0.7.1 check --scope project --fail-on high --budget-tokens ${BUDGET_TOKENS}\` reports at most ${formatNumber(
          BUDGET_TOKENS,
        )} startup tokens (currently ${formatNumber(
          context.totalEstimatedTokens,
        )}) and exits 0.`,
      );
    }
    if (securityFailed) {
      details.push(`${summary.high ?? failures.security} high security finding(s)`);
    }
    if (conflictsFailed) {
      details.push(`${failures.conflicts ?? summary.conflicts} conflict(s)`);
    }
    if (!contextOver && !securityFailed && !conflictsFailed) {
      details.push(`audit check failed. Output: ${snippet(skillDoctor)}`);
      criteria.push(
        `\`npx --yes @evilstar2025/skill-doctor@0.7.1 check --scope project --fail-on high --budget-tokens ${BUDGET_TOKENS}\` exits 0.`,
      );
    }
    if (securityFailed || conflictsFailed) {
      criteria.push(
        `\`npx --yes @evilstar2025/skill-doctor@0.7.1 check --scope project --fail-on high --budget-tokens ${BUDGET_TOKENS}\` reports no high security findings and no conflicts and exits 0.`,
      );
    }
    wrong.push(
      `- \`@evilstar2025/skill-doctor@0.7.1\`: ${details.join('; ')} (exit ${skillDoctor.status}).`,
    );
  }

  const context = [];
  if (commitSha) {
    context.push(`commit \`${commitSha.slice(0, 8)}\``);
  }
  if (pipelineUrl) {
    context.push(`pipeline ${pipelineUrl}`);
  }
  const contextLine = context.length ? ` (${context.join(', ')})` : '';

  return `## What is wrong

The weekly repo skills audit failed on ${date}${contextLine}.

${wrong.join('\n')}

Reproduce:

\`\`\`sh
npx --yes skill-check@1.2.0 check . --no-security-scan --format text
npx --yes @evilstar2025/skill-doctor@0.7.1 check --scope project --fail-on high --budget-tokens ${BUDGET_TOKENS}
\`\`\`

## Out of scope

- Installed skills outside this repository (\`~/.config\`, \`~/.agents\`) and upstream resources in \`catalog.yml\`.
- Changes to the CI configuration, audit thresholds or unrelated skills.
- Merging the change; the human merges.

## What a person can observe afterwards

${criteria.map((criterion, index) => `${index + 1}. ${criterion}`).join('\n')}

${MARKER}
`;
}

export async function publishIssue({
  apiUrl,
  projectId,
  token,
  title,
  body,
  fetchImpl = fetch,
}) {
  const base = `${apiUrl.replace(/\/$/, '')}/projects/${encodeURIComponent(projectId)}`;
  const auth = { 'PRIVATE-TOKEN': token };
  const jsonHeaders = { ...auth, 'Content-Type': 'application/json' };

  const listResponse = await fetchImpl(`${base}/issues?state=opened&per_page=100`, {
    headers: auth,
  });
  const issues = await parseResponse(listResponse, 'list open issues');
  const existing = issues.find((issue) => isAuditIssue(issue));
  if (existing) {
    return { action: 'skipped', issue: existing };
  }

  const createResponse = await fetchImpl(`${base}/issues`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ title, description: body, labels: 'route::fast' }),
  });
  const created = await parseResponse(createResponse, 'create issue');

  const labelResponse = await fetchImpl(`${base}/issues/${created.iid}`, {
    method: 'PUT',
    headers: jsonHeaders,
    body: JSON.stringify({ add_labels: 'factory' }),
  });
  const labelled = await parseResponse(labelResponse, 'add factory label');
  return { action: 'created', issue: { ...created, ...labelled } };
}

function runTool(args) {
  const result = spawnSync('npx', args, { encoding: 'utf8' });
  let json = null;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    json = null;
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    json,
  };
}

async function parseResponse(response, action) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${action} failed (${response.status}): ${text.slice(0, 500)}`);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${action} returned non-JSON: ${text.slice(0, 500)}`);
  }
}

function formatNumber(value) {
  return Number(value ?? 0).toLocaleString('en-US');
}

function snippet(result) {
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
  return output.slice(0, 500) || '(no output)';
}

async function main() {
  const skillCheck = runTool([...CHECK, '--format', 'json']);
  const skillDoctor = runTool([...DOCTOR, '--json']);

  if (
    !shouldFileIssue({
      skillCheckStatus: skillCheck.status,
      skillDoctorStatus: skillDoctor.status,
    })
  ) {
    console.log('skills audit: clean');
    return;
  }

  const token = process.env.SKILLS_AUDIT_TOKEN;
  const projectId = process.env.CI_PROJECT_ID;
  if (!token) {
    throw new Error('SKILLS_AUDIT_TOKEN is not set');
  }
  if (!projectId) {
    throw new Error('CI_PROJECT_ID is not set');
  }

  const body = renderIssueBody({
    date: new Date().toISOString().slice(0, 10),
    commitSha: process.env.CI_COMMIT_SHA,
    pipelineUrl: process.env.CI_PIPELINE_URL,
    skillCheck,
    skillDoctor,
  });
  const result = await publishIssue({
    apiUrl: process.env.CI_API_V4_URL ?? 'https://gitlab.com/api/v4',
    projectId,
    token,
    title: TITLE,
    body,
  });
  const url = result.issue.web_url ?? `#${result.issue.iid}`;
  console.log(`skills audit: ${result.action} ${url}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`skills audit: ${error.message}`);
    process.exit(1);
  });
}
