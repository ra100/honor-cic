import type { CatalogEntry } from '../registry';
import { clear, h } from './dom';
import { fmtPdDate } from './format';
import { battleHref, whatIfHref } from './router';

export const EMPTY_CATALOG_TEXT = 'No battles yet. Add a scenario pack under scenarios/, see README: Adding a scenario.';

export interface CatalogCard {
  id: string;
  title: string;
  dateText: string;
  place: string;
  summary: string;
  sides: Array<{ id: string; name: string; color: string }>;
  evidencePct: number;
  href: string;
  broken: boolean;
  errors: string[];
  stub: boolean;
  starter: boolean;
  whatIfs: Array<{ title: string; href: string }>;
  cover: string | null;
}

export function catalogCards(entries: CatalogEntry[]): CatalogCard[] {
  return entries.map((e) => ({
    id: e.id,
    title: e.title,
    dateText: e.date ? `${fmtPdDate(e.date)} [${e.dateEvidence}]` : e.year_pd !== null ? `${e.year_pd} PD` : 'date unknown',
    place: e.location,
    summary: e.summary,
    sides: e.sides,
    evidencePct: Math.round(e.evidence * 100),
    href: battleHref(e.id),
    broken: !e.ok,
    errors: e.errors.slice(0, 3),
    stub: e.stub,
    starter: e.starter,
    whatIfs: e.whatIfs.map((w) => ({ title: w.title, href: whatIfHref(e.id, w.id) })),
    cover: e.cover,
  }));
}

function cardEl(c: CatalogCard): HTMLElement {
  const side = c.broken
    ? h('div', { class: 'card-error', role: 'status' },
        h('p', { class: 'err-title' }, 'Pack failed validation'),
        h('ul', null, c.errors.map((e) => h('li', { class: 'mono' }, e))),
        h('p', null, 'Fix the pack files, then reload.'))
    : h('div', { class: 'card-side' },
        h('div', { class: 'meter', role: 'meter', 'aria-label': 'Evidence quality', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': c.evidencePct },
          h('span', { class: 'meter-bar', style: `width:${c.evidencePct}%` })),
        h('small', { class: 'meter-text' }, `${c.evidencePct}% from the novels or reference works`),
        h('a', { class: 'btn cta', href: c.href }, 'Open replay'));
  return h('li', { class: `panel card${c.broken ? ' broken' : ''}${c.cover ? ' pictured' : ''}`, 'data-pack': c.id },
    // The Open replay link below says the same thing, so the picture stays out of the tab order.
    c.cover && !c.broken ? h('a', { class: 'cover', href: c.href, tabindex: '-1', 'aria-hidden': 'true' }, h('img', { src: c.cover, alt: '', width: '800', height: '450' })) : null,
    h('div', { class: 'card-main' },
      c.starter ? h('p', { class: 'starter' }, 'Start here') : null,
      h('h2', null, c.title),
      h('p', { class: 'meta' }, h('span', { class: 'mono' }, c.dateText), h('span', null, c.place)),
      c.summary ? h('p', { class: 'summary' }, c.summary) : null,
      c.sides.length ? h('ul', { class: 'sides' }, c.sides.map((s) => h('li', { style: `--side:${s.color}` }, s.name))) : null,
      c.whatIfs.length && !c.broken ? h('p', { class: 'whatif-links' }, h('span', null, 'What if (not canon): '), c.whatIfs.map((w, i) => [i ? ' · ' : null, h('a', { href: w.href }, w.title)])) : null,
      c.stub ? h('p', { class: 'tag' }, 'Non-canon example') : null),
    side);
}

export function renderCatalog(root: HTMLElement, entries: CatalogEntry[]): void {
  clear(root);
  const cards = catalogCards(entries);
  document.title = 'honor-cic: Honorverse battle replays';
  root.append(
    h('main', { class: 'catalog' },
      h('header', { class: 'catalog-head' },
        h('p', { class: 'wordmark' }, 'honor-cic'),
        h('h1', null, 'Honorverse battle replays'),
        h('p', { class: 'lede' }, 'Canon fleet-action reconstructions and a non-canon Training example. Every number says where it comes from: [P] the novels or their author, [W] a reference work, [D] calculated from those, [S] an estimate for this replay.')),
      cards.length === 0
        ? h('section', { class: 'panel state' }, h('p', null, EMPTY_CATALOG_TEXT))
        : h('ol', { class: 'cards' }, cards.map(cardEl))),
  );
}
