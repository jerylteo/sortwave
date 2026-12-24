import { useEffect, useRef } from 'react';
import { Scene } from './scene.ts';

/** Draws the scene behind the page. The horizon sits on the element with the id "horizon". */
export function Backdrop({ tint, moving, tall }: { tint: string | null; moving: boolean; tall: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene>(null);

  useEffect(() => {
    const current = scene.current = new Scene(canvas.current!);
    const resize = () => current.resize();
    const scroll = () => current.drawIfStill();
    const move = (e: PointerEvent) => current.setPointer({ x: e.clientX, y: e.clientY });
    const leave = () => current.setPointer(null);
    const click = (e: MouseEvent) => {
      if (e.target instanceof Element && !e.target.closest('button, a, input, select, dialog, .panel, .top, .filter-bar')) current.ripple(e.clientX, e.clientY);
    };
    resize();
    addEventListener('resize', resize);
    addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointermove', move);
    document.addEventListener('click', click);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      current.setMoving(false);
      removeEventListener('resize', resize);
      removeEventListener('scroll', scroll);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('click', click);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, []);

  // The text above the horizon can change height, so follow the page's size.
  useEffect(() => {
    const place = () => {
      const horizon = document.getElementById('horizon');
      if (horizon) scene.current?.setHorizon(horizon.getBoundingClientRect().top + scrollY, tall);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [tall]);

  useEffect(() => scene.current?.setMoving(moving), [moving]);
  useEffect(() => {
    scene.current?.setTint(tint);
    if (tint) scene.current?.ripple();
  }, [tint]);

  return <canvas ref={canvas} className="backdrop" aria-hidden="true" />;
}
