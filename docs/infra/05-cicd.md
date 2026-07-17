# 23. CI/CD Pipeline

> Deliverable #23. GitHub Actions: build, test, secure, ship, deploy.

## 23.1 Pipeline overview

```mermaid
flowchart LR
  PR[Pull Request] --> CI[CI: lint+typecheck+test+build]
  CI --> SEC[Security: SAST, deps, secrets, container scan]
  SEC --> IMG[Build & tag image sha+semver]
  IMG --> PUSH[Push to registry]
  PUSH --> STG[Deploy to staging]
  STG --> SMOKE[Smoke + e2e tests]
  SMOKE -->|approve| PROD[Deploy to prod: canary]
  PROD --> GATE[SLO gate]
  GATE -->|ok| FULL[Promote 100%]
  GATE -->|fail| ROLL[Auto-rollback]
```

## 23.2 Branch strategy

- **Trunk-based**: short-lived branches off `main`; PR + squash merge.
- **Release tags**: `v1.2.3` semver; image tags = `{semver}-{git-sha}`.
- Hotfixes via PR to `main`, then cherry-pick to release branch if maintained.

## 23.3 `ci.yml` — PR gates

Triggers: `pull_request` to `main`, and `push` to `main`.

Jobs (matrix where useful, cached `node_modules`):
1. **lint** — ESLint + Prettier check.
2. **typecheck** — `tsc --noEmit` across workspaces.
3. **test:unit** — `vitest run --coverage` (threshold gate 80%).
4. **test:integration** — Supertest + Testcontainers (MySQL/Redis/Qdrant).
5. **build** — `turbo run build` (proves it compiles; caches outputs).
6. **prisma-validate** — `prisma validate` + `prisma migrate status` (shadow DB).
7. **security** — CodeQL (SAST), `npm audit` (deps high/critical), `gitleaks`
   (secrets in history), Trivy (container) on the built image.

All jobs must pass before merge (`required status checks`). Concurrency group
cancels superseded runs on the same PR.

## 23.4 `deploy.yml` — build & ship

Triggers: push of a semver tag (`v*.*.*`) or manual `workflow_dispatch`.

```yaml
jobs:
  build-image:
    runs-on: ubuntu-latest
    permissions: { contents: read, packages: write, id-token: write }  # OIDC
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: ${{ github.actor }}, password: ${{ secrets.GITHUB_TOKEN }} }
      - id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/org/aiwp-api
          tags: |
            type=semver,pattern={{version}}
            type=sha,prefix=sha-
      - uses: docker/build-push-action@v5
        with:
          context: ./apps/api
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          provenance: true
          sbom: true
```

OIDC (`id-token: write`) lets the job assume a cloud role via short-lived
credentials — no long-lived deploy keys. Web image built analogously.

## 23.5 Database migrations in pipeline

A pre-deploy **Job** runs `npx prisma migrate deploy` against the target env's
DB (read from secrets). Migrations must be **forward-only & additive** by
convention; breaking changes ship in two phases (add new → backfill → switch
reads → drop old in a later release). Migrations failing **blocks** the rollout.

## 23.6 Environments & promotion

- **staging** auto-deploys on merge to `main` (image tag = `main-sha`).
- **prod** deploys on semver tag, gated by an **environment approval**.
- **Preview env per PR** (optional): ephemeral namespace with seeded data for
  reviewers (destroyed on close). Great for UI/feature validation.

## 23.7 Deploy mechanics

- `kubectl apply -k deploy/kubernetes/overlays/<env> | kubectl set image ...`
  (or Helm/Argo CD GitOps).
- Preferred: **Argo CD** watches the repo's `overlays/prod` and syncs on image
  tag update; CI only updates the tag in a manifest commit (PR) — audit-friendly.
- **Canary**: Argo Rollouts shifts traffic 10/50/100 with analysis windows on
  Prometheus error-rate & latency SLOs; auto-rollback on breach.

## 23.8 Post-deploy & rollback

- **Smoke tests** (Supertest/Playwright) hit the new pods (readiness-gated):
  auth, create article, list, health.
- **Synthetic monitors** (k6/Checkly) run continuously post-deploy.
- **Rollback**: `kubectl rollout undo` (Deployment) or Argo CD `history rollback`
  to the previous ReplicaSet; DB migrations are forward-only, so rollback
  relies on additive-only migrations to remain compatible.

## 23.9 Supply-chain hardening

- Tag signing (cosign); `cosign verify` in an admission policy (Sigstore).
- SBOM attached to image; Trivy scan in CI gate.
- Pinned base images by digest; Dependabot/Renovate for upgrades.
- Branch protection, required reviews, signed commits.
