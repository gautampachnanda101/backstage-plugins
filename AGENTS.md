# AGENTS.md — rules for coding agents working in this repository

You are implementing the **decision-records** Backstage plugin suite (ADRs and RFCs).
Everything you need is written down. Do not invent requirements.

## Read first, in this order

1. `docs/spec/README.md`: how the spec is organised, plus a glossary.
2. `docs/spec/00-conventions.md`: tooling, commands, TDD loop, and coding rules. **Mandatory.**
3. `docs/spec/11-milestones.md`: the ordered task list. Work on **one task at a time, in order**.
4. The spec file that the current task references.
5. `docs/architecture-decisions/` holds the _why_ behind each decision. `docs/design/` holds the design, the security threat model and the UI mockups.

## Non-negotiable rules

- **Spec compliance**: before you commit, check the implementation against the spec and the ADRs it cites. When the code and the spec
  disagree, or a request needs something the spec does not say, **stop and ask the user which is right**. Then bring both into line
  in the same change: update the spec (and the ADR when the decision changes) and the code, and add or adjust the tests so the two
  say the same thing. Never leave code that the spec does not describe, or a spec the code does not follow.
- **Config-driven vocabularies (ADR018, CNV-VOC-1)**: statuses, lifecycles, templates, finding codes and labels, naming conventions and
  rules are data with a built-in default and a configuration override. Do not hard-code them in the frontend or the backend.

- **Done means it is in the demo**: a feature is not finished until everything it adds is in the demo image people run (`docker run gautampachnanda/decision-records-demo`): the plugin, each optional module or entry point, and its settings, with a check that proves it there (TST-IMG-33). Adding it to the dev app (`packages/backend`) is not enough. Add the step to a guide or to `docker/demo/`, run the image, and see the feature work in it before you say it is done. If a part must stay out, list it in `NOT_IN_THE_IMAGE` with the reason.
- **TDD**: write the failing test first, run it and see it fail, implement, then see it pass. Commit only green code.
- **Coverage is 100%** (branches, functions, lines, statements). Never lower the thresholds. Never add
  `istanbul ignore` or `c8 ignore` comments. If code is unreachable, delete it.
- **Accessibility**: WCAG 2.2 AA is mandatory and AAA is the target (ADR017). Every React component test runs `jest-axe`. Every visual (tree, graph, chart, status) also has an equivalent text form, and vice versa where it helps (CNV-A11Y-9).
- **Security**: follow `docs/design/security.md`. Never log, return or store secrets. Sanitise all repo content before rendering it.
- **Performance**: follow ADR011. Every list API is paginated, scans are incremental, and no query is unbounded.
- **Git is the source of truth** (ADR004). Never write to a default branch. Writes happen only through pull requests.
- Use the Node version from `.tool-versions` (asdf). If `node -v` does not print v24, prefix commands with `asdf exec`.
  Yarn is vendored: run `node .yarn/releases/yarn-4.19.0.cjs <args>`, or `yarn` once the asdf shims are on your PATH.
- Before each commit, run `yarn verify`. It runs every check CI runs (types, lint, docs lint, dependency and docs checks, script tests, unit tests with coverage, API reports, build, package contents). A pre-push hook runs it too, once `yarn install` has set `core.hooksPath`. CI rejects anything it would fail.
- Add a changeset (`yarn changeset`) for every change to a published package. Sign off every commit (`git commit -s`).
- **Commit messages** follow Conventional Commits: `type(scope): imperative lower-case summary`, at most 72 characters, a body that says why, wrapped at 72 (CNV-GIT-1 to CNV-GIT-4). The `commit-msg` hook, the `commits` CI job (it checks the pull request title too, because a squash merge writes it as the commit on `main`) and the branch ruleset enforce it with `scripts/check-commits.mjs`. One logical change per commit.
- If the spec is ambiguous, or conflicts with an installed library's typings, **ask the user directly** instead of guessing, and carry on
  with other tasks the question does not block. Record only the **decision** once it is made (in the spec and, when it changes
  the architecture, an ADR). Do not write discussions or open questions to files. `docs/spec/QUESTIONS.md` is only for a question
  that must outlive the session because nobody is there to answer it (for example an unattended run).
- Verify every Backstage API you use against the installed `.d.ts` in `node_modules/` before writing code against it.
