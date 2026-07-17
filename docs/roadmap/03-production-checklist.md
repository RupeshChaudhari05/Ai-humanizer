# 34. Production Checklist

> Deliverable #34. Go-live gates. Every item must be ✅ before GA.

## Security
- [ ] All secrets in secret manager; none in repo/images/env files committed.
- [ ] TLS everywhere (ingress cert-manager; internal mTLS where required).
- [ ] JWT secrets ≥ 32 chars; rotation procedure documented.
- [ ] Refresh-token rotation + reuse-detection live; family revocation tested.
- [ ] Rate limiting active (per IP/user/tenant); brute-force lockout works.
- [ ] OWASP headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options).
- [ ] Tenant isolation tested (cross-tenant access returns 404).
- [ ] Prompt-injection defenses deployed; output validation enforced.
- [ ] Dependency scan clean (no high/critical unfixed).
- [ ] Secrets scanning (gitleaks) in CI; image signing (cosign) enforced.
- [ ] RBAC matrix implemented; least-privilege DB role for app.
- [ ] Audit logging on for all sensitive actions.

## Performance
- [ ] p95 latency SLO met under expected load (k6).
- [ ] DB indexes in place; no N+1 in hot paths (query log reviewed).
- [ ] Caching enabled with invalidation verified.
- [ ] Pagination on all list endpoints (no unbounded queries).
- [ ] Compression (gzip/brotli) on; CDN fronting static + public reads.
- [ ] Connection pooling sized; `max_connections` headroom.

## Reliability
- [ ] Health/readiness probes correct; LB stops routing on fail.
- [ ] HPA + KEDA autoscaling tested (scale-up under load, scale-to-zero idle).
- [ ] Retries + circuit breakers on LLM/external calls; DLQ monitored.
- [ ] Graceful shutdown drains connections (preStop).
- [ ] PDBs protect quorum; multi-AZ; rolling updates zero-downtime verified.
- [ ] Idempotency keys honored on writes.

## Observability
- [ ] OTel traces flowing (API→worker→LLM in one trace).
- [ ] Grafana dashboards (overview/agents/llm/queues/db/cost) live.
- [ ] Alerts wired to PagerDuty/Slack; runbooks linked.
- [ ] Structured logs in Loki; trace↔log linking works.
- [ ] SLOs + error-budget alerts defined.

## Data & Backups
- [ ] MySQL backups (snapshot + binlog PITR) running; restore tested.
- [ ] Redis/Qdrant/MinIO backups running; restore tested.
- [ ] Backups encrypted; retention policy enforced.
- [ ] GDPR/CCPA delete/export implemented & tested.

## Compliance
- [ ] Privacy policy + terms linked.
- [ ] Data processing addenda ready for enterprise.
- [ ] Cookie consent + Do Not Track respected.
- [ ] Data residency options documented.

## Release
- [ ] Migrations forward-only & additive; deploy-migrate verified.
- [ ] Canary deploy with auto-rollback on SLO breach.
- [ ] Feature flags for risky features (kill switches).
- [ ] Runbooks + on-call rotation set; incident channel ready.
- [ ] Status page configured.

## Definition of Done
A release is GA when: all boxes checked, staging soak ≥ 72h without SLO breach,
one full DR drill passed, and on-call sign-off recorded.
