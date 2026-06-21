import React, { useState, useEffect, useCallback } from 'react';
import './Mascot.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

interface MascotProps {
  state: AppState;
  onClick: () => void;
  size?: number;
  silent?: boolean;
}

function Mascot({ state, onClick, size = 40, silent = false }: MascotProps) {
  const [phrase, setPhrase] = useState<string | null>(null);
  const [clicks, setClicks] = useState(0);
  const [timer, setTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (silent) return;
    const id = setInterval(() => {
      if (!phrase && state === 'idle' && Math.random() < 0.12) {
        setPhrase('Hi!');
        setTimeout(() => setPhrase(null), 2500);
      }
    }, 10000);
    return () => clearInterval(id);
  }, [phrase, state, silent]);

  const handleClick = useCallback(() => {
    if (silent) { onClick(); return; }
    const c = clicks + 1; setClicks(c);
    if (timer) clearTimeout(timer);
    const t = setTimeout(() => setClicks(0), 1000); setTimer(t);
    setPhrase(c >= 3 ? ['Stop that.', 'Patience!'][Math.floor(Math.random() * 2)] : 'Hi!');
    if (c >= 3) setClicks(0);
    setTimeout(() => setPhrase(null), 2500);
    onClick();
  }, [clicks, timer, onClick, silent]);

  const s = size;

  return (
    <div className={`mascot-wrapper ${silent ? 'mascot-silent' : ''}`} onClick={handleClick} title={silent ? undefined : 'Click me!'}>
      {phrase && !silent && <div className="mascot-bubble">{phrase}</div>}
      <div className={`mascot mascot-${state}`}>
        <svg width={s} height={s} viewBox="0 0 690 690" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id="mascot-glow">
              <feDropShadow dx="0" dy="4" stdDeviation="8" floodColor="#8B5CF6" floodOpacity="0.3"/>
            </filter>
          </defs>
          <g transform="translate(345,345)" filter="url(#mascot-glow)">
            <circle cx="0" cy="0" r="148" fill="none" stroke="#8B5CF6" strokeWidth="28" strokeLinecap="round" strokeDasharray="820 1000" transform="rotate(-108)">
              <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="148" fill="none" stroke="#A78BFA" strokeWidth="8" strokeLinecap="round" strokeDasharray="72 1000" strokeDashoffset="-836" transform="rotate(-108)">
              <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="84" fill="none" stroke="#8B5CF6" strokeWidth="14" strokeLinecap="round" strokeDasharray="456 1000" transform="rotate(-130)">
              <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="84" fill="none" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" strokeDasharray="34 1000" strokeDashoffset="-470" transform="rotate(-130)">
              <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="20" fill="#8B5CF6"/>
            <circle cx="0" cy="0" r="8" fill="#0B1020"/>
          </g>
        </svg>
      </div>
    </div>
  );
}

export default Mascot;
