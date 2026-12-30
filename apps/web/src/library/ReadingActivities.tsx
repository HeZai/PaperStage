import { picture } from '../data/resources.ts';
import { useEffect, useRef, useState } from 'react';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import { BookOpen, Check, LibraryBig, Lightbulb, Puzzle, RotateCcw, Sparkles, Volume2, X } from 'lucide-react';
import { evaluateInteractiveTaskInteraction } from '../engine/readingModes/index.ts';
import { soundscape } from './soundscape.ts';

type Speak = (page: number, trackId?: string) => void;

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
        aria-label={(open ? 'Close word card ' : 'Open word card ') + word.spokenWord}
        onClick={() => {
          setOpen(!open);
          if (!open && word.audioTrackId) speak(page, word.audioTrackId);
          else stop();
        }}>
        <span className="word-face">{word.audioTrackId && <Volume2 size={19} />}<strong lang="en">{word.spokenWord}</strong></span>
        <span className="word-inside">{open ? word.label : 'Meaning'}</span>
      </button>
      <button type="button" className="task-start" onClick={() => {
        stop();
        setGuesses([]);
        setFeedback('');
        modal.current?.showModal();
      }}><Puzzle size={18} />Word game</button>
      <dialog className="word-panel" ref={modal} aria-labelledby="task-question" onClose={stop}
        onClick={(event) => { if (event.target === modal.current) modal.current.close() }}>
        <div className="word-panel-inner">
          <button className="close-panel" type="button" aria-label="Close word game" onClick={() => modal.current?.close()}><X /></button>
          <div className="activity-tag"><Puzzle size={19} />Word game</div>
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
            {success ? <Sparkles size={19} /> : <Lightbulb size={18} />}{feedback || 'Choose the word that fits.'}
          </div>
          <button type="button" className={success ? 'primary-action' : 'listen-hint'}
            onClick={() => {
              if (success) modal.current?.close();
              else if (word.audioTrackId) speak(page, word.audioTrackId);
              else setFeedback('It starts with ' + word.spokenWord[0] + '.');
            }}>
            {success ? <>Keep reading</> : word.audioTrackId
              ? <><Volume2 size={18} />Hear the word</> : <><Lightbulb size={18} />Show a hint</>}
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
        <img className="jacket" src={picture(book.cover.coverArt!.src)} width="290" height="216" alt={book.title} />
        <div className="activity-tag"><Sparkles size={18} />The end</div>
      </div>
      <div className="quiz-content">
        <span className="quiz-kicker">One last question</span>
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
            choice !== undefined ? <><Lightbulb size={19} />Think back to the story and try again.</> : null}
        </div>
        <div className="quiz-actions">
          <button type="button" className="quiz-back" onClick={goBack}><BookOpen size={18} />Last page</button>
          <button type="button" className="quiz-restart" onClick={readAgain}><RotateCcw size={18} />Read again</button>
          <button type="button" className="primary-action" onClick={exit}><LibraryBig size={18} />Library</button>
        </div>
      </div>
    </article>
  );
}
