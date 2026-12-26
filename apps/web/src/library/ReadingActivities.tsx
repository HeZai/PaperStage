import { picture } from '../data/resources.ts';
import { useEffect, useRef, useState } from 'react';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import { ArrowLeft, Check, ChevronRight, Lightbulb, Puzzle, RotateCcw, Sparkles, Volume2, X, ZoomIn } from 'lucide-react';
import { evaluateInteractiveTaskInteraction } from '../engine/readingModes/index.ts';
import { soundscape } from './soundscape.ts';
import { PictureSearch, type PictureChallenge } from './PictureSearch.tsx';

type Speak = (page: number, trackId?: string) => void;

export function Illustration({ spread, challenge }: { spread: SpreadSpec; challenge: PictureChallenge }) {
  const modal = useRef<HTMLDialogElement>(null);
  const asset = spread.sceneLayers[0]!.asset!;
  const [missing, setMissing] = useState(false);
  if (missing) return (
    <div className="picture-page">
      <div className="picture-retry" role="alert">
        <img src={picture('/library/fox.webp')} alt="" width="64" height="64" />
        <p>这页插图没有加载成功。</p>
        <button type="button" className="primary-action" onClick={() => setMissing(false)}>
          <RotateCcw size={18} />重新加载插图
        </button>
      </div>
    </div>
  );
  return (
    <div className="picture-page">
      <div className="art-frame">
        <button className="page-art" aria-label="放大插图" onClick={() => {
          challenge.onOpen();
          modal.current?.showModal();
        }}>
          <img src={picture(asset.src)} alt={asset.alt} lang="en" width="640" height="480" draggable={false}
            onError={() => setMissing(true)} fetchPriority="high" />
          <span><ZoomIn size={20} /></span>
        </button>
        <PictureSearch {...challenge} source={picture(asset.src)} alt={asset.alt ?? ''} />
      </div>
      <dialog ref={modal} className="zoom-panel" aria-label="查看插图" onClick={() => modal.current?.close()}>
        <img src={picture(asset.src)} alt={asset.alt} lang="en" width="960" height="720" />
        <button type="button" className="close-panel" aria-label="关闭插图"><X /></button>
      </dialog>
    </div>
  );
}

/** Two familiar distractors from this same story, with a different answer position on each page. */
export function wordChoices(book: BookManifest, page: number) {
  const total = book.spreads.length;
  const result = [(page + 1) % total, (page + total - 1) % total];
  const target = book.spreads[page]!.hotspots[0]!;
  if (!target.audioTrackId) {
    // Keep the first-letter hint unique while retaining familiar nearby words.
    const initial = target.spokenWord[0]!.toLowerCase();
    const matchesHint = (i: number) => book.spreads[i]!.hotspots[0]!.spokenWord[0]!.toLowerCase() === initial;
    const alternatives = book.spreads.map((_, i) => i).filter((i) => !result.includes(i) && !matchesHint(i));
    for (const [position, i] of result.entries()) {
      if (matchesHint(i)) result[position] = alternatives.shift() ?? i;
    }
  }
  result.splice((page + book.title.length) % 3, 0, page);
  return result.map((i) => ({ page: i, word: book.spreads[i]!.hotspots[0]! }));
}

export function WordCard({ book, spread, speak, stop }: {
  book: BookManifest; spread: SpreadSpec; speak: Speak; stop: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [guesses, setGuesses] = useState<number[]>([]);
  const [feedback, setFeedback] = useState('');
  const word = spread.hotspots[0]!;
  const task = spread.interactiveTask!;
  const page = spread.index;
  const success = guesses.includes(page);
  const choices = wordChoices(book, page);
  function guess({ word: choice, page: choicePage }: typeof choices[number]) {
    const result = evaluateInteractiveTaskInteraction(task, { kind: 'tap-hotspot', hotspotId: choice.id }, spread);
    setGuesses((prev) => [...prev, choicePage]);
    setFeedback(result.message);
    if (result.outcome === 'success') {
      setOpen(true);
      soundscape.play('success');
    }
    if (choice.audioTrackId) speak(choicePage, choice.audioTrackId);
    else stop();
  }
  return (
    <div className="word-study">
      <button className="word-card" aria-expanded={open} data-fold={spread.mechanisms[0]!.type}
        aria-label={(open ? '收起释义 ' : '翻开单词卡 ') + word.spokenWord}
        onClick={() => {
          setOpen(!open);
          if (!open && word.audioTrackId) speak(page, word.audioTrackId);
          else stop();
        }}>
        <span className="word-face">{word.audioTrackId && <Volume2 size={19} />}<strong lang="en">{word.spokenWord}</strong></span>
        <span className="word-inside">{open ? word.label : '翻一翻'}</span>
      </button>
      <button type="button" className="task-start" onClick={() => {
        stop();
        setGuesses([]);
        setFeedback('');
        modal.current?.showModal();
      }}><Puzzle size={18} />找单词</button>
      <dialog className="word-panel" ref={modal} aria-labelledby="task-question" onClose={stop}
        onClick={(event) => { if (event.target === modal.current) modal.current.close() }}>
        <div className="word-panel-inner">
          <button className="close-panel" type="button" aria-label="关闭找单词" onClick={() => modal.current?.close()}><X /></button>
          <div className="activity-tag"><Puzzle size={19} />找单词</div>
          <h2 id="task-question">{task.promptText}</h2>
          <div className="word-options">
            {choices.map((choice) => {
              const tried = guesses.includes(choice.page);
              const correct = choice.page === page;
              return <button key={choice.page} type="button" lang="en"
                disabled={(tried || success) && !correct}
                className={success && correct ? 'answer-right' : ''}
                onClick={() => guess(choice)}>
                {success && correct && <Check size={17} />}{choice.word.spokenWord}
              </button>;
            })}
          </div>
          <div className="task-feedback" role="status">
            {success ? <Sparkles size={19} /> : <Lightbulb size={18} />}{feedback || '选出意思对应的单词。'}
          </div>
          <button type="button" className={success ? 'primary-action' : 'listen-hint'}
            onClick={() => {
              if (success) modal.current?.close();
              else if (word.audioTrackId) speak(page, word.audioTrackId);
              else setFeedback('答案的第一个字母是 ' + word.spokenWord[0]);
            }}>
            {success ? <>继续阅读<ChevronRight size={18} /></> : word.audioTrackId
              ? <><Volume2 size={18} />听一听答案</> : <><Lightbulb size={18} />看一看提示</>}
          </button>
        </div>
      </dialog>
    </div>
  );
}

export function BookQuiz({ book, readAgain, goBack, exit }: {
  book: BookManifest; readAgain: () => void; goBack: () => void; exit: () => void;
}) {
  const quiz = book.guide!.quiz;
  const [choice, setChoice] = useState<number>();
  const success = choice === quiz.answer;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, []);
  return (
    <article className="book-quiz">
      <div className="quiz-cover">
        <img className="jacket" src={picture(book.cover.coverArt!.src)} width="240" height="300" alt={book.title} />
        <div className="activity-tag"><Sparkles size={18} />读完啦！</div>
      </div>
      <div className="quiz-content">
        <span className="quiz-kicker">读后想一想</span>
        <h2 tabIndex={-1} ref={heading}>{quiz.question}</h2>
        <div className="quiz-options">
          {quiz.choices.map((text, i) => (
            <button key={i} type="button" aria-pressed={choice === i} disabled={success}
              className={choice === i ? (success ? 'answer-right' : 'answer-retry') : ''}
              onClick={() => { setChoice(i); if (i === quiz.answer) soundscape.play('success') }}>
              <span>{success && choice === i ? <Check size={18} /> : 'ABC'[i]}</span>
              {text}
            </button>
          ))}
        </div>
        <div className="quiz-feedback" role="status">
          {success ? <><Sparkles size={19} />{quiz.explanation}</> :
            choice !== undefined ? <><Lightbulb size={19} />再想想故事里的细节，换个答案试试。</> : null}
        </div>
        <div className="quiz-actions">
          <button type="button" className="quiz-back" onClick={goBack}><ArrowLeft size={18} />回看末页</button>
          <button type="button" className="quiz-restart" onClick={readAgain}><RotateCcw size={18} />再读一遍</button>
          <button type="button" className="primary-action" onClick={exit}><ArrowLeft size={18} />回到书架</button>
        </div>
      </div>
    </article>
  );
}
