# 22. Kubernetes Deployment

> Deliverable #22. How the platform runs in production on Kubernetes.

## 22.1 Namespace & layout

```
aiwp-prod/
├── namespace.yaml
├── configmap.yaml
├── secret.yaml            # via Sealed Secrets / external-secrets
├── api-deployment.yaml
├── api-hpa.yaml
├── api-service.yaml
├── web-deployment.yaml
├── web-service.yaml
├── worker-article-deployment.yaml
├── worker-embedding-deployment.yaml
├── worker-export-deployment.yaml
├── ingress.yaml
└── pdb.yaml
```

Overlays via Kustomize: `overlays/{dev,staging,prod}` with env-specific
replicas, resources, and image tags. Stateful services (MySQL/Redis/Qdrant) are
managed cloud services in prod, or StatefulSets in dev.

## 22.2 API Deployment (excerpt)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: aiwp-prod
spec:
  replicas: 3
  selector: { matchLabels: { app: api } }
  template:
    metadata:
      labels: { app: api }
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "4000"
        prometheus.io/path: "/metrics"
    spec:
      securityContext: { runAsNonRoot: true, fsGroup: 10001 }
      containers:
        - name: api
          image: ghcr.io/org/aiwp-api:1.0.0
          ports: [{ containerPort: 4000 }]
          envFrom:
            - configMapRef: { name: api-config }
            - secretRef: { name: api-secret }
          resources:
            requests: { cpu: "250m", memory: "512Mi" }
            limits:   { cpu: "1000m", memory: "1Gi" }
          readinessProbe:
            httpGet: { path: /ready, port: 4000 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /health, port: 4000 }
            periodSeconds: 15
            failureThreshold: 3
          lifecycle:
            preStop:
              exec: { command: ["sh","-c","sleep 10"] }  # drain
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: api, namespace: aiwp-prod }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }
  minReplicas: 3
  maxReplicas: 20
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 60 } }
    - type: Pods
      pods:
        metric: { name: http_requests_per_second }
        target: { type: AverageValue, averageValue: "100" }
```

## 22.3 Worker autoscaling on queue depth

Use KEDA (or HPA on a custom metric from Prometheus):

```yaml
# KEDA ScaledObject for the article-generation worker
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata: { name: worker-article, namespace: aiwp-prod }
spec:
  scaleTargetRef: { name: worker-article }
  minReplicaCount: 1
  maxReplicaCount: 15
  pollingInterval: 30
  cooldownPeriod: 120
  triggers:
    - type: redis
      metadata:
        address: redis.aiwp-prod:6379
        listName: bull:article-generation:wait
        listLength: "10"   # one pod per 10 waiting jobs
```

This scales workers to zero when idle and up to 15 under load — major cost win.

## 22.4 Networking & TLS

- **Ingress** (nginx-ingress) routes `/api`, `/socket.io`, `/metrics`(internal),
  `/` (web).
- **cert-manager** issues Let's Encrypt certs; TLS terminates at ingress.
- Internal east-west is plain HTTP inside the namespace (mTLS optional via
  service mesh like Linkerd/Istio for regulated deployments).
- HSTS + security headers set at ingress.

## 22.5 Config & secrets

- `ConfigMap` for non-sensitive config (`OTEL_EXPORTER_OTLP_ENDPOINT`, etc.).
- `Secret` for credentials — created by **external-secrets** pulling from AWS
  Secrets Manager / Vault. No plaintext secrets in git.
- DB credentials rotated via the secret store; pods reload via a rollout.

## 22.6 Workload split

| Workload | Type | Why |
|----------|------|-----|
| API | Deployment | stateless, HPA on CPU/RPS |
| Web | Deployment | static, CDN-fronted |
| Workers | Deployment | KEDA on queue depth |
| Scheduler (cron rollups, backups) | CronJob | periodic |
| Migrations | init Job (pre-deploy hook) | runs `prisma migrate deploy` |

## 22.7 Reliability

- **PodDisruptionBudget** (`minAvailable: 2`) on API/workers to survive node drains.
- **Rolling update** with `maxSurge: 1, maxUnavailable: 0`; `preStop` sleep for
  graceful connection drain.
- **Canary**: Argo Rollouts or Flagger shifts 10% → 50% → 100% gated on
  error-rate SLO.
- **Probes**: readiness gates traffic; liveness restarts dead pods.
- **Resources**: requests/limits on everything; QoS `Burstable` default,
  `Guaranteed` for latency-critical API pods.

## 22.8 Node pools

- **General pool**: API, web, workers, infra.
- **GPU pool (optional)**: self-hosted embedding/rerank/LLM (Ollama) pods,
  tainted `gpu=true:NoSchedule`, scheduled only when enabled.
