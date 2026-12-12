import type { Theme } from "../theme.ts"

type ThemeToggleProps = {
  theme: Theme
  onChange: (theme: Theme) => void
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  return (
    <div className="topbar">
      <div className="theme-toggle" role="group" aria-label="Colour theme">
        {(["light", "dark"] as const).map((option) => (
          <button key={option} type="button" aria-pressed={theme === option} onClick={() => onChange(option)}>
            <span aria-hidden="true">{option === "light" ? "☀" : "☾"}</span>
            {option === "light" ? "Light" : "Dark"}
          </button>
        ))}
      </div>
    </div>
  )
}
