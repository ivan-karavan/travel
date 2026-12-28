(function () {
  'use strict';
  const key = 'tabi-theme';
  const media = matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try { choice = localStorage.getItem(key); } catch { /* Use device preference. */ }
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    const button = document.getElementById('theme-toggle');
    if (button) {
      const label = theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
      button.setAttribute('aria-label', label); button.title = label;
      button.textContent = theme === 'dark' ? '☀  Включить светлую тему' : '☾  Включить тёмную тему';
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171e1c' : '#f4f6f1');
  }
  apply(['light', 'dark'].includes(choice) ? choice : media.matches ? 'dark' : 'light');
  document.addEventListener('DOMContentLoaded', () => apply(document.documentElement.dataset.theme));
  document.addEventListener('click', event => {
    if (!event.target.closest('#theme-toggle')) return;
    choice = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, choice); } catch { /* Preference stays for this visit. */ }
    apply(choice);
  });
  media.addEventListener('change', () => { if (!['light', 'dark'].includes(choice)) apply(media.matches ? 'dark' : 'light'); });
}());
