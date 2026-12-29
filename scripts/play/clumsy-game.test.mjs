import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clumsyActions, clumsyGame } from './clumsy-game.mjs';

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

/**
 * A stand-in for the game and its page: a list of pieces, a train that moves while waiting, a history
 * for Undo. `calls` is every call the script makes; `did` is what a player would say was done.
 * `fault` breaks one thing: `reload` or `drive` loses a piece there, `still` never moves the train.
 */
function standIn(fault) {
  const calls = [];
  const did = [];
  const history = [];
  let pieces = [];
  let stations = [];
  let editing = false;
  let tool = 'track';
  // The strip's set on show: `main`, or `trees` with only its own piece and the way back.
  let set = 'main';
  let speed = 0;
  let travelled = 0;
  let message = '';
  let ids = 0;
  const squares = Array.from({ length: 160 }, (_, i) => ({ col: i % 16, row: Math.floor(i / 16), x: (i % 16) * 10, y: Math.floor(i / 16) * 10 }));
  const change = (next) => {
    history.push(pieces);
    pieces = next;
  };
  const drive = (how) => {
    if (pieces.length === 0) {
      message = 'Lay some track first.';
      return;
    }
    did.push(how);
    if (fault === 'drive') pieces = pieces.slice(1);
    editing = false;
    speed = 0;
    travelled = 0;
  };
  const press = (selector) => {
    if (selector === '#build-mine') {
      editing = true;
      set = 'main';
    } else if (selector === '#go-stop') speed = 2;
    else {
      const name = /data-row="(\w+)"/.exec(selector)[1];
      if (name === 'drive') drive('drive-button');
      else if (name === 'undo') {
        did.push('undo');
        pieces = history.pop();
      } else if (name === 'tools') set = 'main';
      else if (name === 'decorate') set = 'trees';
      else tool = name;
    }
  };
  const onShow = (name) => ['undo', 'drive'].includes(name) || (['tools', 'trees'].includes(name) ? set === 'trees' : set === 'main');
  const acts = {
    button: press,
    key: (name) => {
      if (name !== 'b') return;
      if (editing) drive('drive-key');
      else {
        did.push('build-key');
        editing = true;
        set = 'main';
      }
    },
    drag: (points) => {
      if (tool === 'track') did.push('stroke');
      const laid = points
        .map(([x, y]) => ({ col: x / 10, row: y / 10 }))
        .filter(({ col, row }, i, all) => all.findIndex((other) => other.col === col && other.row === row) === i && !pieces.some((p) => p.col === col && p.row === row));
      change([...pieces, ...laid.map(({ col, row }) => ({ id: `s-${++ids}`, kind: 'straight', col, row }))]);
    },
    click: (x, y) => {
      did.push(`${tool}-click`);
      if (tool === 'station') stations = [...stations, { id: `station-${stations.length + 1}` }];
      else if (tool === 'rub') change(pieces.filter((p) => p.col !== x / 10 || p.row !== y / 10));
      else change(pieces);
    },
    wait: (seconds) => {
      if (speed > 0 && fault !== 'still') travelled += seconds * speed;
    },
    reopen: () => {
      did.push('reload');
      if (fault === 'reload') pieces = pieces.slice(1);
      editing = false;
    },
    evaluate: (expression) => {
      if (expression.includes('localStorage.removeItem')) {
        pieces = [];
        stations = [];
        history.length = 0;
        return 0;
      }
      if (expression.includes('querySelectorAll')) return onShow(/data-row="(\w+)"/.exec(expression)[1]);
      return expression.includes('#build-message') ? message : history.length > 0;
    },
    state: () => ({
      editing,
      squares,
      pieces,
      stations,
      bubbles: stations.slice(1).map((station) => station.id),
      train: { placed: true, speed, travelled, atEnd: false },
    }),
    shot: () => {},
  };
  const play = { size: { width: 1280, height: 720 } };
  for (const [name, act] of Object.entries(acts)) {
    play[name] = async (...args) => {
      calls.push(JSON.stringify([name, ...args]));
      return act(...args);
    };
  }
  return { play, calls, did };
}

describe('the clumsy game', () => {
  it('plays the short one as exactly the start of the long one', async () => {
    const short = standIn();
    const long = standIn();
    await clumsyActions(short.play, 60);
    await clumsyActions(long.play, 300);
    expect(long.calls.length).toBeGreaterThan(short.calls.length * 3);
    expect(long.calls.slice(0, short.calls.length)).toEqual(short.calls);
  });

  it('holds every kind of action within 60, and a DRIVE after a reload', async () => {
    const game = standIn();
    await clumsyActions(game.play, 60);
    for (const kind of ['stroke', 'station-click', 'trees-click', 'rub-click', 'undo', 'drive-button', 'drive-key', 'build-key', 'reload']) {
      expect(game.did, kind).toContain(kind);
    }
    expect(game.did.slice(game.did.indexOf('reload')).some((kind) => kind.startsWith('drive-'))).toBe(true);
  });

  it('passes on a game that keeps everything', async () => {
    const game = standIn();
    await clumsyGame(game.play, 60);
    expect(game.calls).toContain(JSON.stringify(['shot', 'after-60']));
    expect(game.calls).toContain(JSON.stringify(['shot', 'empty-table-drive']));
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/^1280x720: 60 actions, /));
  });

  it.each([
    ['reload', /lost over a reload/],
    ['drive', /DRIVE lost a piece/],
    ['still', /did not move/],
  ])('fails when the %s fault is in the game', async (fault, words) => {
    await expect(clumsyGame(standIn(fault).play, 60)).rejects.toThrow(words);
  });
});
