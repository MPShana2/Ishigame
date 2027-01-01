// Runs before the page is first drawn, so it opens in the chosen theme and text size. app.js keeps these up to date.
try {
  const [theme, size] = JSON.parse(localStorage.getItem('ishigame-look')) ?? ['auto', 100], root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty('--scale', String(size / 100));
  if (theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)) document.querySelector('meta[name=theme-color]').content = '#17231F';
} catch { /* app.js sets them a moment later */ }
