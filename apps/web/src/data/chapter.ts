import type { SpreadSpec } from '@paperstage/schema';

export function chapterKey(spread: SpreadSpec) {
  return spread.id.replace(/^spread-\d+-/, '');
}

/** Legacy offline editions had a single printed flower hinge and a horizontal climb action. */
export function repairEdition(s: SpreadSpec, chapter = chapterKey(s)): SpreadSpec {
  if (chapter === 'hide-and-seek') {
    const petals = s.mechanisms.filter((m) => m.type === 'flap');
    const pink = s.hotspots.find((h) => h.id.endsWith('-pink-flower'));
    if (petals.length === 1 && pink) {
      const extra = {
        ...petals[0]!,
        id: pink.id + '-flap',
        label: pink.label,
        hingeEdge: 'right' as const,
        side: 'left' as const,
      };
      return {
        ...s,
        mechanisms: [...s.mechanisms, extra],
        hotspots: s.hotspots.map((h) => (h === pink ? { ...h, linkedMechanismId: extra.id } : h)),
      };
    }
  }
  if (chapter === 'too-high' && s.mechanisms.some((m) => m.type === 'pull-tab' && m.direction !== 'up'))
    return {
      ...s,
      mechanisms: s.mechanisms.map((m) => (m.type === 'pull-tab' ? { ...m, direction: 'up' } : m)),
    };
  return s;
}
