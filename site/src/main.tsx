import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/global.css';
import './styles/shell.css';
import './styles/markdown.css';
import './styles/home.css';
import './styles/chapter.css';
import './styles/ui.css';
import './styles/labs.css';

/**
 * GitHub Pages 没有服务端重写：直接打开 /jsvmp-book/chapters/chapter05 会落到 404.html。
 * 404.html 把原路径塞进 ?p=... 并跳回入口，这里在挂载前把路径还原到 history 中，
 * 让 BrowserRouter 读到的仍是用户真正想访问的地址。
 */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
const params = new URLSearchParams(window.location.search);
const restored = params.get('p');
if (restored !== null) {
  params.delete('p');
  const rest = params.toString();
  const target = `${basename}/${restored}${rest ? `?${rest}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', target);
}

// 入口路径需要带结尾斜杠，否则相对资源会挂到错误层级
window.addEventListener('error', (e) => {
  // 只在应用压根没启动时兜底；运行中的组件错误交给 React 自己处理，别把整页清空
  const el = document.getElementById('root');
  if (el && el.childElementCount === 0) {
    el.innerHTML = `<pre style="padding:32px;color:#ff7a7a;font-family:monospace;white-space:pre-wrap">启动失败：${String(e.message)}</pre>`;
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={basename}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
