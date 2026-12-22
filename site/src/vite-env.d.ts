/// <reference types="vite/client" />

declare module 'virtual:book-chapters' {
  const value: {
    readme: string;
    chapters: Array<{ id: string; markdown: string }>;
  };
  export default value;
}
