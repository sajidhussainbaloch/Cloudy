import React, { useState, useEffect, useCallback } from 'react';
import './Mascot.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

interface MascotProps {
  state: AppState;
  onClick: () => void;
}

const PHRASES = [
  'Hi 👋', 'Howdy 🤠', 'Ready when you are 💻', "Whatcha need?",
  "Let's get to work.", 'Ask me anything.', "I'm all yours.",
];
const ANGRY_PHRASES = [
  'Stop that 😑', "I'm working here…", 'Patience, coder 🧠', 'Do you mind??',
];

function Mascot({ state, onClick }: MascotProps) {
  const [phrase, setPhrase] = useState<string | null>(null);
  const [clickCount, setClickCount] = useState(0);
  const [clickTimer, setClickTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = setInterval(() => {
      if (!phrase && state === 'idle' && Math.random() < 0.15) {
        setPhrase(PHRASES[Math.floor(Math.random() * PHRASES.length)]);
        setTimeout(() => setPhrase(null), 2500);
      }
    }, 8000);
    return () => clearInterval(id);
  }, [phrase, state]);

  const handleClick = useCallback(() => {
    const count = clickCount + 1;
    setClickCount(count);
    if (clickTimer) clearTimeout(clickTimer);
    const t = setTimeout(() => setClickCount(0), 1000);
    setClickTimer(t);

    if (count >= 3) {
      setPhrase(ANGRY_PHRASES[Math.floor(Math.random() * ANGRY_PHRASES.length)]);
      
      setClickCount(0);
    } else {
      setPhrase(PHRASES[Math.floor(Math.random() * PHRASES.length)]);
    }
    setTimeout(() => setPhrase(null), 2500);
    onClick();
  }, [clickCount, clickTimer, onClick]);

  const stateClass = `mascot mascot-${state}`;

  return (
    <div className="mascot-wrapper" onClick={handleClick} title="Click me!">
      {phrase && <div className="mascot-bubble">{phrase}</div>}
      <div className={stateClass}>
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
          <defs>
            <linearGradient id="mascot-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
          </defs>
          {/* Body */}
          <ellipse cx="16" cy="17" rx="11" ry="10" fill="url(#mascot-grad)" className="mascot-body" />
          {/* Antenna */}
          <path d="M16 7 L16 4" stroke="url(#mascot-grad)" strokeWidth="1.5" strokeLinecap="round" className="mascot-antenna" />
          <circle cx="16" cy="3.5" r="1.5" fill="#818cf8" className="mascot-antenna-dot" />
          {/* Eyes - idle */}
          <g className="mascot-eyes-open">
            <circle cx="12" cy="15" r="1.8" fill="#fff" />
            <circle cx="20" cy="15" r="1.8" fill="#fff" />
          </g>
          {/* Eyes - sleeping */}
          <g className="mascot-eyes-closed">
            <line x1="10" y1="15" x2="14" y2="15" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="18" y1="15" x2="22" y2="15" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
          </g>
          {/* Eyes - wide (error) */}
          <g className="mascot-eyes-wide">
            <circle cx="12" cy="15" r="2.4" fill="#fff" />
            <circle cx="20" cy="15" r="2.4" fill="#fff" />
            <circle cx="12" cy="15" r="1.2" fill="#0d0d0f" />
            <circle cx="20" cy="15" r="1.2" fill="#0d0d0f" />
          </g>
          {/* Pupils (spinning during thinking) */}
          <g className="mascot-pupils">
            <circle cx="12" cy="15" r="0.9" fill="#0d0d0f" />
            <circle cx="20" cy="15" r="0.9" fill="#0d0d0f" />
          </g>
          {/* Mouth - idle */}
          <path d="M13 20 Q16 22 19 20" stroke="#fff" strokeWidth="1" strokeLinecap="round" fill="none" className="mascot-mouth" />
        </svg>
      </div>
    </div>
  );
}

export default Mascot;
