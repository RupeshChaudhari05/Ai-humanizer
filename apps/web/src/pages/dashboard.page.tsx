import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, DollarSign, Coins, CheckCircle, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';

interface Overview {
  articles: number;
  generationJobs: number;
  published: number;
  drafts: number;
  totalCostUsd: number;
  totalTokens: number;
}

export function DashboardPage() {
  const [data, setData] = useState<Overview | null>(null);

  useEffect(() => {
    api.get('/analytics/overview').then(({ data }) => setData(data)).catch(() => {});
  }, []);

  const stats = [
    { label: 'Total Articles', value: data?.articles ?? '—', icon: FileText, color: 'text-blue-600' },
    { label: 'Published', value: data?.published ?? '—', icon: CheckCircle, color: 'text-green-600' },
    { label: 'Total Cost', value: data ? formatCurrency(data.totalCostUsd) : '—', icon: DollarSign, color: 'text-amber-600' },
    { label: 'Tokens Used', value: data?.totalTokens?.toLocaleString() ?? '—', icon: Coins, color: 'text-purple-600' },
  ];

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Overview of your AI writing workspace</p>
        </div>
        <Button asChild>
          <Link to="/generate"><Sparkles className="h-4 w-4 mr-2" /> New Article</Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-8">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
              <s.icon className={`h-5 w-5 ${s.color}`} />
            </CardHeader>
            <CardContent><div className="text-2xl font-bold">{s.value}</div></CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>Recent Activity</CardTitle></CardHeader>
        <CardContent>
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            <Link to="/articles" className="text-primary hover:underline">View all articles →</Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
