import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { BookOpen, Image, Hand, Lightbulb, RotateCcw, Star, X, ZoomIn } from 'lucide-react';
import type { Discovery, SpreadSpec } from '@paperstage/schema';
import { getGraphics, type Graphics } from '../engine/graphics.ts';
import { picture } from '../data/resources.ts';
import { distanceToCut, grip } from './discovery.ts';
import { soundscape } from './soundscape.ts';
import type { Theatre } from './popup/theatre.ts';
import './picture-search.css';

interface PictureChallenge {
  clue: Discovery;
  found: boolean;
  count: number;
  total: number;
  onFound: () => void;
  onOpen: () => void;
}

interface Props {
  spread: SpreadSpec;
  cover: string;
  challenge: PictureChallenge;
  onGraphics: (mode: Graphics) => void;
}

type Part = 'main' | 'partner';

function anchor({ x, y }: { x: number; y: number }, part = 0) {
  return {
    left: 'clamp(22px, var(--x' + part + ', ' + x / 10 + '%), 100% - 22px)',
    top: 'clamp(22px, var(--y' + part + ', ' + y / 10 + '%), 100% - 22px)',
  };
}

export function PictureSearch({ spread, challenge, onGraphics, cover }: Props) {
  const { clue, found, count, total, onFound, onOpen } = challenge;
  const asset = spread.sceneLayers[0]!.asset!;
  const [state, setState] = useState<'new' | 'hint' | 'guide' | 'success'>(found ? 'success' : 'new');
  const [missing, setMissing] = useState(false);
  const [action, setAction] = useState<Part>();
  const success = state === 'success';
  const image = useRef<HTMLImageElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const zoom = useRef<HTMLDialogElement>(null);
  const tab = useRef<HTMLButtonElement>(null);
  const engine = useRef<Theatre | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [raised, setRaised] = useState(true);
  // A click can arrive long after a finger or the space bar went down.
  // Only the visible print that received the press may act on release.
  const press = useRef({ picture: false, space: false });
  const dragged = useRef(false);
  const drag = useRef<{ id: number; start: number; amount: number } | null>(null);
  const main = useMemo(() => grip(clue.cut), [clue]);
  const partner = useMemo(() => grip(clue.layer), [clue]);
  const src = picture(asset.src);

  // Keep one WebGL context throughout a book. The print is visible and
  // playable even while Three.js and the image are arriving independently.
  useEffect(() => {
    let stopped = false;
    let context: ReturnType<typeof getGraphics>;
    function fallback() {
      if (stopped) return;
      setReady(false);
      context?.canvas.removeEventListener('webglcontextlost', fallback);
      engine.current?.dispose();
      engine.current = undefined;
      if (context && !context.gl.isContextLost()) context.gl.getExtension('WEBGL_lose_context')?.loseContext();
      context = undefined;
      onGraphics('static');
    }
    async function start() {
      if (stopped || !host.current) return;
      context = getGraphics();
      if (!context) { fallback(); return }
      context.canvas.addEventListener('webglcontextlost', fallback);
      onGraphics(context.software ? 'software' : 'accelerated');
      const { Theatre } = await import('./popup/theatre.ts');
      if (stopped || !context || context.gl.isContextLost() || !host.current) return;
      engine.current = new Theatre(host.current, context, fallback);
      setReady(true);
    }
    queueMicrotask(() => void start().catch(fallback));
    return () => {
      stopped = true;
      context?.canvas.removeEventListener('webglcontextlost', fallback);
      engine.current?.dispose();
      if (context && !engine.current && !context.gl.isContextLost()) {
        context.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      engine.current = undefined;
    };
  }, [onGraphics]);

  useLayoutEffect(() => {
    setMissing(false);
    setState(found ? 'success' : 'new');
    setAction(undefined);
    press.current = { picture: false, space: false };
    // A turn can finish while the tab still owns the pointer. Ignore the
    // trailing click on the next print until a new pointer press begins.
    if (drag.current) dragged.current = true;
    drag.current = null;
    tab.current?.style.removeProperty('--pull');
    zoom.current?.close();
    engine.current?.clear(true);
    // The success flag can also change while playing the same scene.
  }, [spread]);

  useLayoutEffect(() => {
    const img = image.current;
    const stage = engine.current;
    if (!img || !stage || !ready || missing) return;
    const show = () => {
      if (img.naturalWidth && !missing) stage.show(spread.id, spread.index, img, clue, cover);
    };
    if (img.complete) show();
    else img.addEventListener('load', show, { once: true });
    return () => img.removeEventListener('load', show);
  }, [spread, ready, missing, clue, cover]);

  function play(part: Part) {
    if (engine.current?.turning) return;
    onOpen();
    setAction(part);
    engine.current?.play(part);
    if (part === 'main') {
      setState('success');
      if (!found) onFound();
      soundscape.play('success');
    } else soundscape.play('heart');
    // On a static page, leave a momentary tactile ring on the picture.
    if (!engine.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      field.current?.querySelector(part === 'main' ? '.find-target' : '.scene-partner')
        ?.animate([{ boxShadow: '0 0 0 1px #fff9ca', background: '#ffdf7670' },
          { boxShadow: '0 0 0 14px #fff9ca00', background: 'transparent' }], { duration: 650 });
    }
  }

  function help() {
    onOpen();
    setAction(undefined);
    if (!success) setState(state === 'new' ? 'hint' : 'guide');
  }

  function touch(e: MouseEvent<HTMLDivElement>) {
    if (engine.current?.turning || (e.detail && !press.current.picture)) return;
    const button = (e.target as Element).closest('button');
    if (e.detail === 0 && button) {
      play(button.classList.contains('find-target') ? 'main' : 'partner');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) * 1000 / rect.width;
    const y = (e.clientY - rect.top) * 1000 / rect.height;
    if (host.current?.dataset.view === 'pop-up') {
      const part = engine.current?.pick(x, y);
      if (part) play(part);
      else if (button) play(button.classList.contains('find-target') ? 'main' : 'partner');
      else if (success) play('main');
      else help();
      return;
    }
    const first = distanceToCut(clue.cut, x, y);
    const second = distanceToCut(clue.layer, x, y);
    // The exact silhouette wins even if two 44px finger targets overlap.
    if (Math.max(first, second) >= 0) play(first >= second ? 'main' : 'partner');
    else if (button) {
      const distance = (p: typeof main) => ((x - p.x) * rect.width) ** 2 + ((y - p.y) * rect.height) ** 2;
      play(distance(main) <= distance(partner) ? 'main' : 'partner');
    } else if (success) play('main');
    else help();
  }

  function release(cancel: boolean) {
    if (!drag.current) return;
    const { amount } = drag.current;
    drag.current = null;
    tab.current?.style.removeProperty('--pull');
    dragged.current = cancel || amount >= .1;
    if (cancel || !dragged.current) engine.current?.release();
    else play('main');
  }

  return <div className="picture-page" data-raised={raised && ready && !missing}>
    <div className="art-frame"
      onKeyDown={(e) => {
        if (e.key === ' ' && !e.repeat) press.current.space = !engine.current?.turning;
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' && !press.current.space &&
            (e.target as Element).matches('.find-target, .scene-partner, .pull-tab')) e.preventDefault();
      }}>
      <div ref={field} className="page-art find-field" data-state={state} data-action={action}
        hidden={missing} onClick={touch}
        onPointerDown={(e) => { if (e.isPrimary) press.current.picture = !engine.current?.turning }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return;
          const r = e.currentTarget.getBoundingClientRect();
          engine.current?.look((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5);
        }} onPointerLeave={() => engine.current?.look(0, 0)}>
        {!missing && <img key={spread.id} ref={image} src={src} alt={asset.alt} width="579" height="431"
          draggable={false} onError={() => setMissing(true)} fetchPriority="high" />}
        <div className="scene-host" ref={host} aria-hidden="true" />
        {asset.src.endsWith('indigo-garden/page-6.webp') && <span className="flower-sign" aria-hidden="true" />}
        <button type="button" style={anchor(partner, 1)} className="scene-partner"
          aria-label={clue.partnerLabel} title={clue.partnerLabel} />
        <button type="button" style={anchor(main)} className="find-target"
          aria-label={clue.question} aria-pressed={success} />
        {state === 'guide' && <span className="find-ring" style={anchor(main)} aria-hidden="true" />}
      </div>
      {missing ? <div className="picture-retry" role="alert">
        <img src={picture('/library/fox.webp')} alt="" width="64" height="64" />
        <p>The illustration could not load.</p>
        <button type="button" className="primary-action" onClick={() => setMissing(false)}>
          <RotateCcw size={18} />Reload picture
        </button>
      </div> : <>
        <div className="picture-tools">
          <span className="find-count" aria-label={count + ' of ' + total + ' stars'}>
            <Star size={17} fill="#ffce61" />{count} / {total}
          </span>
          <button type="button" className="pull-tab" ref={tab} aria-label="Pull to play"
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return;
              if (engine.current?.turning) {
                dragged.current = true;
                return;
              }
              onOpen();
              dragged.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, start: e.clientY, amount: 0 };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              d.amount = Math.max(0, Math.min(1, (e.clientY - d.start) / 56));
              e.currentTarget.style.setProperty('--pull', (d.amount * 19).toFixed(2) + 'px');
              engine.current?.pull(d.amount);
            }}
            onPointerUp={(e) => { if (e.pointerId === drag.current?.id) release(false) }}
            onPointerCancel={(e) => { if (e.pointerId === drag.current?.id) release(true) }}
            onLostPointerCapture={(e) => { if (e.pointerId === drag.current?.id) release(true) }}
            onClick={(e) => { if (!e.detail || !dragged.current) play('main') }}>
            <Hand size={17} />Pull
          </button>
          {ready && <button type="button" className="switch-view"
            title={raised ? 'Close-up view' : 'Pop-up view'} aria-label={raised ? 'Close-up view' : 'Pop-up view'}
            onClick={() => {
              engine.current?.setView(!raised);
              setRaised(!raised);
            }}>
            {raised ? <Image size={19} /> : <BookOpen size={19} />}
            <span>{raised ? 'Close-up' : 'Pop-up'}</span>
          </button>}
          <button type="button" className="zoom-trigger" aria-label="Enlarge picture"
            onClick={() => { onOpen(); zoom.current?.showModal() }}><ZoomIn size={21} /></button>
        </div>
        <div className="find-prompt" data-success={success}>
          <p className="find-message" role="status">
            {success ? clue.feedback : state === 'new' ? clue.question : clue.hint}
          </p>
          {success ? <button type="button" className="find-again" aria-label="Play again"
            onClick={() => { setState('new'); setAction(undefined) }}><RotateCcw size={18} />Again</button>
          : <button type="button" className="find-help" aria-label={state === 'new' ? 'Hint' : 'Show me'}
              onClick={help} disabled={state === 'guide'}>
            <Lightbulb size={19} />{state === 'new' ? 'Hint' : 'Show me'}
          </button>}
        </div>
      </>}
    </div>
    <dialog ref={zoom} className="zoom-panel" aria-label="Full illustration" onClick={() => zoom.current?.close()}>
      { !missing && <img src={src} alt={asset.alt} width="960" height="720" />}
      {asset.src.endsWith('indigo-garden/page-6.webp') && <span className="flower-sign" aria-hidden="true" />}
      <button type="button" className="close-panel" aria-label="Close illustration"><X /></button>
    </dialog>
  </div>;
}
