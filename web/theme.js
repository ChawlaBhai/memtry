// Runs before the first paint so the page never flashes the wrong colours.
const night = matchMedia('(prefers-color-scheme: dark)');
const paint = () => { let t; try { t = localStorage.getItem('memtry-theme'); } catch { /* storage is off */ } document.documentElement.dataset.theme = t === 'light' || t === 'dark' ? t : night.matches ? 'dark' : 'light'; };
paint(); night.addEventListener('change', paint);
