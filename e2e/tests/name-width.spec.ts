import { expect, test } from './fixtures.ts';
import type { Locator, Page } from '@playwright/test';
import { appendFileSync } from 'node:fs';

// `RAD_NAVI_WIDTH_LOG=<file>` appends every measurement to a file (for before/after tables)
const LOG = process.env['RAD_NAVI_WIDTH_LOG'];
const note = (line: string) => {
  if (LOG) appendFileSync(LOG, `${line}\n`);
};

// Audit wave 57: the width estimate (`src/logic/text.ts`) was too tight for whole classes of
// characters (capitals, digits, `%`, Cyrillic, Greek, Indic scripts ...): names ran 11 to 17 % over
// their piece. Measured in the browser the way `long-names.spec.ts` does: the start of the first and
// the end of the last glyph, moved onto the middle line of the piece, walked inwards until they lie in
// the piece's fill; the walk is the overshoot in px (0 = the glyph ends inside the piece).
//
// The result depends on the font the browser resolves `system-ui` to (Inter-like and bold on the
// machines the table was calibrated on). A much wider fallback font (DejaVu Sans Bold) lets German
// names run over: see "Known Limitations" in CLAUDE.md. Tamil, Devanagari, Khmer and Mongolian are
// drawn with whatever fallback font the machine has; when the machine has none (tofu boxes) the
// measurement is meaningless, and the test still holds because the estimate is the generous one.
const TOLERANCE = 2; // px per side

const GROUPS: ReadonlyArray<readonly string[]> = [
  [
    'DATENSCHUTZERKLÄRUNG',
    'ПОЛЬЗОВАТЕЛЬСКОЕ СОГЛАШЕНИЕ',
    'கணக்கு மற்றும் அமைப்புகள்',
    '100% 200% 300% 400% 500%',
  ],
  ['ΡΥΘΜΙΣΕΙΣ ΕΦΑΡΜΟΓΗΣ', 'QUOKKAQUOKKA', 'ÄÖÜÄÖÜÄÖÜ', 'सेटिंग्स और खाता प्रबंधन'],
  ['ЖЮШЖЮШЖЮШЖЮШ', '@@@@@@@@@@', '★☆★☆★☆★☆', 'ǱǱǱǱǱǱ'],
  ['Schreibtischlampe', 'MITTELSTÄNDISCH', '1111111111111111', 'Przegląd ustawień konta'],
  // longer runs, so that the font has to shrink at both sizes
  ['QUOKKAQUOKKAQUOKKA', 'ÄÖÜÄÖÜÄÖÜÄÖÜÄÖÜ', 'ЖЮШЖЮШЖЮШЖЮШЖЮШЖЮШ', '@@@@@@@@@@@@@@@@'],
  ['★☆★☆★☆★☆★☆★☆', 'ǱǱǱǱǱǱǱǱǱǱ', '4444 5555 6666 7777 8888', 'Ünïcödé Ñamé Ĉrazy Ćity'],
];

interface Over {
  readonly name: string;
  readonly size: number;
  readonly start: number;
  readonly end: number;
}

async function overshoots(wheel: Locator, names: readonly string[]): Promise<Over[]> {
  return wheel.evaluate((svg, wanted) => {
    return wanted.map((name) => {
      const text = [...svg.querySelectorAll('text')].find((t) => t.textContent === name);
      if (!text) return { name, size: -1, start: -1, end: -1 };
      const path = text.parentElement!.querySelector('path')!;
      const n = text.getNumberOfChars();
      const size = Number(text.getAttribute('font-size'));
      const matrix = DOMMatrix.fromMatrix(text.transform.baseVal.consolidate()!.matrix);
      const first = text.getStartPositionOfChar(0);
      const last = text.getEndPositionOfChar(n - 1);
      const inside = (x: number, y: number) =>
        path.isPointInFill(matrix.transformPoint(new DOMPoint(x, y - size * 0.35)));
      let start = 0;
      while (start < 80 && !inside(first.x + start, first.y)) start += 0.25;
      let end = 0;
      while (end < 80 && !inside(last.x - end, last.y)) end += 0.25;
      return { name, size, start, end };
    });
  }, names as string[]);
}

// The fonts the table is calibrated on, forced by the harness (`font=`) so that the result does not
// depend on what `system-ui` resolves to on the machine: Inter, and Liberation Sans (Arial metrics,
// what a CI runner with fonts-liberation resolves to). DejaVu Sans Bold is wider and not supported
// (Known Limitations in CLAUDE.md).
const FONTS = (process.env['RAD_NAVI_WIDTH_FONTS'] ?? 'inter,liberation').split(',');
const FAMILY: Record<string, string> = {
  inter: 'Inter',
  liberation: 'Liberation Sans',
  dejavu: 'DejaVu Sans',
};

/**
 * Whether the browser has this font: a probe text is as wide in `<family>, monospace` as in `monospace`
 * alone when the family is missing. A machine without the font cannot measure it (the CI runner has
 * Liberation Sans and DejaVu Sans, not Inter); the test then says so and stops, it does not pass.
 */
async function hasFont(page: Page, font: string): Promise<boolean> {
  return page.evaluate((family) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const width = (face: string) => {
      ctx.font = `bold 100px ${face}`;
      return ctx.measureText('Hamburgefonstivwm@%ЖЮШ').width;
    };
    return width(`"${family}", monospace`) !== width('monospace');
  }, FAMILY[font] ?? font);
}

for (const font of FONTS)
  for (const [width, height] of [
    [320, 568],
    [390, 700],
  ] as const) {
    GROUPS.forEach((group, index) => {
      test(`names stay inside their piece at ${width}x${height} in ${font} (group ${index + 1})`, async ({
        nav,
        page,
      }) => {
        test.skip(!(await hasFont(page, font)), `${font} is not installed on this machine`);
        await page.setViewportSize({ width, height });
        await nav.goto(`font=${font}&names=${encodeURIComponent(group.join('|'))}`);
        const rows = await overshoots(nav.wheel, group);
        for (const row of rows) {
          note(
            `OVERSHOOT ${font} ${width}x${height} ${row.name} size ${row.size.toFixed(2)} start ${row.start} end ${row.end}`,
          );
          expect.soft(row.size, `${row.name} is on the wheel`).toBeGreaterThan(0);
          expect
            .soft(row.start, `${row.name}: start past the piece`)
            .toBeLessThanOrEqual(TOLERANCE);
          expect.soft(row.end, `${row.name}: end past the piece`).toBeLessThanOrEqual(TOLERANCE);
        }
      });
    });
  }

// A hub shows the name of its shortcut, fitted to the gear's disc by `fitLabel`: the drawn text must
// not be wider than the disc.
const HUB_NAMES = [
  'ЖЮШЖЮШЖЮШ',
  '@@@@@@@@',
  '%%%%%%%%',
  '★☆★☆★☆★',
  'ǱǱǱǱǱ',
  'கணக்கு மற்றும் அமைப்புகள்',
  'DATENSCHUTZERKLÄRUNG',
  '100% 200% 300% 400% 500%',
];
for (const font of FONTS)
  for (let from = 0; from < HUB_NAMES.length; from += 4) {
    const group = HUB_NAMES.slice(from, from + 4);
    group.forEach((name, i) => {
      test(`the lower hub fits the shortcut name ${name} in ${font}`, async ({ nav, page }) => {
        await nav.goto(`font=${font}&names=${encodeURIComponent(group.join('|'))}`);
        const w = await nav.geometry();
        await page.mouse.move(w.midX - 100, w.contactY - 100);
        const steps = i - 2; // a1 sits two pages before the middle one, a4 one after
        for (let k = 0; k < Math.abs(steps); k += 1) {
          await page.mouse.wheel(0, Math.sign(steps) * 100);
          await nav.quiet(25);
        }
        await nav.settled();
        await nav.expectCurrent(name);
        const g = await nav.gearCentre('bottom');
        await page.mouse.click(g.x, g.y); // assigns the page at the contact to the hub
        const hub = nav.hub('bottom');
        await expect(hub).toContainText(name.slice(0, 1));
        const m = await hub.evaluate((el) => {
          const disc = [...el.querySelectorAll('circle')].find(
            (c) => !c.classList.contains('rn-focus'),
          )!;
          const text = el.querySelector('text')!;
          return {
            discWidth: 2 * Number(disc.getAttribute('r')),
            length: text.getComputedTextLength(),
            shown: text.textContent,
          };
        });
        note(`HUB ${font} ${name} text ${m.length.toFixed(1)} disc ${m.discWidth.toFixed(1)}`);
        expect(
          m.length,
          `${m.shown} is ${m.length} px in a disc of ${m.discWidth} px`,
        ).toBeLessThanOrEqual(m.discWidth);
      });
    });
  }
