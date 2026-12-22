import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));

/**
 * 书籍原文直接从 ../docs 读取，构建时内联进 bundle。
 * 好处：站点与书稿单一数据源，改书稿即改站点；构建产物可直接部署到任意静态托管。
 */
const docsDir = resolve(rootDir, '../docs');
const chapters = Array.from({ length: 9 }, (_, i) => `chapter${String(i + 1).padStart(2, '0')}`);

const virtualDocs = () => {
  const virtualId = 'virtual:book-chapters';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'virtual-book-chapters',
    resolveId(id: string) {
      if (id === virtualId) return resolvedId;
    },
    load(id: string) {
      if (id !== resolvedId) return;
      const readme = readFileSync(resolve(docsDir, 'README.md'), 'utf8');
      const data = chapters.map((id) => ({
        id,
        markdown: readFileSync(resolve(docsDir, `${id}.md`), 'utf8'),
      }));
      return `export default ${JSON.stringify({ readme, chapters: data })};`;
    },
    // 书稿改动时让 HMR 感知
    handleHotUpdate({ file, server }: any) {
      if (file.startsWith(docsDir)) {
        const mod = server.moduleGraph.getModuleById(resolvedId);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
};

export default defineConfig({
  base: '/jsvmp-book/',
  plugins: [react(), virtualDocs()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          d3: ['d3'],
          markdown: ['react-markdown', 'remark-gfm'],
        },
      },
    },
  },
});
