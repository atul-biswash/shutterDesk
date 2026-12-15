export const THEME_STORAGE_KEY = "calotype-theme";
export const THEME_CHANGE_EVENT = "calotype-theme-change";
export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const isThemePreference = (value: unknown): value is ThemePreference =>
  typeof value === "string" && (THEME_PREFERENCES as readonly string[]).includes(value);

export const themeScript = `(() => {
  const key = ${JSON.stringify(THEME_STORAGE_KEY)};
  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const prefersDark = () => {
    let preference = null;
    try {
      preference = window.localStorage.getItem(key);
    } catch {}
    return preference === "dark" || (preference !== "light" && media.matches);
  };
  const update = () => {
    const dark = prefersDark();
    if (root.classList.contains("dark") === dark) return;
    const pause = document.createElement("style");
    pause.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.appendChild(pause);
    root.classList.toggle("dark", dark);
    window.getComputedStyle(root).getPropertyValue("color");
    window.setTimeout(() => pause.remove(), 1);
  };
  root.classList.toggle("dark", prefersDark());
  media.addEventListener("change", update);
  window.addEventListener("storage", (event) => {
    if (event.key === key) update();
  });
  window.addEventListener(${JSON.stringify(THEME_CHANGE_EVENT)}, update);
})();`;
