import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const GAP = 14;
const EDGE = 8;

/** Shows the data-tip text of the element under the pointer or in focus. The same text is in each element's label. */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const textAt = (target: EventTarget | null) => target instanceof Element ? target.closest('[data-tip]') : null;
    const move = (e: PointerEvent) => {
      const text = textAt(e.target)?.getAttribute('data-tip');
      setTip(text ? { text, x: e.clientX, y: e.clientY } : null);
    };
    const focus = (e: FocusEvent) => {
      const element = textAt(e.target);
      if (!element?.matches(':focus-visible')) return setTip(null);
      const { left, width, top } = element.getBoundingClientRect();
      setTip({ text: element.getAttribute('data-tip')!, x: left + width / 2, y: top });
    };
    const hide = () => setTip(null);
    document.addEventListener('pointermove', move);
    document.addEventListener('focusin', focus);
    document.addEventListener('scroll', hide, { passive: true });
    document.documentElement.addEventListener('pointerleave', hide);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('scroll', hide);
      document.documentElement.removeEventListener('pointerleave', hide);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !box.current) return;
    const { offsetWidth: width, offsetHeight: height, style } = box.current;
    style.left = `${Math.max(EDGE, Math.min(innerWidth - width - EDGE, tip.x + GAP))}px`;
    style.top = `${tip.y - height - GAP < EDGE ? tip.y + GAP : tip.y - height - GAP}px`;
  }, [tip]);

  if (!tip) return null;
  const [value, ...lines] = tip.text.split('\n');
  return <div className="tooltip" ref={box} aria-hidden="true"><strong>{value}</strong>{lines.map(line => <span key={line}>{line}</span>)}</div>;
}
