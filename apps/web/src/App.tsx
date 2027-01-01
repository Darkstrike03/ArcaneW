import { useState } from 'react';

type Mode = 'research' | 'arena';

const panels: Record<Mode, { title: string; blurb: string; eta: string }> = {
  research: {
    title: 'Research',
    blurb: 'Build spells from runes and shapes, then test them in the chamber.',
    eta: 'Spell board and test chamber arrive with M2–M5.',
  },
  arena: {
    title: 'Arena',
    blurb: 'Cast your prepared spells against enemies. Every pixel is mana.',
    eta: 'Arena gameplay arrives with M6.',
  },
};

export function App() {
  const [mode, setMode] = useState<Mode>('research');
  const panel = panels[mode];

  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">Arcane World</span>
        <nav className="tabs" aria-label="Mode">
          {(Object.keys(panels) as Mode[]).map((id) => (
            <button
              key={id}
              type="button"
              className={id === mode ? 'tab active' : 'tab'}
              aria-pressed={id === mode}
              onClick={() => setMode(id)}
            >
              {panels[id].title}
            </button>
          ))}
        </nav>
      </header>

      <main className="stage">
        <section className="card">
          <h1>{panel.title}</h1>
          <p>{panel.blurb}</p>
          <p className="eta">{panel.eta}</p>
        </section>
      </main>

      <footer className="footer">
        <span>v0.0.0 — early development</span>
        <span>GPL-3.0-only</span>
      </footer>
    </div>
  );
}
