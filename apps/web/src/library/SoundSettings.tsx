import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Headphones, Music2, VolumeX, X } from 'lucide-react';
import type { Profile } from './library.ts';
import { chooseScore, soundscape, type Score } from './soundscape.ts';
import './sound-settings.css';

const titles: Record<Score, string> = {
  sky: 'A Letter from the Clouds', moonlight: 'Moon in a Bowl', garden: 'Morning on a Leaf', harbor: 'Sails and Letters', workshop: 'The Lane Workshop',
};

export function SoundSettings({ profile, save, slug }: {
  profile: Profile; save: (change: Partial<Profile>) => void; slug?: string;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const { music, effects } = profile;
  const score = chooseScore(slug);
  useEffect(() => {
    if (open) panel.current?.showModal();
  }, [open]);
  function change(kind: 'effects' | 'music') {
    const enabled = !profile[kind];
    const patch = { [kind]: enabled };
    soundscape.configure({ ...patch, score });
    if (enabled) {
      void soundscape.unlock();
      if (kind === 'effects') soundscape.play('heart');
    }
    save(patch);
  }
  return <>
    <button type="button" className="audio-settings" aria-label="Sound settings" aria-haspopup="dialog"
      aria-expanded={open} title="Sound settings" onClick={() => setOpen(true)}>
      {music ? <Music2 size={20} /> : effects ? <Headphones size={20} /> : <VolumeX size={20} />}
      {!slug && <span>Sound</span>}
    </button>
    {open && <dialog className="sound-dialog" ref={panel} onClose={() => setOpen(false)}
      aria-labelledby="sound-title" onClick={(e) => { if (e.target === panel.current) panel.current.close() }}>
      <div className="sound-box">
        <button className="close-sound" type="button" aria-label="Close sound settings" onClick={() => panel.current?.close()}>
          <X size={19} />
        </button>
        <h2 id="sound-title">Sound settings</h2>
        <button type="button" role="switch" aria-checked={music} aria-label="Background music" onClick={() => change('music')}>
          <span className="sound-symbol"><Music2 size={21} /></span>
          <span>Background music<small>{titles[score]}</small></span>
          <span className="sound-switch"><i>{music && <Check size={14} />}</i></span>
        </button>
        <button type="button" role="switch" aria-checked={effects} aria-label="Sound effects" onClick={() => change('effects')}>
          <span className="sound-symbol"><AudioLines size={21} /></span>
          <span>Sound effects<small>Page turns, favorites and quizzes</small></span>
          <span className="sound-switch"><i>{effects && <Check size={14} />}</i></span>
        </button>
        <p>Music softens during narration. Tap a word to hear it. Some words have no recording.</p>
      </div>
    </dialog>}
  </>;
}
