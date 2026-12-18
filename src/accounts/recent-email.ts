const key = 'codepath:recent-email';
export function recentEmail(): string {
  try {
    const value = localStorage.getItem(key) ?? '';
    return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : '';
  } catch { return ''; }
}
export function rememberEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  try { localStorage.setItem(key, email); } catch { /* Storage can be unavailable. */ }
}
