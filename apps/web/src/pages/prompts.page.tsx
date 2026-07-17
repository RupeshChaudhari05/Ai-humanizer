import { useEffect, useState } from 'react';
import { PenLine } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';

interface Prompt {
  id: string;
  agentName: string;
  name: string;
  status: string;
  description?: string;
  updatedAt: string;
}

export function PromptsPage() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);

  useEffect(() => {
    api.get('/prompts').then(({ data }) => setPrompts(data)).catch(() => {});
  }, []);

  return (
    <div className="p-8">
      <h1 className="text-3xl font-bold mb-2">Prompt Management</h1>
      <p className="text-muted-foreground mb-8">View and manage agent prompt templates</p>

      {prompts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <PenLine className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">No custom prompts yet. Agents use built-in defaults.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {prompts.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <h3 className="font-semibold">{p.name}</h3>
                  <Badge variant={p.status === 'ACTIVE' ? 'success' : 'secondary'}>{p.status}</Badge>
                </div>
                <p className="text-sm text-muted-foreground mb-3">{p.description ?? 'No description'}</p>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <Badge variant="outline">{p.agentName}</Badge>
                  <span>{formatDate(p.updatedAt)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
