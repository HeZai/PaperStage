import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BookManifest, SentenceSpec } from '@paperstage/schema';
import {
  ArrowLeft, BookCheck, ChevronDown, ChevronLeft, ChevronRight, Heart, Languages,
  LoaderCircle, Pause, Play, Volume2,
} from 'lucide-react';
import type { DisplayLanguage, Profile } from './library.ts';
import { BookQuiz, Illustration, WordCard } from './ReadingActivities.tsx';
import { useNarration } from './useNarration.ts';
import { usePaperTurn } from './usePaperTurn.ts';
import { SoundSettings } from './SoundSettings.tsx';
import { soundscape } from './soundscape.ts';
import './reader.css';

interface PictureReaderProps {
  book: BookManifest;
  profile: Profile;
  save: (changes: Partial<Profile>) => void;
  mark: (slug: string, page: number, finished: boolean) => void;
  onExit: () => void;
  onFavorite: () => void;
}

const languages = { both: '双语', zh: '中文', en: '英文' } as const;

function ChineseLine({ line, pinyin }: { line: SentenceSpec; pinyin: boolean }) {
  if (!pinyin) return line.translation;
  let i = 0;
  return Array.from(line.translation!, (char, key) => /\p{Script=Han}/u.test(char)
    ? <ruby key={key}>{char}<rt lang="zh-Latn">{line.pinyin![i++]}</rt></ruby> : char);
}

function StoryText({ line, page, player, profile }: {
  line: SentenceSpec; page: number; player: ReturnType<typeof useNarration>; profile: Profile;
}) {
  const { status, toggle } = player;
  const hasPinyin = profile.pinyin && profile.language !== 'en';
  const text = useRef<HTMLDivElement>(null);
  // A reader can scroll back to the illustration during narration. Only follow
  // while the page is where we left it. Resuming or turning a leaf starts fresh.
  const follow = useRef<number | 'manual' | null>(null);
  // Keep the read-along text above the controls on short screens. Move a whole
  // passage into view when it fits so following a sentence does not jump per word.
  useEffect(() => {
    const timed = status.timedStep !== undefined;
    if (status.state !== 'playing' || !text.current) {
      follow.current = status.state === 'loading' ? window.scrollY : null;
      return;
    }
    if (!timed && (!status.track || status.track !== line.audioTrackId)) return;
    const passage = timed ? text.current : text.current.querySelector('.english p');
    if (!passage || document.querySelector('dialog[open]')) return;
    if (follow.current === 'manual') return;
    if (follow.current !== null && Math.abs(follow.current - window.scrollY) > 2) {
      follow.current = 'manual';
      return;
    }
    const topBar = document.querySelector('.reader-header');
    const bottomBar = document.querySelector('.reading-footer');
    const top = 10 + (topBar && getComputedStyle(topBar).position === 'sticky'
      ? topBar.getBoundingClientRect().height : 0);
    const bottom = Math.min(innerHeight, bottomBar?.getBoundingClientRect().top ?? innerHeight) - 10;
    const box = passage.getBoundingClientRect();
    if (timed) {
      const first = text.current.parentElement?.querySelector('.reading-invite')?.getBoundingClientRect().top ?? box.top;
      const overflow = box.bottom - first - (bottom - top);
      if (overflow > 0) {
        const segments = Math.ceil(overflow / Math.max(44, .72 * (bottom - top)));
        const fraction = Math.min(1, Math.floor(status.timedStep! * (segments + 1) / 10) / segments);
        window.scrollBy(0, Math.round(first - top + overflow * fraction));
      } else if (box.bottom > bottom) window.scrollBy(0, Math.ceil(box.bottom - bottom));
      else if (first < top) window.scrollBy(0, Math.floor(first - top));
      follow.current = window.scrollY;
      return;
    }
    const word = passage.querySelector('.read-word[aria-pressed=true], .plain-word[data-active=true]');
    if (!word && box.height > bottom - top) {
      follow.current = window.scrollY;
      return;
    }
    const rect = box.height > bottom - top && word ? word.getBoundingClientRect() : box;
    if (rect.height > bottom - top) {
      if (rect.top < top || rect.top >= bottom) window.scrollBy(0, rect.top - top);
    } else if (rect.bottom > bottom) {
      window.scrollBy(0, Math.ceil(rect.bottom - bottom));
    } else if (rect.top < top) {
      window.scrollBy(0, Math.floor(rect.top - top));
    }
    follow.current = window.scrollY;
  }, [status.state, status.track, status.word, status.timedStep, line, hasPinyin]);
  function speaker(id: string, label: string) {
    const active = status.track === id && !status.auto;
    const playing = active && status.state === 'playing';
    const loading = active && status.state === 'loading';
    return (
      <button type="button" className="line-audio" aria-label={(playing ? '暂停' : active ? '继续' : '朗读') + label}
        aria-pressed={playing} onClick={() => toggle(page, id)}>
        {playing ? <Pause size={18} fill="currentColor" /> : loading ? <LoaderCircle className="loading-audio" /> : <Volume2 size={22} />}
      </button>
    );
  }
  return (
    <div ref={text} className={'story-text' + (hasPinyin ? ' with-pinyin' : '')}>
      {profile.language !== 'en' && <div className="passage chinese">
        <p>
          <ChineseLine line={line} pinyin={hasPinyin} />
        </p>
      </div>}
      {profile.language !== 'zh' && <div className="passage english">
        <p lang="en">
          {line.words.map((token, index) => {
            const active = status.word != null ? status.word === index : !!token.audioTrackId && status.track === token.audioTrackId;
            const classes = 'read-word' + (token.isTargetVocabulary ? ' keyword' : '');
            return (
              <Fragment key={index}>
                {index > 0 && ' '}
                {token.audioTrackId ? <button type="button" className={classes}
                  aria-pressed={active} onClick={() => toggle(page, token.audioTrackId, index)}>{token.word}</button>
                  : <span className={classes + ' plain-word'} title="仅文字" data-active={active}>{token.word}</span>}
              </Fragment>
            );
          })}
        </p>
        {line.audioTrackId && speaker(line.audioTrackId, '英文')}
      </div>}
    </div>
  );
}

export default function PictureReader({ book, profile, save, mark, onExit, onFavorite }: PictureReaderProps) {
  const total = book.spreads.length;
  const lastMark = profile.history[book.id];
  const [index, setIndex] = useState(() => lastMark && !lastMark.finished ? Math.min(lastMark.page, total - 1) : 0);
  const paper = usePaperTurn(index, total, setIndex);
  const { turn } = paper;
  // Keep the first highlighted word clear of the turning sheet during continuous playback.
  const player = useNarration(book, profile.language, setIndex);
  const { status, toggle, stop } = player;
  const swiping = useRef<{ x: number; y: number } | null>(null);
  const favorite = profile.favorites.includes(book.id);
  const complete = index === total;
  const last = index === total - 1;
  const spread = book.spreads[Math.min(index, total - 1)]!;
  const auto = status.auto && status.state !== 'paused';
  const pageIndicator = (spread.index + 1) + ' / ' + total;
  const sharedReading = !spread.sentences[0]!.audioTrackId;
  const found = (profile.discoveries[book.id] ?? []).filter((page) => page < total);
  const timed = sharedReading || profile.language === 'zh';
  const previous = useRef(index);
  useEffect(() => {
    if (previous.current === index) return;
    soundscape.play(complete ? 'finish' : index > previous.current ? 'page' : 'back');
    previous.current = index;
  }, [index, complete]);

  const move = useCallback((next: number) => {
    if (next < 0 || next > total || next === index) return;
    stop();
    turn(next);
  }, [index, total, stop, turn]);

  useLayoutEffect(() => { window.scrollTo(0, 0) }, [index]);
  useEffect(() => { mark(book.id, spread.index, complete) }, [book.id, spread.index, complete, mark]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey ||
        (e.target instanceof HTMLSelectElement) || document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowLeft') move(index - 1);
      else if (e.key === 'ArrowRight') move(index + 1);
      else if (e.key === 'Escape') onExit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [index, move, onExit]);

  return (
    <div className={'reader reader-level-' + book.guide!.level} data-book={book.id}>
      <header className="reader-header">
        <div className="reader-width reader-bar">
          <button type="button" onClick={onExit} aria-label="返回书架" className="reader-back">
            <ArrowLeft size={21} /><span>返回书架</span>
          </button>
          <h1>{book.title}</h1>
          <div className="reading-options">
            {!complete && <>
              <button type="button" className="pinyin-toggle" aria-pressed={profile.pinyin && profile.language !== 'en'}
                onClick={() => {
                  if (profile.language === 'en') {
                    stop();
                    save({ language: 'both', pinyin: true });
                  } else save({ pinyin: !profile.pinyin });
                }}>拼音</button>
              <label className="select-shell">
                <Languages size={18} />{languages[profile.language]}<ChevronDown size={15} />
                <select aria-label="阅读语言" value={profile.language} onChange={(e) => {
                  stop();
                  save({ language: e.target.value as DisplayLanguage });
                }}>
                  {Object.entries(languages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
            </>}
            <SoundSettings profile={profile} save={save} slug={book.id} />
            <button type="button" className="reader-favorite" aria-pressed={favorite} aria-label={favorite ? '取消收藏' : '收藏'}
              onClick={onFavorite}><Heart size={22} fill={favorite ? 'currentColor' : 'none'} /></button>
          </div>
        </div>
      </header>
      <main className="reader-width reading-desk">
        {complete ? <BookQuiz book={book} readAgain={() => move(0)} goBack={() => move(total - 1)} exit={onExit} /> : (
          <article key={spread.id} ref={paper.book} className="spread"
            data-page={index + 1} aria-label={'第 ' + (index + 1) + ' 页'}
            onTouchStart={(e) => {
              swiping.current = null;
              if (e.touches.length !== 1 || (e.target as Element).closest('dialog')) return;
              const touch = e.touches[0]!;
              swiping.current = { x: touch.clientX, y: touch.clientY };
            }}
            onTouchCancel={() => { swiping.current = null }}
            onTouchEnd={(e) => {
              if (!swiping.current || !e.changedTouches.length) return;
              const dx = e.changedTouches[0]!.clientX - swiping.current.x;
              const dy = e.changedTouches[0]!.clientY - swiping.current.y;
              if (Math.abs(dx) > Math.max(52, Math.abs(dy) * 1.6)) move(index + (dx < 0 ? 1 : -1));
              swiping.current = null;
            }}>
            <Illustration spread={spread} challenge={{
              clue: book.guide!.discoveries[index]!,
              found: found.includes(index), count: found.length, total, onOpen: stop,
              onFound: () => {
                if (found.includes(index)) return;
                save({ discoveries: { ...profile.discoveries, [book.id]: [...found, index] } });
              },
            }} />
            <div className="text-page">
              {sharedReading && <div className="reading-invite">
                <i aria-hidden="true" />
                {book.id === 'grumpy-little-train' ?
                  ['看看红灯，停一停', '轻轻握紧小拳头', '说说现在的心情', '跟着小火车吸气', '慢慢呼气', '数一数，等一等'][index]
                  : '亲子共读时间'}
              </div>}
              <StoryText line={spread.sentences[0]!} page={index} player={player} profile={profile} />
              <WordCard book={book} spread={spread} speak={toggle} stop={stop} />
            </div>
            <canvas hidden ref={paper.layer} className="turn-surface" width="0" height="0" aria-hidden="true" />
          </article>
        )}
      </main>
      {status.state === 'error' && <p className="audio-error" role="alert">声音暂时没有播放，请再点一次试试。</p>}
      {!complete && <footer className="reading-footer">
        <nav className="reader-width page-controls" aria-label="翻页">
          <button type="button" className="turn-page previous-page" aria-label="上一页" disabled={index === 0} onClick={() => move(index - 1)}>
            <ChevronLeft size={22} /><span>上一页</span>
          </button>
          <div className="reading-progress">
            <span className="page-indicator" aria-live="polite">{pageIndicator}</span>
            <div className="page-dots">
              {book.spreads.map((s, i) => (
                <button type="button" key={s.id} className={i < index ? 'page-past' : ''} aria-label={'第 ' + (i + 1) + ' 页'}
                  aria-current={i === index ? 'page' : undefined} onClick={() => move(i)}><span /></button>
              ))}
            </div>
          </div>
          <button type="button" className="play-book" aria-pressed={auto} onClick={() => toggle(index)}
            title={timed ? '按阅读时间自动翻页' : '连续播放英文朗读并翻页'}>
            {auto
              ? <>{status.state === 'loading' ? <LoaderCircle className="loading-audio" size={20} /> :
                <Pause size={17} fill="currentColor" />}{timed ? '暂停翻页' : '暂停朗读'}</> :
              <><Play size={17} fill="currentColor" />{status.auto ? '继续' : '自动'}{timed ? '翻页' : '朗读'}</>}
          </button>
          <button type="button" className="turn-page next-page" aria-label={last ? '读完了' : '下一页'}
            onClick={() => move(index + 1)}>
            <span>{last ? '读完了' : '下一页'}</span>
            {last ? <BookCheck size={21} /> : <ChevronRight size={22} />}
          </button>
        </nav>
      </footer>}
    </div>
  );
}
