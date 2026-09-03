import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { Sparkles, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Project { id: string; name: string; }

export function GeneratePage() {
  const navigate = useNavigate();
  const token = useAuthStore((s) => s.token);
  const [projects, setProjects] = useState<Project[]>([]);
  const [topic, setTopic] = useState('');
  const [keyword, setKeyword] = useState('');
  const [projectId, setProjectId] = useState('');
  const [wordCount, setWordCount] = useState(1500);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{ phase?: string; pct?: number } | null>(null);
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');

  useEffect(() => {
    api.get('/projects').then(({ data }) => { setProjects(data); if (data[0]) setProjectId(data[0].id); }).catch(() => {});
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!topic || !keyword || !projectId) return;
    setGenerating(true);
    setStatus('running');

    // 1. Create the article
    const { data: article } = await api.post('/articles', { title: topic, topic: keyword, projectId });
    const articleId = article.id;

    // 2. Open WebSocket for progress
    const socket: Socket = io('/', { auth: { token: token ?? '' }, path: '/socket.io' });
    socket.on('connect', () => socket.emit('subscribe:job', { jobId: articleId }));
    socket.on('generation.progress', (d) => setProgress(d));
    socket.on('generation.completed', () => {
      setStatus('done');
      setGenerating(false);
      socket.disconnect();
      setTimeout(() => navigate(`/articles/${articleId}`), 1000);
    });
    socket.on('generation.failed', (d) => {
      setStatus('error');
      setGenerating(false);
      console.error('Generation failed:', d);
      socket.disconnect();
    });

    // 3. Kick off generation
    try {
      await api.post(`/articles/${articleId}/generate`, {
        topic,
        projectId,
        primaryKeyword: keyword,
        secondaryKeywords: [],
        targetWordCount: wordCount,
        language: 'en',
        outputFormats: ['html', 'markdown'],
        modelTier: 'balanced',
        priority: 'NORMAL',
      });
    } catch (err) {
      setStatus('error');
      setGenerating(false);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-3xl font-bold mb-2">Generate Article</h1>
      <p className="text-muted-foreground mb-8">Configure and generate a high-quality article with AI</p>

      <Card>
        <CardHeader><CardTitle>Article Configuration</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="topic">Topic / Title</Label>
              <Input id="topic" placeholder="e.g. The Complete Guide to Kubernetes Security" value={topic} onChange={(e) => setTopic(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="keyword">Primary Keyword</Label>
              <Input id="keyword" placeholder="e.g. kubernetes security" value={keyword} onChange={(e) => setKeyword(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="project">Project</Label>
                <select id="project" className="w-full h-10 rounded-md border border-input bg-background px-3" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="words">Target Words</Label>
                <Input id="words" type="number" min={300} max={8000} value={wordCount} onChange={(e) => setWordCount(Number(e.target.value))} />
              </div>
            </div>
            <Button type="submit" disabled={generating} className="w-full">
              {generating ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</> : <><Sparkles className="h-4 w-4 mr-2" /> Generate Article</>}
            </Button>
          </form>
        </CardContent>
      </Card>

      {status === 'running' && progress && (
        <Card className="mt-4">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-2">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span className="font-medium capitalize">{progress.phase ?? 'Processing'}...</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div className="bg-primary h-2 rounded-full transition-all" style={{ width: `${progress.pct ?? 0}%` }} />
            </div>
            <p className="text-sm text-muted-foreground mt-2">{progress.pct ?? 0}% complete</p>
          </CardContent>
        </Card>
      )}

      {status === 'done' && (
        <Card className="mt-4 border-green-500">
          <CardContent className="p-6 flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-green-600" />
            <span>Article generated! Redirecting...</span>
          </CardContent>
        </Card>
      )}

      {status === 'error' && (
        <Card className="mt-4 border-destructive">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-6 w-6 text-destructive" />
            <span>Generation failed. Check console for details.</span>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
