const LETTERS = ["H", "A", "L", "D", "E", "N"]
const STEP = 0.22

type SplashProps = {
  onStart: () => void
}

/** Opening screen: the HALDEN wordmark writes itself stroke by stroke, then fills in. */
export function Splash({ onStart }: SplashProps) {
  const drawEnd = LETTERS.length * STEP + 1.1
  return (
    <main className="splash">
      <div className="splash-mark">
        <svg className="wordmark" viewBox="0 0 640 120" role="img" aria-label="Halden">
          {LETTERS.map((letter, index) => (
            <text
              key={letter + index}
              x={60 + index * 104}
              y={88}
              textAnchor="middle"
              style={{ animationDelay: `${index * STEP}s, ${drawEnd + index * 0.05}s` }}
            >
              {letter}
            </text>
          ))}
          <line
            className="wordmark-rule"
            x1={20}
            x2={620}
            y1={112}
            y2={112}
            style={{ animationDelay: `${drawEnd - 0.2}s` }}
          />
        </svg>
        <p className="splash-tag" style={{ animationDelay: `${drawEnd + 0.3}s` }}>
          Imaging archive · hot, warm and cold storage
        </p>
      </div>
      <button
        type="button"
        className="primary splash-start"
        style={{ animationDelay: `${drawEnd + 0.6}s` }}
        onClick={onStart}
      >
        Start
      </button>
    </main>
  )
}
