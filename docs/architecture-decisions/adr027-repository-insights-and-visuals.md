---
id: adrs-adr027
title: 'ADR027: Repository insights, a Tech Insights dashboard, and accessible visuals'
description: Repository-level facts from the GitHub API, shown as Tech Insights facts and as accessible charts in our own view
status: accepted
date: 2026-12-05
---

> **Decision:** The Tech Insights module also publishes **repository-level facts** for every Component that has a
> source location: pull request flow and lead time, CI and test status, branches and changes, and ownership, bus
> factor and hotspots. They come from the GitHub API through the existing source-control provider, never from
> `UrlReader`, which cannot read git history. The stock Tech Insights frontend shows them as scorecards. Our own
> **Repository insights** tab shows them as charts, each with an equivalent table or list. Code quality and coverage
> come from an **optional**, off-by-default reader for SonarQube or Codecov, so nothing external is required (ADR019).

## Context

Teams want one place for engineering signals across all repositories: hotspots, bus factor, DORA-style lead time, CI
health. Backstage already has Tech Insights (`@backstage-community/plugin-tech-insights*`), which schedules fact
retrievers and evaluates checks, and a frontend that shows pass or fail scorecards. That frontend has no charts and no
trends. Our own frontend today shows stat tiles and a small bar table, which the owner called "no visuals".

## Options considered

1. **A separate analytics service.** Powerful, but a new product to run, which ADR019 rules out.
2. **Facts only, shown by the stock scorecards.** Cheap, but pass or fail hides trends, distributions and hotspots.
3. **Facts in Tech Insights, plus our own accessible charts.** Reuses the Backstage scheduler, storage and checks, and
   adds the views that scorecards cannot give.

## Decision

Option 3.

- **Facts**, collected by the **catalog module** (it already owns the source-control provider) and written as one
  `repository-insights` Resource entity per repository (ADR020: the entity is the contract). The Tech Insights
  module's new retriever `repositoryFactRetriever` and the decision-records backend both read those entities, so the
  Repository insights tab does not need Tech Insights. All reads go through the provider, paged, cached and rate-limited
  (ADR011). Scans are incremental: a repository whose default-branch head and pull request list are unchanged is not
  read again.
  - **Pull request flow:** open count, age, hours to first review, review hours, hours to merge, merged per week, merged
    without review.
  - **CI and tests:** default-branch workflow result, pass rate over 30 days, mean run time, reruns, test job result.
  - **Branches and changes:** stale and unmerged branches, commits and changed files per week, churn per top-level
    folder, release frequency.
  - **Ownership, bus factor, hotspots:** share of commits by the top author, authors in 90 days, and the files with
    most churn times size. File size is the complexity proxy; real cyclomatic complexity would need an external
    analyser and is not claimed.
- **Privacy:** authors are counted by the same salted hash as ADR009. A name appears only when
  `decisionRecords.privacy.showLogins` is on (ADR026). Bus factor and top-author share are numbers, never names, unless
  that setting is on.
- **Quality and coverage:** an optional reader for SonarQube or Codecov, enabled only when a URL and a token are
  configured. It is off by default, and nothing breaks without it.
- **Dashboard:** the stock `@backstage-community/plugin-tech-insights` frontend is wired into the demo app and the
  consumer test for scorecards. Our **Repository insights** tab adds the charts. Every visual follows ADR017 and
  CNV-A11Y-9: plain SVG, a text form with the same facts, keyboard and screen reader support, and no meaning carried by
  colour alone.
- **Vocabularies:** thresholds, windows, weights and fact names are configuration with built-in defaults (ADR018).

## Consequences

- Teams see repository health next to their decisions, with no new product to run.
- The GitHub API budget grows. The incremental scan, caching and per-host rate limit (ADR011) bound it, and the Health
  tab shows the usage (CAT-USAGE-1).
- Hotspots by file size are a proxy. The UI says so in text.
- A large visual surface must stay accessible. Tests for every visual run `jest-axe`, keyboard, contrast and reflow
  checks (T-FE-VIS).
