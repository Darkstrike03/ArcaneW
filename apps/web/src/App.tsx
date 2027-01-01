import { useState } from 'react';
import { TestChamber } from './chamber/TestChamber';

type Mode = 'research' | 'arena';

const tabLabels: Record<Mode, string> = {
  research: 'Research',
  arena: 'Arena',
};

function ArenaPlaceholder() {
  return (
    <section className="card">
      <h1>Arena</h1>
      <p>Cast your prepared spells against enemies. Every pixel is mana.</p>
      <p className="eta">Arena gameplay arrives with M6.</p>
    </section>
  );
}

export function App() {
  const [mode, setMode] = useState<Mode>('research');

  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">Arcane World</span>
        <nav className="tabs" aria-label="Mode">
          {(Object.keys(tabLabels) as Mode[]).map((id) => (
            <button
              key={id}
              type="button"
              className={id === mode ? 'tab active' : 'tab'}
              aria-pressed={id === mode}
              onClick={() => setMode(id)}
            >
              {tabLabels[id]}
            </button>
          ))}
        </nav>
      </header>

      <main className={mode === 'research' ? 'stage wide' : 'stage'}>
        {mode === 'research' ? <TestChamber /> : <ArenaPlaceholder />}
      </main>

      <footer className="footer">
        <span>v0.0.0 — early development</span>
        <span>GPL-3.0-only</span>
      </footer>
    </div>
  );
}
