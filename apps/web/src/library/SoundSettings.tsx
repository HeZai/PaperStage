import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Headphones, Music2, VolumeX, X } from 'lucide-react';
import type { Profile } from './library.ts';
import { chooseScore, soundscape, type Score } from './soundscape.ts';
import './sound-settings.css';

const titles: Record<Score, string> = {
  sky: '云端来信', moonlight: '月亮碗', garden: '叶子上的清晨', harbor: '风帆与信', workshop: '小巷工作室',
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
    <button type="button" className="audio-settings" aria-label="声音设置" aria-haspopup="dialog"
      aria-expanded={open} title="声音设置" onClick={() => setOpen(true)}>
      {music ? <Music2 size={20} /> : effects ? <Headphones size={20} /> : <VolumeX size={20} />}
      {!slug && <span>声音</span>}
    </button>
    {open && <dialog className="sound-dialog" ref={panel} onClose={() => setOpen(false)}
      aria-labelledby="sound-title" onClick={(e) => { if (e.target === panel.current) panel.current.close() }}>
      <div className="sound-box">
        <button className="close-sound" type="button" aria-label="关闭声音设置" onClick={() => panel.current?.close()}>
          <X size={19} />
        </button>
        <h2 id="sound-title">声音设置</h2>
        <button type="button" role="switch" aria-checked={music} aria-label="背景音乐" onClick={() => change('music')}>
          <span className="sound-symbol"><Music2 size={21} /></span>
          <span>背景音乐<small>{titles[score]}</small></span>
          <span className="sound-switch"><i>{music && <Check size={14} />}</i></span>
        </button>
        <button type="button" role="switch" aria-checked={effects} aria-label="互动音效" onClick={() => change('effects')}>
          <span className="sound-symbol"><AudioLines size={21} /></span>
          <span>互动音效<small>翻页、收藏与答题</small></span>
          <span className="sound-switch"><i>{effects && <Check size={14} />}</i></span>
        </button>
        <p>轻点喇叭听英文，朗读时音乐会自动变轻。部分单词仅显示文字。中文模式可自动翻页。</p>
      </div>
    </dialog>}
  </>;
}
