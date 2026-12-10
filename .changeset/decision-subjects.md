---
'@gpachnanda/plugin-decision-records': minor
---

The record page shows **What this decision is about**: the services, systems, domains, APIs or resources the record names in `decision-for`, and the repositories behind them. A repository is listed once, even when it holds several of the record's components (a monorepo), and it is taken from the component, so records kept in a central repository point at the right place. A record with no `decision-for` shows nothing.

The **Repository insights** page under Decisions is removed. Repository health (CI pass rate, commits per week, bus factor, hotspots) is in Tech Insights, where it does not depend on a decision record. `GET /metrics/repositories` is unchanged.

The Dashboard's "Decision records" figure has a small line of the running total and says in words what the latest month added.
