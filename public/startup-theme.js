try {
  const root = document.documentElement;
  for (const key of ['canvas', 'accent', 'accent-original', 'text']) {
    const value = localStorage.getItem('codepath.startup-' + key);
    if (/^#[0-9a-f]{6}$/i.test(value ?? '')) root.style.setProperty('--startup-' + key, value);
  }
  const theme = localStorage.getItem('codepath.startup-scheme');
  if (theme === 'light' || theme === 'dark') root.style.setProperty('--startup-scheme', theme === 'light' ? 'only light' : theme);
} catch { /* Storage can be disabled. */ }
