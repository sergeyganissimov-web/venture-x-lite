# VENTURE X Lite

A small, dependency-free local tool for preventing repaired Markdown instructions from quietly reverting. It learns deterministic reference checks from an old and an approved document, then detects recurrence in a later text. Useful for maintainers of AGENTS.md, skills, contribution guides and other operational Markdown.

**Early open-source release.** This edition is under the MIT license. It is a standalone tool, not a claim of production adoption or a complete agent-safety audit.

## Quick start

Requires Node.js 22 or newer. No package installation, API key or network connection is required.

```bash
npm test
node vx-lite.cjs demo
```

The demo intentionally contains a reverted link and exits with code 1. It also includes a passing reference and a caption-only note.

## Check your own instruction

Create three local text files: the old document, the deliberately approved revision, and a later revision.

```bash
node vx-lite.cjs learn AGENTS.md before.md approved.md > draft.json
# Inspect draft.json and choose only rules that represent intended repairs.
node vx-lite.cjs approve draft.json 1,2 > rules.json
node vx-lite.cjs check rules.json current.md > report.json
```

The document path is a relative identifier, not a file-reading instruction. Replace 1,2 with the explicit IDs of the desired checks (positions in the draft rules array, starting at 1).

| Check exit | Meaning |
|---|---|
| 0 | Passed, or caption-only notes |
| 1 | At least one known reference reverted |
| 2 | Invalid inputs or an error |
| 3 | Manual review or insufficient checks |

The engine learns simple Markdown links, file references, @ includes, and selected inline command identifiers. A candidate rule must survive a fail/pass/fail/pass replay against the old, approved, deliberately reverted and restored text. It matches the surrounding context and heading trail, not just whether a new filename appears somewhere in the document.

## Limits and privacy

This is a deterministic text checker, not an AI model or an authorization system. Complex changes of meaning, conditional logic, tables, code fences, ambiguous matches, missing sections and many Markdown extensions require human review. No external URLs are fetched; link targets and model behavior are not verified. It processes one document at a time (up to 262,144 characters; at most 300 rules). JSON input files are capped at 16 MiB.

The tool writes only to stdout; you control file redirection. It does not execute commands found in the input, send any data or change your repository. Drafts, approved rules and reports can contain original text, paths and identifiers: store them privately and redact before sharing.

## Development

- `src/core.js`: deterministic, side-effect-free parser, checks and replay logic.
- `vx-lite.cjs`: local command-line interface.
- `tests/`: independent parser, replay and CLI regression tests.
- `examples/example.json`: synthetic example.

Bug reports and reproducible test cases are welcome. Please remove confidential data. This repository intentionally does not include the private project's extended semantic analysis, Git-history automation or bundled interface.

MIT license — see LICENSE.
