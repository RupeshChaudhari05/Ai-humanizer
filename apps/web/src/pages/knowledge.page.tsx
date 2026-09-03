import { useEffect, useState } from 'react';
import { BookOpen, Upload, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/utils';

interface Doc {
  id: string;
  title: string;
  sourceType: string;
  status: string;
  createdAt: string;
}

export function KnowledgePage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState('brand_voice');
  const [content, setContent] = useState('');

  useEffect(() => { load(); }, []);
  function load() { api.get('/knowledge').then(({ data }) => setDocs(data)).catch(() => {}); }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title || !content) return;
    await api.post('/knowledge', { title, sourceType, contentText: content });
    setTitle(''); setContent('');
    load();
  }

  async function handleDelete(id: string) {
    await api.delete(`/knowledge/${id}`);
    load();
  }

  return (
    <div className="p-8">
      <h1 className="text-3xl font-bold mb-2">Knowledge Base</h1>
      <p className="text-muted-foreground mb-8">Manage RAG knowledge sources (brand voice, guidelines, docs)</p>

      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardContent className="p-6">
            <h3 className="font-semibold mb-4 flex items-center gap-2"><Upload className="h-4 w-4" /> Add Document</h3>
            <form onSubmit={handleAdd} className="space-y-3">
              <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <select className="w-full h-10 rounded-md border border-input bg-background px-3" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                <option value="brand_voice">Brand Voice</option>
                <option value="editorial_guide">Editorial Guide</option>
                <option value="faq">FAQ</option>
                <option value="style_guide">Style Guide</option>
                <option value="domain_knowledge">Domain Knowledge</option>
              </select>
              <Textarea placeholder="Paste content here..." rows={6} value={content} onChange={(e) => setContent(e.target.value)} />
              <Button type="submit" className="w-full"><Upload className="h-4 w-4 mr-2" /> Add & Embed</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h3 className="font-semibold mb-4 flex items-center gap-2"><BookOpen className="h-4 w-4" /> Documents ({docs.length})</h3>
            <div className="space-y-2 max-h-96 overflow-auto">
              {docs.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No documents yet</p>
              ) : docs.map((d) => (
                <div key={d.id} className="flex items-center justify-between p-3 border rounded-md">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{d.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline">{d.sourceType}</Badge>
                      <Badge variant={d.status === 'INDEXED' ? 'success' : 'secondary'}>{d.status}</Badge>
                      <span className="text-xs text-muted-foreground">{formatDate(d.createdAt)}</span>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(d.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
