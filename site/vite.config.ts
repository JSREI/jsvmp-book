import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));

/**
 * 书籍原文直接从 ../docs 读取，构建时内联进 bundle。
 * 好处：站点与书稿单一数据源，改书稿即改站点；构建产物可直接部署到任意静态托管。
 */
const docsDir = resolve(rootDir, '../docs');
const codeDir = resolve(rootDir, '../code');
const chapters = Array.from({ length: 9 }, (_, i) => `chapter${String(i + 1).padStart(2, '0')}`);

const virtualDocs = (): Plugin => {
  const virtualId = 'virtual:book-chapters';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'virtual-book-chapters',
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    load(id) {
      if (id !== resolvedId) return;
      const readme = readFileSync(resolve(docsDir, 'README.md'), 'utf8');
      const data = chapters.map((id) => ({
        id,
        markdown: readFileSync(resolve(docsDir, `${id}.md`), 'utf8'),
      }));
      return `export default ${JSON.stringify({ readme, chapters: data })};`;
    },
    // 书稿改动时让 HMR 感知
    handleHotUpdate({ file, server }) {
      if (file.startsWith(docsDir)) {
        const mod = server.moduleGraph.getModuleById(resolvedId);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
};

/**
 * 书稿里用 ../code/... 引用图片（如第 5 章的架构图）。
 * 构建时把这些图片复制到产物的 /code 目录下，正文里的相对路径即可直接命中。
 */
const bookImages = (): Plugin => ({
  name: 'book-images',
  async closeBundle() {
    const outDir = resolve(rootDir, 'dist');
    const pairs: Array<{ from: string; to: string }> = [];
    const walk = async (dir: string) => {
      let entries: Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }> = [];
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) {
          if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
          await walk(full);
        } else if (extname(e.name).toLowerCase() === '.png' || extname(e.name).toLowerCase() === '.jpg' || extname(e.name).toLowerCase() === '.svg') {
          pairs.push({ from: full, to: join(outDir, relative(resolve(rootDir, '..'), full)) });
        }
      }
    };
    await walk(codeDir);
    for (const p of pairs) {
      await mkdir(dirname(p.to), { recursive: true });
      await copyFile(p.from, p.to);
    }
    if (pairs.length) console.log(`[book-images] 复制 ${pairs.length} 张书稿图片到产物目录`);
  },
});

export default defineConfig({
  base: '/jsvmp-book/',
  plugins: [react(), virtualDocs(), bookImages()],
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

