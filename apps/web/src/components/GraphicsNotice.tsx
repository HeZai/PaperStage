import { useState } from 'react';
import { Info, X } from 'lucide-react';
import type { Graphics } from '../engine/graphics.ts';
import './graphics.css';

export function GraphicsNotice({ mode }: { mode: Graphics }) {
  const [closed, setClosed] = useState(false);
  const [showHelp, toggleHelp] = useState(false);
  if (mode === 'accelerated' || closed) return null;
  return (
    <aside className="graphics-note" aria-label="Graphics settings">
      <Info size={19} aria-hidden />
      <div>
        <div role="status">
          <strong>Hardware acceleration is off or unavailable.</strong>{' '}
          {mode === 'software'
            ? 'Software rendering may be slower.'
            : 'Reading in picture mode. Tap the picture to play.'}
        </div>
        <button
          className="graphics-help"
          type="button"
          aria-expanded={showHelp}
          onClick={() => toggleHelp(!showHelp)}
        >
          {showHelp ? 'Hide instructions' : 'How to enable'}
        </button>
        {showHelp && (
          <p>
            In your browser settings, search for “graphics acceleration” or “hardware acceleration”. Enable it
            and restart the browser. For 3D, use a device that supports WebGL 2.
          </p>
        )}
      </div>
      <button
        className="graphics-close"
        type="button"
        aria-label="Dismiss graphics notice"
        onClick={() => setClosed(true)}
      >
        <X size={19} />
      </button>
    </aside>
  );
}
