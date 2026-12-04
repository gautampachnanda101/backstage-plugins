# Security policy

## Report a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private reporting instead: open the
[Security tab of this repository](https://github.com/gautampachnanda101/backstage-plugins/security) and choose
**Report a vulnerability**. Include the package and version, what you did, what you expected, and what happened.
Do not include real credentials or private repository content.

You can expect a first reply within 5 working days. We fix confirmed problems in a new patch version and credit you
in the release notes if you want that.

## Supported versions

Only the latest published version of each package gets security fixes.

## What the plugins do with your data

- They read repositories and never write to a default branch. Changes go through pull requests (ADR004).
- Credentials come from Backstage's `integrations.github` settings. The plugins never log, return or store them.
- Contributor names are stored as salted hashes, not as emails or login names (ADR014).
- Repository content is cleaned before it is shown.

The full threat model is in [docs/design/security.md](docs/design/security.md).
