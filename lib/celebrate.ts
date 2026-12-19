// A short burst of confetti for finishing something (a practice session). It draws a few dozen small pieces from
// one spot and removes them when they land. Only on Appearance > Motion: Full; Calm and Off show nothing.
import { currentMotion } from "./appearance";

// accent first, so the burst follows the chosen accent; the rest are the status colours
const COLOURS = ["--c-indigo-400", "--c-violet-400", "--c-emerald-400", "--c-amber-400", "--c-sky-400", "--c-rose-400"];

/** `from`: the element the burst comes out of (the button that was pressed). Without one it rises from the upper middle. */
export function celebrate(from?: Element | null, pieces = 36): void {
  if (typeof document === "undefined" || currentMotion() !== "full") return;

  const box = from?.getBoundingClientRect();
  const x0 = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const y0 = box ? box.top + box.height / 2 : window.innerHeight * 0.35;

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden";
  document.body.appendChild(layer);

  let alive = pieces;
  for (let i = 0; i < pieces; i++) {
    const bit = document.createElement("span");
    const w = 5 + Math.random() * 5;
    const long = Math.random() < 0.5;
    bit.style.cssText = `position:absolute;left:${x0}px;top:${y0}px;width:${w}px;height:${long ? w * 2 : w}px;border-radius:${long ? "2px" : "50%"};background:rgb(var(${COLOURS[i % COLOURS.length]}))`;
    layer.appendChild(bit);

    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1; // mostly upward
    const speed = 140 + Math.random() * 260;
    const dx = Math.cos(angle) * speed;
    const peak = Math.sin(angle) * speed; // negative: up
    const fall = 260 + Math.random() * 180;
    const spin = (Math.random() - 0.5) * 900;
    const life = 900 + Math.random() * 500;

    const anim = bit.animate(
      [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx * 0.6}px,${peak * 0.7}px) rotate(${spin * 0.5}deg)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${dx}px,${peak * 0.7 + fall}px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: life, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)", fill: "forwards" }
    );
    anim.onfinish = () => {
      if (--alive === 0) layer.remove();
    };
  }
}
