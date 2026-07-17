import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, FileText, Globe, Award } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const [article, setArticle] = useState<any>(null);
  const [tab, setTab] = useState<'content' | 'seo' | 'quality'>('content');

  useEffect(() => {
    if (id) api.get(`/articles/${id}`).then(({ data }) => setArticle(data)).catch(() => {});
  }, [id]);

  if (!article) return <div className="p-8 text-muted-foreground">Loading article...</div>;

  return (
    <div className="p-8">
      <Button variant="ghost" size="sm" asChild className="mb-4">
        <Link to="/articles"><ArrowLeft className="h-4 w-4 mr-2" /> Back to Articles</Link>
      </Button>

      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">{article.title}</h1>
          <div className="flex items-center gap-3 mt-2">
            <Badge variant="secondary">{article.status}</Badge>
            <span className="text-sm text-muted-foreground">{article.wordCount} words</span>
          </div>
        </div>
      </div>

      <div className="flex gap-2 mb-6 border-b">
        {([
          { id: 'content', label: 'Content', icon: FileText },
          { id: 'seo', label: 'SEO', icon: Globe },
          { id: 'quality', label: 'Quality', icon: Award },
        ] as const).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'content' && (
        <Card>
          <CardContent className="p-6">
            <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: article.contentHtml ?? '' }} />
            {!article.contentHtml && (
              <pre className="whitespace-pre-wrap text-sm text-muted-foreground">{article.contentMarkdown ?? 'No content yet.'}</pre>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'seo' && (
        <Card>
          <CardHeader><CardTitle>SEO Report</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {article.seoReports?.[0]?.report ? (
              <div className="space-y-3 text-sm">
                <div><span className="font-medium">SEO Title:</span> {article.seoReports[0].report.seoTitle}</div>
                <div><span className="font-medium">Meta:</span> {article.seoReports[0].report.metaDescription}</div>
                <div><span className="font-medium">Slug:</span> /{article.seoReports[0].report.slug}</div>
                {article.seoReports[0].report.lsiKeywords && (
                  <div className="flex flex-wrap gap-2">
                    {article.seoReports[0].report.lsiKeywords.map((k: string) => <Badge key={k} variant="outline">{k}</Badge>)}
                  </div>
                )}
              </div>
            ) : <p className="text-muted-foreground">No SEO report available.</p>}
          </CardContent>
        </Card>
      )}

      {tab === 'quality' && (
        <Card>
          <CardHeader><CardTitle>Quality Report</CardTitle></CardHeader>
          <CardContent>
            {article.qualityReports?.[0]?.report ? (
              <div>
                <div className="text-4xl font-bold mb-4">{article.qualityReports[0].report.overall?.score ?? '—'}</div>
                <p className="text-muted-foreground">{article.qualityReports[0].report.overall?.reason}</p>
              </div>
            ) : <p className="text-muted-foreground">No quality report available.</p>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
