/**
 * Syncs `<html>` theme class and `<meta name="theme-color">` tags so iOS Safari
 * and Home Screen Web Apps match the user's selected Light/Dark theme.
 */
export function applyDocumentTheme(useDark: boolean): void {
  const root = document.documentElement;
  root.classList.remove('dark', 'light');
  root.classList.add(useDark ? 'dark' : 'light');

  const color = useDark ? '#0B0E16' : '#EDF1F8';
  root.style.backgroundColor = color;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((meta) => {
    meta.setAttribute('content', color);
  });
}
