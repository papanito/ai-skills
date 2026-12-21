#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TITLE = 'Skills content review: findings';
const MARKER = '<!-- skills-content-review -->';
const DEFAULT_MODEL = 'glm-5.4';
const DEFAULT_API_URL = 'https://ollama.com/v1';
const MAX_CHUNK_CHARS = 40000;

const SYSTEM_PROMPT = `You review coding-agent skill files for content quality.
Return only JSON in this shape:
{"findings":[{"skill":"skills/<name>/SKILL.md","severity":"high|medium|low","category":"trigger|clarity|examples|stale|overlap|filler|removal","summary":"short finding","evidence":"concrete quote or observation"}]}
Use an empty findings array when the skills are sound. Do not invent findings.`;

export function chunkSkills(skills, maxChars = MAX_CHUNK_CHARS) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const skill of skills) {
    if (current.length > 0 && size + skill.content.length > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(skill);
    size += skill.content.length;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export function buildReviewPrompt({ chunk, mechanical, chunkIndex, chunkCount }) {
  const skills = chunk
    .map((skill) => `### ${skill.path}\n\n${skill.content}`)
    .join('\n\n');
  return `Review chunk ${chunkIndex} of ${chunkCount} of the repository skills.

Rubric:
- trigger: description names what the skill does and when to use it.
- clarity: steps are concrete and actionable.
- examples: useful concrete examples or gotchas where they help.
- stale: references, commands or facts likely outdated.
- overlap: duplicate or conflicting guidance with another skill.
- filler: generic advice or padding that does not help.
- removal: candidate for removal because it duplicates other guidance or is rarely useful.

Do not repeat the mechanical findings below; use them as context only.
Mechanical findings: ${JSON.stringify(mechanical ?? {})}

Skills:
${skills}`;
}

export function parseFindings(content) {
  const text = String(content ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('model response is not findings JSON');
  }
  if (!parsed || !Array.isArray(parsed.findings)) {
    throw new Error('model response is not findings JSON');
  }
  return parsed.findings
    .filter((finding) => finding && typeof finding.skill === 'string' && typeof finding.summary === 'string')
    .map((finding) => {
      const severity = ['high', 'medium', 'low'].includes(String(finding.severity).toLowerCase())
        ? String(finding.severity).toLowerCase()
        : 'medium';
      return {
        skill: finding.skill,
        severity,
        category: typeof finding.category === 'string' ? finding.category : 'general',
        summary: finding.summary,
        evidence: typeof finding.evidence === 'string' ? finding.evidence : '',
      };
    });
}

export function renderReviewIssue({
  date,
  commitSha,
  pipelineUrl,
  model,
  findings,
  mechanical,
}) {
  const context = [
    commitSha ? `commit \`${commitSha.slice(0, 8)}\`` : '',
    pipelineUrl ? `pipeline ${pipelineUrl}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const contextLine = context ? ` (${context})` : '';
  const skillCheck = mechanical?.skillCheck?.summary ?? {};
  const skillDoctor = mechanical?.skillDoctor?.summary ?? {};
  const tokens = mechanical?.skillDoctor?.context?.totalEstimatedTokens;

  const lines = [
    '## Skills content review',
    '',
    `The scheduled content review of \`skills/*/SKILL.md\` ran on ${date}${contextLine} with model \`${model}\`.`,
    '',
    `Found ${findings.length} finding(s).`,
    '',
  ];

  for (const severity of ['high', 'medium', 'low']) {
    const group = findings.filter((finding) => finding.severity === severity);
    if (group.length === 0) continue;
    lines.push(`### ${severity[0].toUpperCase()}${severity.slice(1)}`, '');
    for (const finding of group) {
      lines.push(
        `- \`${finding.skill}\` — **${finding.category}**: ${finding.summary}`,
        `  - Evidence: ${finding.evidence || 'not provided'}`,
      );
    }
    lines.push('');
  }

  lines.push(
    '### Mechanical snapshot',
    '',
    `- skill-check: ${skillCheck.errorCount ?? 0} error(s), ${skillCheck.warningCount ?? 0} warning(s)`,
    `- skill-doctor: ${skillDoctor.resources ?? 0} resource(s), ${
      tokens ?? 0
    } startup tokens`,
    '',
    '## Out of scope',
    '',
    '- Editing skills automatically; this report is for human review.',
    '- Factory hand-off labels; a human decides whether to hand off a finding.',
    '',
    MARKER,
    '',
  );
  return lines.join('\n');
}

export function isContentReviewIssue(issue) {
  return (
    (issue.title ?? '').startsWith('Skills content review:') ||
    (issue.description ?? '').includes(MARKER)
  );
}

export async function publishContentReviewIssue({
  apiUrl,
  projectId,
  token,
  title,
  body,
  fetchImpl = fetch,
}) {
  const base = `${apiUrl.replace(/\/$/, '')}/projects/${encodeURIComponent(projectId)}`;
  const auth = { 'PRIVATE-TOKEN': token };
  const listResponse = await fetchImpl(`${base}/issues?state=opened&per_page=100`, {
    headers: auth,
  });
  const issues = await parseResponse(listResponse, 'list open issues');
  const existing = issues.find((issue) => isContentReviewIssue(issue));
  if (existing) {
    return { action: 'skipped', issue: existing };
  }

  const createResponse = await fetchImpl(`${base}/issues`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, description: body }),
  });
  const created = await parseResponse(createResponse, 'create issue');
  return { action: 'created', issue: created };
}

function listSkills(root) {
  const skillsDir = resolve(root, 'skills');
  const entries = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return entries.map((name) => ({
    path: `skills/${name}/SKILL.md`,
    content: readFileSync(resolve(skillsDir, name, 'SKILL.md'), 'utf8'),
  }));
}

function runMechanical() {
  const skillCheck = runTool([
    '--yes',
    'skill-check@1.2.0',
    'check',
    '.',
    '--no-security-scan',
    '--format',
    'json',
  ]);
  const skillDoctor = runTool([
    '--yes',
    '@evilstar2025/skill-doctor@0.7.1',
    'check',
    '--scope',
    'project',
    '--fail-on',
    'high',
    '--budget-tokens',
    '3500',
    '--json',
  ]);
  return { skillCheck: skillCheck.json, skillDoctor: skillDoctor.json };
}

function runTool(args) {
  const result = spawnSync('npx', args, { encoding: 'utf8' });
  try {
    return { status: result.status ?? 1, json: JSON.parse(result.stdout) };
  } catch {
    return { status: result.status ?? 1, json: null };
  }
}

async function callModel({ apiKey, apiUrl, model, prompt, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      stream: false,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
    }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`model call failed (${response.status}): ${text.slice(0, 500)}`);
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`model endpoint returned non-JSON: ${text.slice(0, 500)}`);
  }
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('model response has no message content');
  }
  return parseFindings(content);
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

async function main() {
  const apiKey = process.env.OLLAMA_API_KEY;
  if (!apiKey) {
    throw new Error('OLLAMA_API_KEY is not set');
  }
  const apiUrl = process.env.OLLAMA_API_URL ?? DEFAULT_API_URL;
  const model = process.env.OLLAMA_MODEL ?? DEFAULT_MODEL;
  const skills = listSkills(process.cwd());
  const mechanical = runMechanical();
  const chunks = chunkSkills(skills);
  const findings = [];

  for (let index = 0; index < chunks.length; index += 1) {
    const prompt = buildReviewPrompt({
      chunk: chunks[index],
      mechanical,
      chunkIndex: index + 1,
      chunkCount: chunks.length,
    });
    findings.push(
      ...(await callModel({ apiKey, apiUrl, model, prompt })),
    );
  }

  if (findings.length === 0) {
    console.log('skills content review: clean');
    return;
  }

  const token = process.env.SKILLS_AUDIT_TOKEN;
  const projectId = process.env.CI_PROJECT_ID;
  if (!token) throw new Error('SKILLS_AUDIT_TOKEN is not set');
  if (!projectId) throw new Error('CI_PROJECT_ID is not set');

  const body = renderReviewIssue({
    date: new Date().toISOString().slice(0, 10),
    commitSha: process.env.CI_COMMIT_SHA,
    pipelineUrl: process.env.CI_PIPELINE_URL,
    model,
    findings,
    mechanical,
  });
  const result = await publishContentReviewIssue({
    apiUrl: process.env.CI_API_V4_URL ?? 'https://gitlab.com/api/v4',
    projectId,
    token,
    title: TITLE,
    body,
  });
  const url = result.issue.web_url ?? `#${result.issue.iid}`;
  console.log(`skills content review: ${result.action} ${url}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`skills content review: ${error.message}`);
    process.exit(1);
  });
}
