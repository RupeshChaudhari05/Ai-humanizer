import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth-store';
import { LoginPage } from './pages/login.page';
import { DashboardLayout } from './components/dashboard-layout';
import { DashboardPage } from './pages/dashboard.page';
import { ArticlesPage } from './pages/articles.page';
import { EditorPage } from './pages/editor.page';
import { GeneratePage } from './pages/generate.page';
import { KnowledgePage } from './pages/knowledge.page';
import { PromptsPage } from './pages/prompts.page';

function Protected({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><DashboardLayout /></Protected>}>
        <Route index element={<DashboardPage />} />
        <Route path="articles" element={<ArticlesPage />} />
        <Route path="articles/:id" element={<EditorPage />} />
        <Route path="generate" element={<GeneratePage />} />
        <Route path="knowledge" element={<KnowledgePage />} />
        <Route path="prompts" element={<PromptsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
