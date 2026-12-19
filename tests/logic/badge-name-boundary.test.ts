// Wave 119 (finding of the wave 118 audit): `fitBadge` takes the pill away when it would push the
// name BELOW 9 px (`withPill < MIN_NAME_FONT`). A name that stands at exactly 9 px beside the pill
// must keep it; `withPill <= MIN_NAME_FONT` survived every test and the whole e2e suite.
//
// The test of wave 116 in `mutation-gaps.test.ts` ("a name the pill would push below 9 px ...") uses
// the outer radius 63.730000000000004, but there the font size is 9.000000000000002, not 9: no double
// near 63.73 gives exactly 9 (2 million doubles scanned on each side). A name of width 3.00 em makes
// the arithmetic exact: (39 - 12) / 3 is 9 in floating point, and 59.41 - 20.41 is 39 exactly too.
import { describe, expect, it } from 'vitest';
import { fitBadge, MIN_NAME_FONT } from '../../src/logic/badge.ts';
import { fontSizeForRay } from '../../src/logic/ring.ts';
import { textWidthEm } from '../../src/logic/text.ts';

const wedge = { middle: 0, width: 1 } as Parameters<typeof fitBadge>[1];

describe('badge.ts: the pill leaves the name exactly the minimum size', () => {
  it('the name takes exactly 9 px beside the pill: the pill stays', () => {
    const name = { text: 'WWM', base: 16 }; // 1.05 + 1.05 + 0.90 = 3.00 em
    expect(textWidthEm('WWM')).toBe(3);
    const reserve = fitBadge('1', wedge, 0, 100)!.reserve;
    for (const inner of [0, 10, 20]) {
      const outer = inner + 39 + reserve; // 59.41, 69.41, 79.41
      expect(outer - inner - reserve, `ray with the pill at inner ${inner}`).toBe(39);
      expect(fontSizeForRay(name.text, outer - inner - reserve, name.base)).toBe(MIN_NAME_FONT);
      expect(fitBadge('1', wedge, inner, outer, name), `inner ${inner}`).not.toBeUndefined();
    }
  });
});
