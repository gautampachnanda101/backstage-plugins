# Payments API

The public API for taking card and bank payments. It is owned by the **Payments** team and sits in the
`payments` system.

## Quick start

```sh
curl -X POST https://api.acme.example/v1/payments \
  -H 'Authorization: Bearer $TOKEN' \
  -H 'Idempotency-Key: 7c0f6c1e-2b8f-4f0e-9c2e-0f4a1d6a9b11' \
  -d '{"amount": 1250, "currency": "GBP", "source": "tok_visa"}'
```

See the **API** tab of this component for the full OpenAPI definition.

## Decisions that shaped this service

Architecture decisions for this service are recorded as ADRs in the repository, and appear on the
**Decisions** tab of this component.
