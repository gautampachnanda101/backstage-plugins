# Runbook

## The checkout page is slow

Check the promotions service first; checkout waits on it. If it is degraded, enable the
`skip-promotions` flag to let customers pay without discounts.
