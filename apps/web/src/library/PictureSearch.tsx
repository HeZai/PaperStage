import { useRef, useState } from 'react';
import { Check, ChevronRight, Lightbulb, RotateCcw, ScanSearch, Star, X } from 'lucide-react';
import type { Discovery } from '@paperstage/schema';
import { targetGeometry } from './discovery.ts';
import { soundscape } from './soundscape.ts';
import './picture-search.css';

export interface PictureChallenge {
  clue: Discovery;
  found: boolean;
  count: number;
  total: number;
  onFound: () => void;
  onOpen: () => void;
}

export function PictureSearch({ clue, found, count, total, onFound, onOpen, source, alt }: PictureChallenge & {
  source: string;
  alt: string;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'new' | 'hint' | 'guide' | 'success'>('new');
  const [open, setOpen] = useState(false);
  const success = state === 'success';
  const { tap, marker } = targetGeometry(clue.bounds);
  function help() {
    if (!success) setState(state === 'new' ? 'hint' : 'guide');
  }
  function win() {
    if (success) return;
    setState('success');
    onFound();
    soundscape.play('success');
  }

  return <>
    <button type="button" className="find-trigger" aria-label={found ? '查看已找到的细节' : '看图找一找'}
      aria-haspopup="dialog" data-found={found} onClick={() => {
        onOpen();
        setState(found ? 'success' : 'new');
        setOpen(true);
        panel.current?.showModal();
      }}>
      {found ? <Star size={18} fill="#F6BB35" /> : <ScanSearch size={19} />}
      {found ? '找到了' : '找一找'}
    </button>
    <dialog ref={panel} className="find-panel" aria-labelledby="picture-question"
      onClose={() => setOpen(false)} onClick={(e) => { if (e.target === panel.current) panel.current.close() }}>
      {open && <div className="find-inner">
        <div className="find-intro">
          <div className="find-head">
            <span><ScanSearch size={19} />看图找一找</span>
            <span className="find-count" aria-label={'本书已找到 ' + count + ' 处，共 ' + total + ' 处'}>
              <Star size={16} fill="#FBC857" />{count} / {total}
            </span>
          </div>
          <h2 id="picture-question">{clue.question}</h2>
        </div>
        <button type="button" className="close-panel" aria-label="关闭找一找" onClick={() => panel.current?.close()}><X /></button>
        <div className="find-field" data-state={state} onClick={help}>
          <img src={source} alt={alt} lang="en" width="640" height="480" draggable={false} />
          <button type="button" aria-label="选中画面细节" aria-describedby="picture-question"
            className="find-target" aria-pressed={success} style={tap}
            onClick={(e) => { e.stopPropagation(); win() }} />
          {(success || state === 'guide') && <span aria-hidden="true" className="find-ring" style={marker}>
            {success && <span><Check size={17} strokeWidth={3} /></span>}
          </span>}
        </div>
        <div className="find-end">
          <p className="find-message" role="status" data-success={success}>
            {success ? <Star size={20} fill="#FBC857" /> : <Lightbulb size={19} />}
            {success ? clue.feedback : state === 'new' ? '在图上点一点，找出答案吧。' : clue.hint}
          </p>
          <div className="find-actions">
            {success && <button className="find-again" type="button" onClick={() => setState('new')}>
              <RotateCcw size={16} />再找一次
            </button>}
            {success ? <button type="button" className="primary-action" onClick={() => panel.current?.close()}>
              继续阅读<ChevronRight size={18} />
            </button> : <button type="button" className="find-help" onClick={help} disabled={state === 'guide'}>
              {state === 'new' ? '给点提示' : state === 'hint' ? '指给我看' : '点点圈里吧'}
            </button>}
          </div>
        </div>
      </div>}
    </dialog>
  </>;
}
