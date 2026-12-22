const key = "strudelgedudel-appearance";
export function setupAppearance(root: HTMLElement, warn: (message: string) => void) {
  const theme = root.querySelector<HTMLSelectElement>('[data-studio-style="theme"]')!;
  const size = root.querySelector<HTMLSelectElement>('[data-studio-style="size"]')!;
  const compact = root.querySelector<HTMLInputElement>('[data-studio-style="compact"]')!;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    theme.value = saved?.theme;
    size.value = saved?.size;
    compact.checked = saved?.compact === true;
  } catch { /* Invalid preferences fall back to the defaults. */ }
  if (!theme.value) theme.value = "slate";
  if (!size.value) size.value = "14";
  function apply() {
    const el = document.documentElement;
    el.dataset.theme = theme.value;
    el.classList.toggle("compact", compact.checked);
    el.style.setProperty("--code-size", size.value + "px");
  }
  apply();
  root.addEventListener("change", event => {
    if (!(event.target as Element).matches("[data-studio-style]")) return;
    apply();
    try { localStorage.setItem(key, JSON.stringify({ theme: theme.value, size: size.value, compact: compact.checked })); }
    catch { warn("Display settings could not be saved."); }
  });
}
