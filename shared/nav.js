
// 右下角悬浮导航栏：返回顶部 / 返回角色选择（所有角色页共用）
export function initNav() {
  const box = document.createElement('div');
  box.className = 'site-nav';
  box.innerHTML = '<a href="../index.html" title="返回角色选择">← 角色选择</a><button type="button" title="返回顶部">↑ 顶部</button>';
  document.body.appendChild(box);
  box.querySelector('button').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const st = document.createElement('style');
  st.textContent = '.site-nav{position:fixed;right:16px;bottom:66px;z-index:60;display:flex;flex-direction:column;gap:6px}'
    + '.site-nav a,.site-nav button{display:block;text-decoration:none;text-align:center;padding:6px 10px;border-radius:8px;'
    + 'border:1px solid #c9c3b6;background:#fff;color:#2f7fd1;font-size:12px;font-weight:600;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.10)}'
    + '.site-nav a:hover,.site-nav button:hover{border-color:#2f7fd1;background:#f5f9ff}';
  document.head.appendChild(st);
}
