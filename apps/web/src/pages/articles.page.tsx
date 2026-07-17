import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';

interface Article {
  id: string;
  title: string;
  slug: string;
  status: string;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  author?: { fullName: string };
}

const statusVariant: Record<string, any> = {
  PUBLISHED: 'success', REVIEW: 'warning', DRAFT: 'secondary',
  GENERATING: 'default', FAILED: 'destructive', ARCHIVED: 'outline',
};

export function ArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/articles').then(({ data }) => setArticles(data)).finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold">Articles</h1>
          <p className="text-muted-foreground mt-1">Manage your generated content</p>
        </div>
        <Button asChild><Link to="/generate"><Plus className="h-4 w-4 mr-2" /> New Article</Link></Button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : articles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <FileText className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-4">No articles yet</p>
            <Button asChild><Link to="/generate">Generate your first article</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <div className="border rounded-lg">
          <table className="w-full">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="text-left p-4 font-medium">Title</th>
                <th className="text-left p-4 font-medium">Status</th>
                <th className="text-left p-4 font-medium">Words</th>
                <th className="text-left p-4 font-medium">Author</th>
                <th className="text-left p-4 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.id} className="border-b hover:bg-muted/30">
                  <td className="p-4">
                    <Link to={`/articles/${a.id}`} className="font-medium hover:text-primary">{a.title}</Link>
                  </td>
                  <td className="p-4"><Badge variant={statusVariant[a.status] ?? 'secondary'}>{a.status}</Badge></td>
                  <td className="p-4 text-muted-foreground">{a.wordCount}</td>
                  <td className="p-4 text-muted-foreground">{a.author?.fullName ?? '—'}</td>
                  <td className="p-4 text-muted-foreground">{formatDate(a.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
