// The colour theme the developer picked; dark unless they chose light. Pure, so the Node test runner can load it.
export type Theme = "light" | "dark";

export const THEME_KEY = "proctord-theme";

export function storedTheme(value: string | null | undefined): Theme {
  return value === "light" ? "light" : "dark";
}

export function otherTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}
