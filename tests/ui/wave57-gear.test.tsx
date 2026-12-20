// Gaps found by the wave-57 mutation sweep in the gear drawing: each test fails with the hand-applied
// mutant named in its comment and passes without it. Markup from renderToString, no DOM.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { gearTrain, rootRadius, tipRadius, turns } from '../../src/logic/gears.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { textWidthEm } from '../../src/logic/text.ts';
import { gearPath } from '../../src/logic/wheel.ts';
import { GearsBehind, HubCopy, HubGears } from '../../src/ui/GearTrain.tsx';
import { escapeRegExp } from '../escape-regexp.ts';

const colors = { light: '#111111', middle: '#222222', dark: '#333333', mist: '#444444' };
const train = gearTrain({ x: 200, y: 600 }, { x: 200, y: 200 });
const BOTTOM = 0.7;

const behind = (t = train) =>
  renderToString(createElement(GearsBehind, { train: t, bottom: BOTTOM, colors, opacity: 1 }));
const hubs = () =>
  renderToString(createElement(HubGears, { train, bottom: BOTTOM, colors, opacity: 1 }));
/** The markup of one gear (`<g data-gear="name" ...>` up to its closing tag). */
const gearMarkup = (html: string, name: string) =>
  html.split('<g ').find((part) => part.startsWith(`data-gear="${name}"`)) ?? '';

describe('wave 57: the gear train drawing', () => {
  // mutant (GearTrain.tsx:82): `gear.name === 'bottom' || gear.name === 'top'` -> `&&`: every gear is
  // drawn behind the wheels and none in front
  it('the gears behind are the big compound gear, the idler and the small one; the hubs are the two others', () => {
    const names = (html: string) => [...html.matchAll(/data-gear="(\w+)"/g)].map((m) => m[1]);
    expect(names(behind())).toEqual(['compoundLarge', 'idler', 'compoundSmall']);
    expect(names(hubs())).toEqual(['bottom', 'top']);
    expect([...behind().matchAll(/<path /g)]).toHaveLength(3);
    expect([...hubs().matchAll(/<path /g)]).toHaveLength(2);
  });

  // mutant (GearTrain.tsx:40): `(turn * 180) / Math.PI` -> `/ 180`: the gears stand still, turned by
  // a few thousandths of a degree
  it('a gear is turned by its angle in degrees', () => {
    const angles = turns(train, BOTTOM);
    const html = hubs();
    train.gears.forEach((gear, i) => {
      if (gear.name !== 'bottom' && gear.name !== 'top') return;
      const degrees = ((angles[i] ?? 0) * 180) / Math.PI;
      const m = new RegExp(
        `data-gear="${escapeRegExp(gear.name)}"[^]*?rotate\\(([-\\d.e]+)\\)`,
      ).exec(html);
      expect(Number(m?.[1]), gear.name).toBeCloseTo(degrees, 6);
    });
    // the lower hub gear turns with the wheel: 0.7 rad
    expect(html).toContain(`rotate(${(BOTTOM * 180) / Math.PI})`);
    expect(html).toContain(`translate(${train.gears[3]?.x} ${train.gears[3]?.y}) rotate(`);
  });

  // mutant (GearTrain.tsx:87/88, `color` and `edge`): the two colour pairs of the big compound gear and of the others swapped
  it('the big compound gear is dark with a middle edge, the idler and the small gear the other way round', () => {
    const html = behind();
    const big = gearMarkup(html, 'compoundLarge');
    expect(big).toContain(`fill="${colors.dark}"`);
    expect(big).toContain(`stroke="${colors.middle}"`);
    for (const name of ['idler', 'compoundSmall']) {
      const g = gearMarkup(html, name);
      expect(g, name).toContain(`fill="${colors.middle}"`);
      expect(g, name).toContain(`stroke="${colors.dark}"`);
    }
    // the axle in the light colour (checked on the big compound gear only); the hubs: middle with a dark edge and a dark axle
    expect(big).toContain(`fill="${colors.light}"`);
    const hub = gearMarkup(hubs(), 'bottom');
    expect(hub).toContain(`fill="${colors.middle}"`);
    expect(hub).toContain(`stroke="${colors.dark}"`);
    expect(hub).toContain(`<circle cx="${train.gears[3]?.x}" cy="${train.gears[3]?.y}" r=`);
    expect(/<circle[^>]*fill="#333333"/.test(hub)).toBe(true);
  });

  it('the gear path is the one of its tooth count between root and tip', () => {
    const gear = train.gears[3]!;
    expect(hubs()).toContain(
      `d="${gearPath(gear.teeth, rootRadius(gear, train.module), tipRadius(gear, train.module))}"`,
    );
  });

  // mutant (GearTrain.tsx:57): the radius of the axle disc `Math.max(5, module * 0.9)` -> `module * 0.9`
  // or another factor
  it('the axle disc is 5 px, or 0.9 module when that is more', () => {
    const axleRadius = (html: string) =>
      Number(/<circle[^>]*r="([\d.]+)"[^>]*fill="#111111"/.exec(html)?.[1]);
    const small = gearTrain({ x: 200, y: 600 }, { x: 200, y: 560 }); // a tiny module
    expect(small.module * 0.9).toBeLessThan(5);
    expect(axleRadius(behind(small))).toBe(5);
    const big = gearTrain({ x: 200, y: 4000 }, { x: 200, y: 0 }); // a big module
    expect(big.module * 0.9).toBeGreaterThan(5);
    expect(axleRadius(behind(big))).toBeCloseTo(big.module * 0.9, 6);
  });
});

describe('wave 57: the name on the carried hub copy', () => {
  const copy = (name: string, hubRadius: number) =>
    renderToString(
      createElement('svg', null, [
        createElement(HubCopy, {
          key: 'c',
          gear: train.gears[3]!,
          module: train.module,
          x: 50,
          y: 60,
          colors,
          name,
          ground: '#ffffff',
          text: '#000000',
          hubRadius,
        }),
      ]),
    );

  // mutant (GearTrain.tsx:161): the width given to the name `hubRadius * 1.7` -> another factor
  it('a name that has to shrink is as wide as 1.7 hub radii: inside the disc, filling most of it', () => {
    const radius = 20;
    const html = copy('QQQQ', radius);
    const size = Number(/font-size="([\d.]+)"/.exec(html)?.[1]);
    expect(size).toBeGreaterThanOrEqual(8);
    expect(size).toBeLessThan(12);
    expect(size * textWidthEm('QQQQ')).toBeCloseTo(1.7 * radius, 6);
    expect(size * textWidthEm('QQQQ')).toBeLessThanOrEqual(2 * radius);
  });

  it('the size is at most max(12, 0.6 radius); a long name is cut at the smallest size', () => {
    expect(fitLabel('ab', 34, 12).size).toBe(12);
    expect(Number(/font-size="([\d.]+)"/.exec(copy('ab', 20))?.[1])).toBe(12);
    expect(Number(/font-size="([\d.]+)"/.exec(copy('ab', 40))?.[1])).toBe(24);
    const long = copy('ЖЮШЖЮШЖЮШЖЮШ', 20);
    expect(long).toContain('…');
    expect(Number(/font-size="([\d.]+)"/.exec(long)?.[1])).toBe(8);
  });
});
