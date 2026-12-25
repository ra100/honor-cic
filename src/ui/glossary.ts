import { h } from './dom';

/** Plain definitions of the terms the console uses; shown on hover, focus or tap, and listed in Key. */
export const GLOSSARY = {
  wall: ['Wall', 'Ships of the wall: superdreadnoughts and dreadnoughts, the heaviest warships, which fight side by side in a wall formation.'],
  screen: ['Screen', 'Lighter warships, such as battlecruisers, cruisers and destroyers, that guard the heavy ships.'],
  lac: ['LAC', 'Light attack craft: a small, fast warship with no hyperdrive of its own.'],
  clac: ['CLAC', 'LAC carrier: a large ship that brings LACs to the battle and launches them.'],
  sdp: ['SD(P)', 'Pod-laying superdreadnought: it rolls missile pods out of its stern, so it can fire far larger salvos than its own tubes allow. BC(P) is a battlecruiser built the same way.'],
  pod: ['Missile pod', 'A box of single-use launchers, towed or laid in space, that fires all its missiles at once.'],
  mines: ['Minefield', 'Bomb-pumped laser mines laid across an expected course. Each one fires once, at any enemy that comes close.'],
  laserhead: ['Laserhead', 'A missile warhead that explodes short of its target and turns the blast into X-ray laser beams.'],
  defenses: ['Defenses', 'Counter-missiles (CM) meet incoming missiles far out; point defense (PD) lasers shoot at those that get through.'],
  limit: ['Hyper limit', 'The distance from a star inside which no ship can enter or leave hyperspace. A fleet inside it cannot simply jump away.'],
  junction: ['Junction', 'A wormhole that links distant star systems. Fleets can arrive through it without crossing the space between.'],
  wedge: ['Impeller wedge', 'Two sloping bands of gravity above and below a ship. They drive it and stop almost any weapon, so attacks aim for the open sides, bow and stern.'],
  sidewall: ['Sidewall', 'A weaker gravity shield that closes the open sides of the wedge.'],
  keyhole: ['Keyhole', 'A platform a ship sends out beyond its wedge to control missiles and add to its defenses.'],
  apollo: ['Apollo', 'A Manticoran control missile that steers a group of others and talks to its ship faster than light.'],
  decoy: ['Decoys and jamming', "Electronic warfare (EW). Some missiles carry no warhead: Dragon's Teeth show up as whole swarms of false missiles, and Dazzlers blind the sensors that aim defensive fire. Ships also moor decoys off their flanks to draw missiles away."],
  crippled: ['Crippled', 'Still there, but too damaged to fight on. Bars show crippled ships in amber.'],
  lm: ['Light-minute (LM)', 'The distance light covers in a minute, about 18 million km.'],
  year: ['PD (in dates)', 'Post Diaspora: years counted from the first human colony ship.'],
} as const satisfies Record<string, readonly [string, string]>;
export type TermId = keyof typeof GLOSSARY;

/** A word with a definition behind it. */
export function term(id: TermId, text: string): HTMLElement {
  return h('button', { class: 'term', type: 'button', 'data-term': id }, text);
}

/** One definition bubble for every term under root, opened by hover, keyboard focus or tap. */
export function glossaryTips(root: HTMLElement): { el: HTMLElement; refresh(): void } {
  const el = h('div', { id: 'tip', role: 'tooltip', hidden: true });
  let anchor: HTMLElement | null = null;
  const close = () => {
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    el.hidden = true;
  };
  const open = (target: HTMLElement) => {
    if (anchor === target) return;
    close();
    anchor = target;
    const [name, text] = GLOSSARY[target.dataset.term as TermId];
    el.replaceChildren(h('b', null, name), h('span', null, text));
    el.hidden = false;
    target.setAttribute('aria-describedby', 'tip');
    const a = target.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    const below = a.bottom + 8 + el.offsetHeight <= r.bottom;
    el.style.top = `${(below ? a.bottom + 6 : a.top - 6 - el.offsetHeight) - r.top}px`;
    el.style.left = `${Math.max(8, Math.min(a.left - r.left, r.width - el.offsetWidth - 8))}px`;
  };
  const termOf = (e: Event) => (e.target as Element).closest<HTMLElement>('.term');
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = termOf(e);
    if (t) open(t);
    else close();
  });
  root.addEventListener('focusin', (e) => { const t = termOf(e); if (t?.matches(':focus-visible')) open(t); });
  root.addEventListener('focusout', close);
  root.addEventListener('scroll', close, true);
  root.addEventListener('click', (e) => { const t = termOf(e); if (t) open(t); else close(); });
  return { el, refresh: () => { if (anchor && !anchor.isConnected) close(); } };
}
