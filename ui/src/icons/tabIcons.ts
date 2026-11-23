// Copyright (c) 2026 Kubai087. Licensed under the Kubai Icons License; see LICENSE.

import type { TabId } from "../components/TabsShell.ts";
import {
  DEEP,
  DEEPS,
  KR,
  OL,
  R,
  at,
  backLayer,
  bump,
  circ,
  clamp01,
  defineIcon,
  f,
  frontLayer,
  gear,
  meet,
  rp,
  rr,
  sector,
  sparkle,
  type KubaiIconDef,
} from "./kubaiEngine.ts";

// 1. acoes -> sparkles
const SPARKLE_BIG = sparkle(9.4);
const SPARKLE_SMALL = sparkle(4.6);

const sparklesIcon = defineIcon({
  name: "sparkles",
  svg: (u) => `<g filter="${u.sh}"><g filter="${u.hi}"><g data-n="b"><path d="${SPARKLE_BIG}" fill="${u.loS}"/></g></g></g>
    <g data-n="bO"><path d="${SPARKLE_BIG}" ${OL}/></g>
    <g filter="${u.sh}"><g filter="${u.hi}"><g data-n="s"><path d="${SPARKLE_SMALL}" fill="${u.upS}"/></g></g></g>
    <g data-n="sO"><path d="${SPARKLE_SMALL}" ${OL}/></g>`,
  target: (h) => ({ o: h ? 1 : 0 }),
  draw(p, E) {
    const o = clamp01(p.o);
    const k = 1 - 0.35 * Math.sin(Math.PI * clamp01(o * 1.5 - 0.2));
    const b = `translate(13.2 14.4) rotate(${f(90 * o)})`;
    const s = `translate(22.6 5.6) scale(${f(k)})`;
    at(E.b, { transform: b });
    at(E.bO, { transform: b });
    at(E.s, { transform: s });
    at(E.sO, { transform: s });
  },
});

// 2. prompts -> message-square
function messageShapes(k: number) {
  const X = (x: number) => 8.6 + (x - 8.6) * k;
  const Y = (y: number) => 23.6 + (y - 23.6) * k;
  const P = (pts: Array<[number, number]>): Array<[number, number]> =>
    pts.map(([x, y]) => [X(x), Y(y)]);
  return {
    bubble: rp(
      P([
        [4, 2.4],
        [27, 2.4],
        [27, 19],
        [13.4, 19],
        [8.6, 23.6],
        [8.6, 19],
        [4, 19],
      ]),
      [KR, KR, KR, 0.5, 0.6, 0.5, KR].map((r) => r * k),
    ),
    strip: rp(
      P(R(4, 14.4, 23, 4.6)),
      [1.6, 1.6, KR, KR].map((r) => r * k),
    ),
    X,
    Y,
  };
}

const messageSquareIcon = defineIcon({
  name: "message-square",
  svg: (u) => {
    const { bubble, strip } = messageShapes(1);
    return `<g filter="${u.sh}"><g filter="${u.hi}"><path data-n="bf" d="${bubble}" fill="${u.loS}"/></g></g><path data-n="bo" d="${bubble}" ${OL}/>
      <g fill="none" class="ln" stroke="#fff" data-w="stroke"><path data-n="l1" d="M8.4 6.6H22.6"/><path data-n="l2"/></g>
      <g filter="${u.hi}"><path data-n="sf" d="${strip}" fill="${u.upS}"/></g><path data-n="so" d="${strip}" ${OL}/>`;
  },
  target: (h) => ({ w: h ? 14.2 : 7.4, o: h ? 1 : 0 }),
  draw(p, E) {
    const k = 1 + 0.04 * bump(p.o);
    const { bubble, strip, X, Y } = messageShapes(k);
    at(E.bf, { d: bubble });
    at(E.bo, { d: bubble });
    at(E.sf, { d: strip });
    at(E.so, { d: strip });
    at(E.l1, { d: `M${f(X(8.4))} ${f(Y(6.6))}H${f(X(22.6))}` });
    at(E.l2, { d: `M${f(X(8.4))} ${f(Y(9.8))}H${f(X(8.4 + p.w))}` });
  },
});

// 3. cola -> command
const commandGlyph = (cx: number, cy: number, h: number): string => {
  const a = (dx: number, dy: number) => `a${h} ${h} 0 1 0 ${f(dx)} ${f(dy)}`;
  return `M${f(cx + h)} ${f(cy - 2 * h)}v${f(4 * h)}${a(h, -h)}H${f(cx - 2 * h)}${a(h, h)}V${f(cy - 2 * h)}${a(-h, h)}h${f(4 * h)}${a(-h, -h)}`;
};

const commandIcon = defineIcon({
  name: "command",
  svg: (u) => `<path data-n="base" fill="${u.loS}" filter="${u.sh}"/><path data-n="baseO" ${OL}/>
    <g data-n="cap">${frontLayer(u, rr(5.2, 2.2, 20.6, 16.2, KR))}
      <path d="${commandGlyph(15.5, 10.3, 1.8)}" class="ln" ${DEEPS}/></g>`,
  target: (h) => ({ d: h ? 1.4 : 0 }),
  draw(p, E) {
    const base = rr(5.2, 2.2 + p.d, 20.6, 20.6 - p.d, KR);
    at(E.base, { d: base });
    at(E.baseO, { d: base });
    at(E.cap, { transform: `translate(0 ${f(p.d)})` });
  },
});

// 4. timer -> timer
const TIMER_CY = 13.6;
const TIMER_BTN = rr(12.6, 0.2, 5.8, 3.8, 1.4);

const timerIcon = defineIcon({
  name: "timer",
  svg: (u) => `
    <g filter="${u.sh}"><g filter="${u.hi}"><path d="${TIMER_BTN}" fill="${u.loS}"/></g></g><path d="${TIMER_BTN}" ${OL}/>
    <g filter="${u.sh}"><g filter="${u.hi}"><path d="${circ(15.5, TIMER_CY, 10)}" fill="${u.loS}"/></g></g>
    <path d="${circ(15.5, TIMER_CY, 10)}" ${OL}/>
    <path d="${circ(15.5, TIMER_CY, 7.4)}" fill="#fff"/>
    <g filter="${u.hi}"><path data-n="left" fill="${u.upS}"/></g>
    <path data-n="hand" d="M15.5 ${TIMER_CY}V${TIMER_CY - 6}" stroke-width="2" stroke-linecap="round" data-t="stroke:#2F6FE0"/>
    <circle cx="15.5" cy="${TIMER_CY}" r="1.7" ${DEEP}/>`,
  target: (h) => ({ sw: h ? 140 : 250 }),
  draw(p, E) {
    at(E.left, { d: sector(0, p.sw, 6.4, 15.5, TIMER_CY) });
    at(E.hand, { transform: `rotate(${f(p.sw)} 15.5 ${TIMER_CY})` });
  },
});

// 5. agenda -> calendar-days
const CAL_BODY = rr(5.2, 3.4, 20.6, 19.4, KR);
const CAL_HEAD = rp(R(5.2, 3.4, 20.6, 5), [KR, KR, 0, 0]);
const CAL_RING = rr(10.4, 1.6, 1.8, 3.8, 0.9) + rr(18.8, 1.6, 1.8, 3.8, 0.9);
const CAL_CX = [7.4, 11.8, 16.2, 20.6] as const;
const CAL_CY = [10.4, 14.33, 18.27] as const;
const CAL_W = 3;
const CAL_H = 2.53;
const CAL_CELLS = CAL_CY.map((y) => CAL_CX.map((x) => rr(x, y, CAL_W, CAL_H, 0.7)).join("")).join("");

const calendarDaysIcon = defineIcon({
  name: "calendar-days",
  svg: (u) => `
    <g filter="${u.sh}"><g filter="${u.hi}"><path d="${CAL_BODY}" fill="${u.loS}"/></g></g>
    <path d="${CAL_BODY}" ${OL}/>
    <path d="${CAL_CELLS}" fill="#fff"/>
    <path data-n="today" ${DEEP}/>
    <g filter="${u.hi}"><path d="${CAL_HEAD}" fill="${u.upS}"/></g>
    <path d="${CAL_HEAD}" ${OL}/>
    <g data-n="rings"><path d="${CAL_RING}" fill="#fff"/><path d="${CAL_RING}" ${OL}/></g>`,
  target: (h) => ({ x: h ? CAL_CX[2] : CAL_CX[1], rings: h ? -0.6 : 0 }),
  draw(p, E) {
    at(E.today, { d: rr(p.x, CAL_CY[0], CAL_W, CAL_H, 0.7) });
    at(E.rings, { transform: `translate(0 ${f(p.rings)})` });
  },
});

// 6. skins -> palette
const PAL_C: [number, number, number] = [15.5, 12.5, 11.4];
const PAL_N: [number, number, number] = [23.4, 20.2, 4.4];
const [PAL_P, PAL_Q] = meet(PAL_C, PAL_N);
const PAL_BOARD =
  `M${f(PAL_P[0])} ${f(PAL_P[1])}A${PAL_C[2]} ${PAL_C[2]} 0 1 0 ${f(PAL_Q[0])} ${f(PAL_Q[1])}A${PAL_N[2]} ${PAL_N[2]} 0 0 1 ${f(PAL_P[0])} ${f(PAL_P[1])}Z` +
  circ(12.4, 17.6, 2.3);
const PAL_DABS: Array<[number, number]> = [
  [9.6, 10.4],
  [13, 5.6],
  [18.8, 5.6],
  [22.2, 10.6],
];

const paletteIcon = defineIcon({
  name: "palette",
  svg: (u) => `<g filter="${u.sh}"><g filter="${u.hi}"><g data-n="b"><path d="${PAL_BOARD}" fill-rule="evenodd" fill="${u.loS}"/></g></g></g>
    <g data-n="bo"><path d="${PAL_BOARD}" fill-rule="evenodd" ${OL}/>
    ${PAL_DABS.map((d, i) => `<circle data-n="d${i}" cx="${d[0]}" cy="${d[1]}" ${i % 2 ? `fill="${u.pure("#2F6FE0")}"` : 'fill="#fff"'}/>`).join("")}</g>`,
  target: (h) => ({ a: h ? -10 : 0, o: h ? 1 : 0 }),
  draw(p, E) {
    const t = `rotate(${f(p.a)} 12.4 17.6)`;
    at(E.b, { transform: t });
    at(E.bo, { transform: t });
    for (let i = 0; i < 4; i++) {
      const k = clamp01(p.o * 1.6 - i * 0.2);
      at(E["d" + i], { r: f(2.4 + 0.5 * Math.sin(k * Math.PI)) });
    }
  },
});

// 7. memoria -> safe
const safeIcon = defineIcon({
  name: "safe",
  svg: (u) => {
    const door = rr(8.2, 5.2, 14.6, 12.6, 1.8);
    return `${backLayer(u, rr(7.6, 18, 3.4, 4.8, 1) + rr(20, 18, 3.4, 4.8, 1), u.loS)}
      ${backLayer(u, rr(5.2, 2.2, 20.6, 18.6, KR), u.loS)}
      <path d="${door}" fill="${u.pure("#2F6FE0")}"/>
      <g data-n="door"><g filter="${u.hi}"><path d="${door}" fill="${u.upS}"/></g><path d="${door}" ${OL}/>
        <g data-n="face"><path d="M19.6 9.4V13.6" class="ln" data-t="stroke:#2F6FE0" stroke-linecap="round"/>
        <clipPath id="${u.id("d")}"><path d="${circ(14.2, 11.5, 3.4)}"/></clipPath>
        <g data-n="dial"><path d="${circ(14.2, 11.5, 3.4)}" fill="#fff"/><path d="M14.2 11.5V7.4" clip-path="url(#${u.id("d")})" class="ln" data-t="stroke:#2F6FE0" stroke-linecap="round"/></g></g></g>`;
  },
  target: (h) => ({ o: h ? 1 : 0 }),
  draw(p, E) {
    const o = clamp01(p.o);
    const turn = clamp01(o / 0.55);
    const open = clamp01((o - 0.45) / 0.55);
    at(E.dial, { transform: `rotate(${f(180 * turn)} 14.2 11.5)` });
    at(E.face, { opacity: f(1 - clamp01((open - 0.25) / 0.45)) });
    at(E.door, {
      transform: `translate(8.2 0) scale(${f(Math.max(0.001, 1 - 0.62 * open))} 1) translate(-8.2 0)`,
    });
  },
});

// 8. ajustes -> settings
const SETTINGS_GEAR = gear(6, 11.4, 9);

const settingsIcon = defineIcon({
  name: "settings",
  svg: (u) => `
    <g filter="${u.sh}"><g filter="${u.hi}"><g data-n="gear"><path d="${SETTINGS_GEAR}" fill="${u.loS}"/></g></g></g><g data-n="gearO"><path d="${SETTINGS_GEAR}" ${OL}/></g>
    <path d="${circ(15.5, 12.5, 5.8)}" fill="#fff"/>
    <g filter="${u.hi}"><path data-n="hub" fill="${u.upS}"/></g>
    <path data-n="hubO" ${OL}/>`,
  target: (h) => ({ rot: h ? 60 : 0, hub: h ? 2.9 : 3.5 }),
  draw(p, E) {
    at(E.gear, { transform: `rotate(${f(p.rot)} 15.5 12.5)` });
    at(E.gearO, { transform: `rotate(${f(p.rot)} 15.5 12.5)` });
    const d = circ(15.5, 12.5, p.hub);
    at(E.hub, { d });
    at(E.hubO, { d });
  },
});

export const TAB_KUBAI_ICONS: Record<TabId, KubaiIconDef<Record<string, number>>> = {
  acoes: sparklesIcon as unknown as KubaiIconDef<Record<string, number>>,
  prompts: messageSquareIcon as unknown as KubaiIconDef<Record<string, number>>,
  cola: commandIcon as unknown as KubaiIconDef<Record<string, number>>,
  timer: timerIcon as unknown as KubaiIconDef<Record<string, number>>,
  agenda: calendarDaysIcon as unknown as KubaiIconDef<Record<string, number>>,
  skins: paletteIcon as unknown as KubaiIconDef<Record<string, number>>,
  memoria: safeIcon as unknown as KubaiIconDef<Record<string, number>>,
  ajustes: settingsIcon as unknown as KubaiIconDef<Record<string, number>>,
};
