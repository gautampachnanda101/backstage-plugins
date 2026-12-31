# Tech Insights module for decision records

Adds a Tech Insights fact retriever for ADRs and RFCs. It turns the git activity and quality data that the decision-records catalog module already stores on each entity into facts that Tech Insights checks and scorecards can use. It makes no calls to git.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/tech-insights/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

This module is optional. The other decision-records packages do not depend on Tech Insights.

## Install

```bash
yarn --cwd packages/backend add @gpachnanda/plugin-tech-insights-backend-module-decision-records
```

```ts title="packages/backend/src/index.ts"
backend.add(import('@backstage-community/plugin-tech-insights-backend'));
backend.add(
  import('@gpachnanda/plugin-tech-insights-backend-module-decision-records'),
);
```

Tech Insights runs only the fact retrievers and checks that your configuration lists, and a module cannot switch them on itself. The package ships `defaults.yaml`: the schedule for this retriever and six default checks. Append it to your app config:

```bash
cat node_modules/@gpachnanda/plugin-tech-insights-backend-module-decision-records/defaults.yaml >> app-config.local.yaml
```

If you already have a `techInsights:` section, merge the file into it by hand. Any value can be overridden.

The stale limit is `decisionRecords.metrics.staleProposalDays` (30 days when absent), the same setting the health score uses.

## Facts

| Fact                    | Type    | Meaning                                                                            |
| ----------------------- | ------- | ---------------------------------------------------------------------------------- |
| `statusCategory`        | string  | `open`, `accepted`, `rejected`, `retired` or `superseded`                          |
| `daysSinceLastActivity` | integer | Days since the last commit or pull request activity                                |
| `daysOpen`              | integer | Days an open record has existed                                                    |
| `daysToDecision`        | integer | Days from the first commit to the merge that decided it                            |
| `commitCount`           | integer | Commits that touched the record                                                    |
| `openPullRequests`      | integer | Open pull requests that change the record                                          |
| `reviewComments`        | integer | Review comments across its pull requests                                           |
| `unresolvedThreads`     | integer | Review threads still open                                                          |
| `isStaleOpen`           | boolean | Open, with no activity for longer than the stale limit                             |
| `reviewedBeforeMerge`   | boolean | The latest merged pull request had an approval                                     |
| `reviewNotOverdue`      | boolean | An accepted record is not past its review date                                     |
| `hasOwner`              | boolean | The record names an owner                                                          |
| `hasRequiredLinks`      | boolean | An ADR names what it is a decision for (always true for an RFC)                    |
| `completenessPercent`   | integer | How complete the record is against its template, 0 to 100                          |
| `participantCount`      | integer | People who reviewed or commented, counted once each (absent without pull requests) |
| `reviewerCount`         | integer | People who reviewed its pull requests                                              |
| `commenterCount`        | integer | People who commented on its pull requests                                          |
| `hoursToFirstReview`    | number  | Median hours from opening a pull request to its first review                       |
| `findingCount`          | integer | Findings from the last scan                                                        |

A fact is left out when it cannot be known, for example `daysOpen` for a record with no git history.

## Repository facts

A second retriever, `repositoryFactRetriever`, gives every Component the facts of its repository. The catalog module reads the repository through the source-control provider and writes a `repository-insights` resource; this retriever reads that resource and makes no call to GitHub. A fact that could not be read is absent, so a check on it neither passes nor fails. No fact names a person.

| Fact                                                                                                       | Meaning                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `openPullRequests`, `oldestOpenPullRequestDays`                                                            | Open pull requests, and the age of the oldest                                      |
| `medianHoursToFirstReview`, `medianReviewHours`, `medianHoursToMerge`                                      | Median hours to a first review, from first review to approval, and to the merge    |
| `mergedPerWeek`, `mergedWithoutReviewPercent`                                                              | Merge rate, and the share of merges that had no review                             |
| `defaultBranchCiPassing`, `ciPassRatePercent`, `meanCiMinutes`, `ciRerunPercent`, `testsPassing`           | Builds on the default branch over 30 days                                          |
| `staleBranchCount`, `unmergedBranchCount`, `commitsPerWeek`, `changedFilesPerWeek`, `daysSinceLastRelease` | Branches and change rate                                                           |
| `topAuthorSharePercent`, `activeAuthors`, `busFactor`, `hasCatalogOwner`                                   | Who commits, counted by hash                                                       |
| `hotspots`                                                                                                 | Paths of the files with the most changes times size. Size stands in for complexity |
| `coveragePercent`, `qualityGatePassing`                                                                    | Only when the optional quality reader is configured                                |

The ready-made settings add four checks for these: `repoCiPassingCheck`, `repoPrFlowHealthyCheck` (first review within 24 hours, change it to your review SLA), `repoBusFactorCheck` and `repoNoStaleBranchesCheck`. The windows and limits are `techInsights.repositoryInsights` in [Configure](../../docs/user-guide/configure.md).

## Checks

The default checks in `defaults.yaml` are: `decisionNotStaleCheck`, `decisionReviewedBeforeMergeCheck`, `decisionReviewNotOverdueCheck`, `decisionHasOwnerCheck`, `decisionIsCompleteCheck` (at least 80 percent complete) and `decisionHasRequiredLinksCheck`. Each applies to ADRs and RFCs only.

To write your own, checks use `json-rules-engine` through the Tech Insights jsonfc module. Limit them to decisions with `filter`:

```yaml title="app-config.yaml"
techInsights:
  factChecker:
    checks:
      decisionNotStaleCheck:
        type: json-rules-engine
        name: Not a stale proposal
        description: An open decision has seen activity within the stale limit.
        factIds: [decisionRecordsFactRetriever]
        filter: { kind: [adr, rfc] }
        rule:
          conditions:
            all:
              - { fact: isStaleOpen, operator: equal, value: false }
```

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
