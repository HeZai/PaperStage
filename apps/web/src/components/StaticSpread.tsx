import { useLayoutEffect } from 'react';
import { chapterKey } from '../data/chapter.ts';
import { pipsHoneyPicnicManifest } from '../data/pipsHoneyPicnic.ts';
import { resource } from '../data/stageResource.ts';
import { getBookStageModule } from '../engine/paper/bookRegistry.ts';
import { isTurning, useReaderStore } from '../store/useReaderStore.ts';

// 仅在无 WebGL 或上下文丢失时启用的静态兜底视图，共享朗读与互动任务状态机。
export function StaticSpread() {
  const book = useReaderStore((s) => s.manifest);
  const open = useReaderStore((s) => s.isBookOpen);
  const spread = useReaderStore((s) => s.manifest.spreads[s.currentSpreadIndex]!);
  const mode = useReaderStore((s) => s.readingMode);
  const task = spread.interactiveTask;
  const done = useReaderStore((s) => s.taskStateBySpread[spread.id]?.completed);
  const turning = useReaderStore(isTurning);
  useLayoutEffect(() => {
    const s = useReaderStore.getState();
    if (s.activeMechanismDragId) s.setActiveMechanismDrag(null);
    if (s.turnState.isDragging) s.endDragTurn(0, true);
    if (turning) useReaderStore.getState().stepTurnAnimation(2);
  }, [turning]);
  const chapter = chapterKey(spread);
  const pip =
    spread.characters.some((c) => c.id.startsWith('char-pip')) &&
    pipsHoneyPicnicManifest.spreads.some((s) => chapterKey(s) === chapter);
  const stageBook = !!getBookStageModule(book.id);
  const action =
    open && mode === 'interactive-task' && task && task.kind !== 'find-word' && !done ? task : undefined;
  const picture = !open ? 'cover' : chapter + (action ? '-start' : '');

  // 为 10 本注册 3D 机关书解析专属 /stills/<slug>/ 路径，严禁回退至含中文标题的旧 /books/<slug>/cover.webp
  const src = pip
    ? '/stills/' + picture + '.webp'
    : stageBook
      ? `/stills/${book.id}/${!open ? 'cover' : spread.id + (action ? '-start' : '')}.webp`
      : open
        ? spread.sceneLayers[0]?.asset?.src
        : book.cover.coverArt?.src;

  const fallbackChain = stageBook
    ? [
        ...(open && action ? [`/stills/${book.id}/${spread.id}.webp`] : []),
        ...(open ? [`/stills/${book.id}/cover.webp`] : []),
        '/stills/cover.webp',
      ]
    : ['/stills/cover.webp'];

  function tap() {
    const s = useReaderStore.getState();
    if (!open) {
      void s.openBook();
      return;
    }
    if (mode === 'auto-read') {
      s.replayCurrentSpread();
      return;
    }
    if (!action) {
      s.requestSentencePlayback();
      return;
    }
    const id = action.targetIds[0]!;
    const m = spread.mechanisms.find((part) => part.id === id);
    s.submitTaskInteraction(
      spread.index,
      m
        ? { kind: 'mechanism-progress', mechanismId: id, mechanismType: m.type, progress: 1 }
        : spread.characters.some((c) => c.id === id)
          ? { kind: 'tap-character', characterId: id }
          : { kind: 'tap-hotspot', hotspotId: id },
    );
  }
  return (
    <div
      className="stage still"
      data-testid="book-stage"
      data-renderer="static"
      data-scene={open ? spread.id : 'cover'}
      aria-busy="false"
    >
      <button
        type="button"
        aria-label={
          !open
            ? book.title
            : mode === 'auto-read'
              ? 'Replay this scene'
              : (action?.promptText ?? 'Read this spread')
        }
        onClick={tap}
      >
        <img
          src={resource(src || '/stills/cover.webp')}
          alt={open ? spread.title : book.title}
          key={src}
          onError={(ev) => {
            const img = ev.currentTarget;
            const step = Number(img.dataset.fallbackStep ?? '0');
            const nextPath = fallbackChain[step];
            if (!nextPath) return;
            const nextUrl = resource(nextPath);
            img.dataset.fallbackStep = String(step + 1);
            if (img.getAttribute('src') !== nextUrl) img.src = nextUrl;
          }}
        />
      </button>
    </div>
  );
}
