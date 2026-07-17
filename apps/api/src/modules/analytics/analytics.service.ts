import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Usage overview for the dashboard. */
  async overview(tenantId: string) {
    const [articles, jobs, published, drafts, totalCost, totalTokens] = await Promise.all([
      this.prisma.article.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.generationJob.count({ where: { tenantId } }),
      this.prisma.article.count({ where: { tenantId, status: 'PUBLISHED' } }),
      this.prisma.article.count({ where: { tenantId, status: 'DRAFT' } }),
      this.prisma.generationJob.aggregate({ where: { tenantId }, _sum: { actualCostUsd: true } }),
      this.prisma.generationJob.aggregate({ where: { tenantId }, _sum: { tokensUsed: true } }),
    ]);

    return {
      articles,
      generationJobs: jobs,
      published,
      drafts,
      totalCostUsd: totalCost._sum.actualCostUsd ?? 0,
      totalTokens: totalTokens._sum.tokensUsed ?? 0,
    };
  }

  /** Articles generated per day for last N days. */
  async articlesByDay(tenantId: string, days = 30) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const rows = await this.prisma.article.findMany({
      where: { tenantId, createdAt: { gte: since } },
      select: { createdAt: true, status: true },
    });
    const buckets: Record<string, number> = {};
    for (const r of rows) {
      const day = r.createdAt.toISOString().slice(0, 10);
      buckets[day] = (buckets[day] ?? 0) + 1;
    }
    return Object.entries(buckets).map(([date, count]) => ({ date, count }));
  }

  /** Cost-per-agent breakdown. */
  async costByAgent(tenantId: string) {
    return this.prisma.agentLog.groupBy({
      by: ['agentName'],
      where: { tenantId },
      _sum: { costUsd: true, tokensPrompt: true, tokensCompletion: true },
      _count: true,
      orderBy: { _sum: { costUsd: 'desc' } },
    });
  }

  /** Avg quality score per day (from most recent report per article). */
  async qualityTrend(tenantId: string, days = 30) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const reports = await this.prisma.qualityReport.findMany({
      where: { tenantId, createdAt: { gte: since } },
      select: { overall: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    const buckets: Record<string, number[]> = {};
    for (const r of reports) {
      const day = r.createdAt.toISOString().slice(0, 10);
      (buckets[day] ??= []).push(r.overall);
    }
    return Object.entries(buckets).map(([date, scores]) => ({
      date,
      avg: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
    }));
  }
}
