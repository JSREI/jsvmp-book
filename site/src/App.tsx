import { Route, Routes, Navigate, useLocation, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import { Shell } from './components/Shell';
import { HomePage } from './pages/HomePage';
import { ChapterPage } from './pages/ChapterPage';
import { LabsPage } from './pages/LabsPage';
import { LabPage } from './pages/LabPage';
import { NotFoundPage } from './pages/NotFoundPage';

function ChapterRoute() {
  const { id = 'chapter01' } = useParams();
  return <ChapterPage chapterId={id} />;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <div className="app-bg" />
      <div className="app-grid" />
      <ScrollToTop />
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<HomePage />} />
          <Route path="chapters/:id" element={<ChapterRoute />} />
          <Route path="labs" element={<LabsPage />} />
          <Route path="labs/:labId" element={<LabPage />} />
          <Route path="docs" element={<Navigate to="/chapters/chapter01" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}
