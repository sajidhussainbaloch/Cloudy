import React, { useState, useEffect, useRef } from 'react';

interface ThinkingPanelProps {
  messageLength: number;
  completed: boolean;
  elapsed: number;
  onExpand?: () => void;
}

interface ThinkStep {
  label: string;
  sub: string | null;
  isHeader?: boolean;
  isCorrection?: boolean;
}

const LIGHT_STEPS: ThinkStep[] = [
  { label: 'Starting...', sub: null },
  { label: 'Simple greeting detected', sub: null },
  { label: 'Composing response', sub: null },
];
const MEDIUM_STEPS: ThinkStep[] = [
  { label: 'Analyzing...', sub: null },
  { label: 'Parsing question structure', sub: 'question type: general' },
  { label: 'Searching internal knowledge', sub: 'confidence: high' },
  { label: 'Structuring answer', sub: null },
  { label: 'Formatting output', sub: null },
];
const HEAVY_STEPS: ThinkStep[] = [
  { label: 'DEEP ANALYSIS', sub: null, isHeader: true },
  { label: 'Deconstructing request', sub: 'complexity: high' },
  { label: 'Breaking into sub-problems', sub: 'evaluating 3 approaches...' },
  { label: 'Solving sub-problem 1', sub: 'selected: approach B' },
  { label: 'Solving sub-problem 2', sub: null },
  { label: 'Solving sub-problem 3', sub: 'found 2 edge cases' },
  { label: 'Merging solutions', sub: null },
  { label: 'Running internal review', sub: 'correction made on step 3', isCorrection: true },
  { label: 'Optimizing output structure', sub: null },
  { label: 'Final formatting', sub: null },
];

function ThinkingPanel({ messageLength, completed, elapsed }: ThinkingPanelProps) {
  const steps = messageLength < 15 ? LIGHT_STEPS
    : messageLength < 80 ? MEDIUM_STEPS
    : HEAVY_STEPS;
  const totalSteps = steps.length;
  const stepInterval = Math.max(200, Math.min(800, (elapsed / totalSteps) * 0.7));
  const [visibleSteps, setVisibleSteps] = useState(completed ? totalSteps : 0);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (completed) { setVisibleSteps(totalSteps); return; }
    if (visibleSteps >= totalSteps) return;
    const timer = setTimeout(() => setVisibleSteps(v => v + 1), stepInterval);
    return () => clearTimeout(timer);
  }, [visibleSteps, completed, totalSteps, stepInterval]);

  useEffect(() => {
    if (completed && !collapsed) {
      const t = setTimeout(() => setCollapsed(true), 1200);
      return () => clearTimeout(t);
    }
  }, [completed, collapsed]);

  if (collapsed) {
    return (
      <div className="think-collapsed" onClick={() => setCollapsed(false)}>
        <span className="think-collapsed-icon">◈</span>
        <span className="think-collapsed-text">Thought for {(elapsed / 1000).toFixed(1)}s</span>
        <span className="think-collapsed-expand">expand ▾</span>
      </div>
    );
  }

  return (
    <div className="think-panel">
      <div className="think-spine">
        {steps.map((step, i) => {
          const isVisible = i < visibleSteps;
          const isCurrent = i === visibleSteps - 1;
          const isLast = i === totalSteps - 1;

          return (
            <div key={i} className={`think-step ${isVisible ? 'visible' : ''} ${isCurrent && !completed ? 'current' : ''} ${step.isHeader ? 'header' : ''} ${step.isCorrection ? 'correction' : ''} ${isLast && completed ? 'done' : ''}`}>
              <div className="think-connector">
                {isLast && completed ? (
                  <span className="think-connector-icon done">◉</span>
                ) : i === 0 ? (
                  <span className={`think-connector-icon start ${isCurrent && !completed ? 'pulse' : ''}`}>◈</span>
                ) : (
                  <span className="think-connector-line">├─</span>
                )}
              </div>
              <div className="think-step-body">
                <span className="think-step-label">
                  {step.isHeader && isCurrent && !completed ? '~~~ ' : ''}
                  {step.label}
                  {step.isHeader && isCurrent && !completed ? ' ~~~' : ''}
                  {isLast && completed && ' — responding now'}
                </span>
                {step.sub && (
                  <span className={`think-step-sub ${step.isCorrection ? 'correction' : ''}`}>
                    └─ {step.sub}
                    {step.isCorrection && ' ⚡'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {!completed && visibleSteps > 0 && totalSteps > 6 && (
        <div className="think-counter">[step {Math.min(visibleSteps, totalSteps)} of {totalSteps}]</div>
      )}
    </div>
  );
}

export default ThinkingPanel;
