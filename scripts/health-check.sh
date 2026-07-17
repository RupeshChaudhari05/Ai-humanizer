#!/usr/bin/env bash
# Quick health check script for local dev
set -euo pipefail

API="http://localhost:4000/api/v1"

echo "🔍 Checking services..."
echo ""

# API health
if curl -sf "$API/health" > /dev/null 2>&1; then
  echo "✅ API is healthy"
else
  echo "❌ API is not responding"
fi

# API readiness (DB + Redis)
if curl -sf "$API/health/ready" > /dev/null 2>&1; then
  echo "✅ API is ready (DB + Redis connected)"
else
  echo "❌ API readiness check failed (DB or Redis down?)"
fi

# Swagger docs
if curl -sf "$API/docs" > /dev/null 2>&1; then
  echo "✅ Swagger docs available"
fi

# Web
if curl -sf "http://localhost:5173" > /dev/null 2>&1; then
  echo "✅ Web frontend is up"
else
  echo "⚠️  Web frontend not running (run: npm run dev:web)"
fi

# Infrastructure
for svc in "mysql:3306" "redis:6379"; do
  host="${svc%:*}"; port="${svc#*:}"
  if (echo > /dev/tcp/$host/$port) 2> /dev/null; then
    echo "✅ $host:$port reachable"
  else
    echo "❌ $host:$port not reachable"
  fi
done

for url in "http://localhost:6333" "http://localhost:7700" "http://localhost:9000"; do
  if curl -sf "$url" > /dev/null 2>&1 || curl -sf -o /dev/null "$url" 2>&1; then
    echo "✅ $url reachable"
  else
    echo "❌ $url not reachable"
  fi
done

echo ""
echo "Done."
