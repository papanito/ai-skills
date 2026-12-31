---
name: karpathy-guidelines
description: Behavioral guardrails for code work — surface assumptions, keep changes simple and surgical, and define verifiable success criteria before writing code. Use when writing, reviewing, or refactoring code.
license: MIT
---

# Karpathy Guidelines

Behavioral guardrails for code work, derived from
[Andrej Karpathy's observations on LLM coding pitfalls](https://x.com/karpathy/status/2015883857489522876)
and adapted from the MIT-licensed
[multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills).

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — never pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

The global STOP rule applies: the decision is the user's. Use `ask-user`
(OpenCode) or `brainstorming` / `grilling` when the ambiguity is in the
requirements or design, and hand off to `spec-driven-initiation-engineer` when
the task needs a spec before code.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes,
simplify. Explicit configuration and maintainable abstractions are covered in
`coding-standards`.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match the existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it — don't delete it.

When your changes create orphans:

- Remove imports, variables and functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: every changed line traces directly to the user's request. Where an
edit belongs and the code-comment rules live in `coding-standards`.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass".
- "Fix the bug" → "Write a test that reproduces it, then make it pass".
- "Refactor X" → "Ensure tests pass before and after".

For multi-step tasks, state a brief plan, each step with its verification:

```text
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it
work") require constant clarification. Plan with `writing-plans` or
`spec-driven-initiation-engineer`, write the failing check first with
`test-driven-development`, and before claiming completion follow
`verification-before-completion`. Route verification to a fresh context as
`agents/AGENTS.md` requires.

## SOURCES

- <https://github.com/multica-ai/andrej-karpathy-skills> (MIT)
- <https://x.com/karpathy/status/2015883857489522876>
