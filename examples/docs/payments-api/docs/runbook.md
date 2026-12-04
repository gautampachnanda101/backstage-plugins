# Runbook

## Payments are failing

1. Check the card processor status page.
2. Look at the `payments_capture_errors_total` metric. A rise above 2% pages the on-call.
3. If the processor is healthy, roll back the last deployment.

## Escalation

Payments on-call, then the Fintech engineering manager.
