/**
 * 书籍数据：章节正文（构建时从 ../docs 内联）、章节元信息、按二级标题切分。
 */

import raw from 'virtual:book-chapters';

export interface ChapterMeta {
  id: string;
  num: string;
  title: string;
  en: string;
  tagline: string;
  accent: string;
  /** 章节内插入的交互实验：after 为二级标题编号（如 "3.2"），lab 为实验 id */
  demos: Array<{ after: string; lab: LabId }>;
}

export type LabId =
  | 'pipeline'
  | 'ast'
  | 'isa'
  | 'bytecode'
  | 'vm'
  | 'obfuscator'
  | 'perf'
  | 'calculator'
  | 'rewrite'
  | 'cfg'
  | 'vm3d'
  | 'integrity';

export interface LabMeta {
  id: LabId;
  title: string;
  en: string;
  blurb: string;
  accent: string;
}

export const LABS: LabMeta[] = [
  { id: 'pipeline', title: '保护流水线', en: 'Pipeline', blurb: '源码如何一步步变成受保护的字节码与 VM 运行时', accent: '#46e0d0' },
  { id: 'ast', title: 'AST 探查器', en: 'AST Explorer', blurb: '实时解析 JavaScript 源码，展开抽象语法树并联动高亮源码', accent: '#a78bfa' },
  { id: 'isa', title: '指令集工作台', en: 'ISA Workbench', blurb: '浏览自定义指令集，逐字节观察指令如何被编码', accent: '#ffb86b' },
  { id: 'bytecode', title: '字节码视图', en: 'Bytecode', blurb: '静态展示一条指令的字段布局，并验证解码可逆', accent: '#ff6fb5' },
  { id: 'vm', title: '虚拟机单步调试器', en: 'VM Debugger', blurb: '逐条执行自定义指令：寄存器、作用域链、调用栈与输出', accent: '#46e0d0' },
  { id: 'obfuscator', title: '混淆实验室', en: 'Obfuscator', blurb: '操作码重映射、操作数加密、NOP 注入与常量加密', accent: '#ff6fb5' },
  { id: 'perf', title: '性能实验室', en: 'Performance', blurb: '实测解释执行的代价，以及优化前后的步数与耗时', accent: '#ffb86b' },
  { id: 'calculator', title: '受保护计算器', en: 'Case Study', blurb: '把计算器核心逻辑编译进 VM，并叠加多层保护', accent: '#86efac' },
  { id: 'rewrite', title: 'AST 改写沙盒', en: 'Rewrite Sandbox', blurb: '内联改写、变量提升、作用域遮蔽——改写前后指令流与语义对照', accent: '#a78bfa' },
  { id: 'cfg', title: '控制流图', en: 'Control Flow', blurb: '把指令切成基本块，画出跳转与回边，并叠加真实执行热度', accent: '#60a5fa' },
  { id: 'vm3d', title: '三维虚拟机', en: '3D VM', blurb: '寄存器立柱、实参立方体、调用栈厚板——用 three.js 把运行时空间化', accent: '#46e0d0' },
  { id: 'integrity', title: '完整性校验', en: 'Integrity', blurb: '手改一颗字节，看结构检查与指纹链如何一层层发现它', accent: '#ff6fb5' },
];

export const CHAPTERS: ChapterMeta[] = [
  {
    id: 'chapter01',
    num: '01',
    title: 'JSVMP 概述',
    en: 'Overview',
    tagline: '把代码藏进解释器：一种重构执行方式的保护思路',
    accent: '#46e0d0',
    demos: [
      { after: '1.3', lab: 'pipeline' },
      { after: '1.5', lab: 'vm3d' },
    ],
  },
  {
    id: 'chapter02',
    num: '02',
    title: 'JavaScript 代码分析',
    en: 'Analysis',
    tagline: '一切转换的起点：抽象语法树与作用域',
    accent: '#a78bfa',
    demos: [
      { after: '2.1', lab: 'ast' },
      { after: '2.3', lab: 'rewrite' },
    ],
  },
  {
    id: 'chapter03',
    num: '03',
    title: '设计虚拟机指令集',
    en: 'Instruction Set',
    tagline: '为 JavaScript 语义打造一套专属机器语言',
    accent: '#ffb86b',
    demos: [
      { after: '3.3', lab: 'isa' },
      { after: '3.6', lab: 'bytecode' },
      { after: '3.7', lab: 'integrity' },
    ],
  },
  {
    id: 'chapter04',
    num: '04',
    title: 'AST 转换为 VM 指令',
    en: 'Compiler',
    tagline: '从语法树到指令流：编译前端的中端之旅',
    accent: '#ff6fb5',
    demos: [
      { after: '4.3', lab: 'rewrite' },
      { after: '4.5', lab: 'vm' },
    ],
  },
  {
    id: 'chapter05',
    num: '05',
    title: '虚拟机解释器开发',
    en: 'Interpreter',
    tagline: '寄存器、环境链与栈帧构成的运行时',
    accent: '#46e0d0',
    demos: [
      { after: '5.3', lab: 'vm3d' },
      { after: '5.4', lab: 'cfg' },
    ],
  },
  {
    id: 'chapter06',
    num: '06',
    title: '代码混淆与保护',
    en: 'Obfuscation',
    tagline: '让字节码本身也成为谜题',
    accent: '#ff6fb5',
    demos: [
      { after: '6.3', lab: 'obfuscator' },
      { after: '6.5', lab: 'integrity' },
    ],
  },
  {
    id: 'chapter07',
    num: '07',
    title: '性能优化',
    en: 'Performance',
    tagline: '在保护强度与执行速度之间找平衡',
    accent: '#ffb86b',
    demos: [
      { after: '7.2', lab: 'perf' },
      { after: '7.3', lab: 'cfg' },
    ],
  },
  {
    id: 'chapter08',
    num: '08',
    title: '实战案例',
    en: 'Case Studies',
    tagline: '把技术装进真实产品的骨架里',
    accent: '#86efac',
    demos: [{ after: '8.1', lab: 'calculator' }],
  },
  {
    id: 'chapter09',
    num: '09',
    title: '总结与展望',
    en: 'Outlook',
    tagline: '攻防仍在继续',
    accent: '#a78bfa',
    demos: [],
  },
];

export interface Section {
  /** 二级标题编号，如 "2.4"；引言段为 null */
  number: string | null;
  heading: string | null;
  body: string;
  id: string;
}

export interface ParsedChapter {
  meta: ChapterMeta;
  title: string;
  sections: Section[];
  readingMinutes: number;
  charCount: number;
}

function splitSections(markdown: string): Section[] {
  const lines = markdown.split('\n');
  const sections: Section[] = [];
  let current: Section = { number: null, heading: null, body: '', id: 'intro' };
  let inFence = false;
  let seq = 0;

  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^##\s+(.*)$/);
    if (m) {
      sections.push(current);
      const heading = m[1].trim();
      const numMatch = heading.match(/^(\d+\.\d+)/);
      current = {
        number: numMatch ? numMatch[1] : null,
        heading,
        body: '',
        id: `sec-${seq++}`,
      };
      continue;
    }
    if (!inFence && /^#\s+/.test(line)) continue;
    current.body += line + '\n';
  }
  sections.push(current);
  return sections.map((s) => ({ ...s, body: s.body.trim() }));
}

function countReading(markdown: string): { readingMinutes: number; charCount: number } {
  const cjk = (markdown.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const words = (markdown.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) ?? []).length;
  const chars = cjk + words;
  return { charCount: chars, readingMinutes: Math.max(1, Math.round(cjk / 320 + words / 200)) };
}

export interface Book {
  intro: string;
  chapters: ParsedChapter[];
}

function build(): Book {
  const byId = new Map(raw.chapters.map((c) => [c.id, c.markdown]));
  const chapters = CHAPTERS.map((meta) => {
    const md = byId.get(meta.id) ?? '';
    const title = (md.match(/^#\s+(.*)$/m)?.[1] ?? meta.title).trim();
    const { readingMinutes, charCount } = countReading(md);
    return { meta, title, sections: splitSections(md), readingMinutes, charCount };
  });
  return { intro: raw.readme, chapters };
}

let cache: Book | null = null;
export function getBook(): Book {
  if (!cache) cache = build();
  return cache;
}

export function getChapter(id: string): ParsedChapter | undefined {
  return getBook().chapters.find((c) => c.meta.id === id);
}

/** 用编号前缀找二级标题所在段落（含其后直到下一个二级标题之前的内容） */
export function findSection(chapter: ParsedChapter, number: string): Section | undefined {
  return chapter.sections.find((s) => s.number === number);
}
