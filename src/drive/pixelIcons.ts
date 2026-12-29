/**
 * The pictures on the controls: 12x12 maps of things in this game, one letter to a colour (the colours are
 * `ICON_COLOURS` in `render/palette.ts`, handed in by `main.ts`), `.` for nothing. `addPixelIcons` puts
 * each on the page as a symbol `p-<name>`, one square-cornered rectangle for each run of equal pixels.
 */
export const PIXEL_ICONS = {
  person: '....kkkk....|...kddddk...|...kppppk...|...kppppk...|....kppk....|..kkrrrrkk..|.krrrrrrrrk.|.kprrrrrrpk.|.kpkbbbbkpk.|...kbbbbk...|...kbkkbk...|...kkk.kkk..',
  crate: 'kkkkkkkkkkkk|kooooooooook|kokkkkkkkkok|kokdookoodok|kokodokodook|kokoodkdooko|kokoodkdoook|kokodokodook|kokdookoodok|kokkkkkkkkok|kooooooooook|kkkkkkkkkkkk',
  hammer: '..kkkkkkk...|.kssssssskk.|.ksssssssssk|.kssssssskk.|..kkkkkkk...|....kok.....|....kok.....|....kok.....|....kok.....|....kok.....|....kok.....|....kkk.....',
  rails: '..k......k..|.ksk....ksk.|kkskkkkkkskk|koskoooookso|kkskkkkkkskk|.ksk....ksk.|kkskkkkkkskk|koskoooookso|kkskkkkkkskk|.ksk....ksk.|kkskkkkkkskk|..k......k..',
  bulb: '....kkkk....|..kkyyyykk..|.kyyyyyyyyk.|.kywyyyyyyk.|.kywyyyyyyk.|.kyyyyyyyyk.|..kyyyyyyk..|...kyyyyk...|...kkkkkk...|...kssssk...|...kkkkkk...|....kkkk....',
  star: '.....kk.....|....kyyk....|....kyyk....|kkkkkyykkkkk|kyyywyyyyyyk|.kyywyyyyyk.|..kyyyyyyk..|..kyyyyyyk..|.kyyyyyyyyk.|.kyyykkyyyk.|kyykk..kkyyk|kkk......kkk',
  nostar: '.....kk.....|....k..k....|....k..k....|kkkkk..kkkkk|k..........k|.k........k.|..k......k..|..k......k..|.k........k.|.k...kk...k.|k..kk..kk..k|kkk......kkk',
  engine: 'kkk.........|kyk...kkkkk.|kkk...krrrk.|.gk...krwrk.|.gkkkkkrwrk.|kgggggkrrrk.|kgggggkrrrk.|kgggggkrrrk.|kkkkkkkkkkkk|.kssk..kssk.|.kssk..kssk.|..kk....kk..',
  table: '............|.kkkkkkkkkk.|kllllllllllk|klkkkkkkkklk|klkllllllklk|klkkkkkkkklk|kllllllllllk|kkkkkkkkkkkk|kodk....kdok|kodk....kdok|kodk....kdok|kkk......kkk',
  moon: '...kkkkk....|..kyyykk....|.kyyyk......|kyyyk.......|kyyyk.......|kyyyk.......|kyyyk......k|kyyyyk....kk|.kyyyykkkkyk|.kyyyyyyyyk.|..kkyyyykk..|....kkkk....',
  sun: '.....kk.....|.k...kk...k.|..k.kkkk.k..|...kyyyyk...|..kyyyyyyk..|kkkyyyyyykkk|kkkyyyyyykkk|..kyyyyyyk..|...kyyyyk...|..k.kkkk.k..|.k...kk...k.|.....kk.....',
  sound: '.....kk.....|....kwk..k..|...kwwk...k.|kkkwwwk.k.k.|kwwwwwk..k.k|kwwwwwk..k.k|kwwwwwk..k.k|kwwwwwk..k.k|kkkwwwk.k.k.|...kwwk...k.|....kwk..k..|.....kk.....',
  muted: '.....kk.....|....kwk.....|...kwwk.....|kkkwwwk.....|kwwwwwkr...r|kwwwwwk.r.r.|kwwwwwk..r..|kwwwwwk.r.r.|kkkwwwkr...r|...kwwk.....|....kwk.....|.....kk.....',
  whistle: '.........b..|......b.b...|.......b..b.|kkkkkkkkkk..|kyyyykkyyyk.|kkkkkkkyyyyk|...kyyyyyyyk|...kyyyyyyyk|...kyyyyyyyk|....kyyyyyk.|.....kkkkk..|............',
  slower: '............|....kkkk....|....krrk....|....krrk....|....krrk....|.kkkkrrkkkk.|..krrrrrrk..|...krrrrk...|....krrk....|.....kk.....|kkkkkkkkkkkk|............',
  faster: '............|kkkkkkkkkkkk|.....kk.....|....kggk....|...kggggk...|..kggggggk..|.kkkkggkkkk.|....kggk....|....kggk....|....kggk....|....kkkk....|............',
  back: '....k.......|...kk.......|..kbkkkkkk..|.kbbbbbbbbk.|kbbbbbbbbbbk|.kbbbbbbbbbk|..kbkkkkkbbk|...kk...kbbk|....k...kbbk|.....kkkkbbk|.....kbbbbk.|.....kkkkk..',
  play: 'kk..........|kwkk........|kwwwkk......|kwwwwwkk....|kwwwwwwwkk..|kwwwwwwwwwkk|kwwwwwwwwwkk|kwwwwwwwkk..|kwwwwwkk....|kwwwkk......|kwkk........|kk..........',
  halt: '............|.kkkkkkkkkk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kkkkkkkkkk.|............',
  milk: '....kkkk....|....kssk....|....kkkk....|...kwwwwk...|..kwwwwwwk..|.kwwwwwwwwk.|.kkkkkkkkkk.|.kwwwwwwwwk.|.kwwwwwwwwk.|.kkkkkkkkkk.|.kwwwwwwwwk.|..kkkkkkkk..',
  timber: '............|..kkkkkkkk..|.kooooooook.|.kodooooodk.|..kkkkkkkk..|.kkkkkkkkkk.|kooooooooook|kodooooooodk|kooooooooook|.kkkkkkkkkk.|............|............',
  sacks: '....kk..kk..|...kaakkaak.|....kaaaak..|.....kkkk...|...kkaaaakk.|..kaaaaaaaak|.kaaaaaaaaak|.kaakkkkaaak|.kaaaaaaaaak|.kaaaaaaaaak|..kaaaaaaak.|...kkkkkkk..',
  station: '.kkkkkkkkkk.|kllllllllllk|kkkkkkkkkkkk|..k......k..|..k.kkkk.k..|..k.kwwk.k..|..k.kwwk.k..|..k.kkkk.k..|..k......k..|kkkkkkkkkkkk|ksssssssss.k|kkkkkkkkkkkk',
  tree: '.....kk.....|....kllk....|...kllllk...|..kllllllk..|...kllllk...|..kllllllk..|.kllllllllk.|kllllllllllk|.kkkkkkkkkk.|....kodk....|....kodk....|....kkkk....',
  house: '.....kk.....|....krrk....|...krrrrk...|..krrrrrrk..|.krrrrrrrrk.|kkkkkkkkkkkk|.kwwwwwwwwk.|.kwbbwwkkwk.|.kwbbwwkdwk.|.kwwwwwkdwk.|.kwwwwwkdwk.|.kkkkkkkkkk.',
  rub: '............|.......kkk..|......krrrk.|.....krrrrrk|....krrrrrk.|...kwrrrrk..|..kwwwrrk...|.kwwwwwk....|.kwwwwk.....|..kwwk......|...kk.kkkkkk|............',
  undo: '............|...k........|..kk........|.kbkkkkkk...|kbbbbbbbbk..|kbbbbbbbbbk.|.kbkkkkkbbk.|..kk....kbbk|...k....kbbk|.......kbbbk|.......kkkk.|............',
  redo: '............|........k...|........kk..|...kkkkkkbk.|..kbbbbbbbbk|.kbbbbbbbbbk|.kbbkkkkkbk.|kbbk....kk..|kbbk....k...|kbbbk.......|.kkkk.......|............',
  more: '............|............|............|............|kkk..kkk.kkk|kyk..kyk.kyk|kyk..kyk.kyk|kkk..kkk.kkk|............|............|............|............',
  road: '...kkkkkk...|...ksyysk...|..kssyyssk..|..kssssssk..|..kssyyssk..|.ksssyysssk.|.kssssssssk.|.ksssyysssk.|kssssyyssssk|kssssssssssk|kssssyyssssk|kkkkkkkkkkkk',
  slope: '............|.........kk.|........kggk|.......kgggk|......kggggk|.....kgggggk|....kggggggk|...kgggggggk|..kggggggggk|.kgggggggggk|kkkkkkkkkkkk|............',
  plus: '....kkkk....|....kggk....|....kggk....|....kggk....|kkkkkggkkkkk|kggggggggggk|kggggggggggk|kkkkkggkkkkk|....kggk....|....kggk....|....kggk....|....kkkk....',
  left: '............|.....kk.....|....kbk.....|...kbbk.....|..kbbbkkkkk.|.kbbbbbbbbk.|.kbbbbbbbbk.|..kbbbkkkkk.|...kbbk.....|....kbk.....|.....kk.....|............',
  right: '............|.....kk.....|.....kbk....|.....kbbk...|.kkkkkbbbk..|.kbbbbbbbbk.|.kbbbbbbbbk.|.kkkkkbbbk..|.....kbbk...|.....kbk....|.....kk.....|............',
} as const;

/** The letters a map may use: each has its colour in `ICON_COLOURS`. */
export const ICON_LETTERS = 'kwrgbyodsplna';

export type PixelIconName = keyof typeof PIXEL_ICONS;

export const PIXEL_SIZE = 12;
const SVG = 'http://www.w3.org/2000/svg';

export interface PixelRun {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly letter: string;
}

/** One run for each stretch of equal letters in a row; `.` draws nothing. */
export function pixelRuns(map: string): PixelRun[] {
  const runs: PixelRun[] = [];
  map.split('|').forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const letter = row[x] as string;
      let end = x + 1;
      while (end < row.length && row[end] === letter) end += 1;
      if (letter !== '.') runs.push({ x, y, width: end - x, letter });
      x = end;
    }
  });
  return runs;
}

const rgb = (colour: number): string => `rgb(${(colour >> 16) & 255} ${(colour >> 8) & 255} ${colour & 255})`;

export function addPixelIcons(doc: Document, colours: Readonly<Record<string, number>>): void {
  const sheet = doc.createElementNS(SVG, 'svg');
  sheet.setAttribute('hidden', '');
  sheet.setAttribute('aria-hidden', 'true');
  for (const [name, map] of Object.entries(PIXEL_ICONS)) {
    const symbol = doc.createElementNS(SVG, 'symbol');
    symbol.setAttribute('id', `p-${name}`);
    symbol.setAttribute('viewBox', `0 0 ${PIXEL_SIZE} ${PIXEL_SIZE}`);
    for (const run of pixelRuns(map)) {
      const rect = doc.createElementNS(SVG, 'rect');
      rect.setAttribute('x', String(run.x));
      rect.setAttribute('y', String(run.y));
      // A hair over, so no seam shows between neighbouring pixels.
      rect.setAttribute('width', String(run.width + 0.02));
      rect.setAttribute('height', '1.02');
      rect.setAttribute('fill', rgb(colours[run.letter] ?? 0));
      rect.setAttribute('shape-rendering', 'crispEdges');
      symbol.append(rect);
    }
    sheet.append(symbol);
  }
  doc.body.prepend(sheet);
}
