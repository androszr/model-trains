import { initAnalytics, track } from './analytics';
import { startApp } from './app';
import {
  addRailway,
  bareRailway,
  CANNOT_OPEN_NOTE,
  findRailway,
  holdsId,
  keepDrawing,
  markRide,
  nextStationAfter,
  openRailway,
  type OpenedRailway,
  type Railway,
  replaceRailway,
  retiredStationIds,
  SAVE_FAILED_NOTE,
  saveDrawing,
  SAVING_OFF_NOTE,
  setOpen,
  SIX_RAILWAYS_NOTE,
  WOULD_NOT_START_NOTE,
} from './drive/railwayRecord';
import { LEAVE_QUESTION, newTile, type RailwayCard, railwayCards, type ScreenMode, YES_LEAVE } from './drive/railwayList';
import { attachRailwayScreen } from './drive/railwayScreen';
import { readRailways, type SaveOutcome, updateRailways } from './drive/railwayStore';
import { createCheerFollow } from './drive/cheerFollow';
import { attachDriveMore } from './drive/driveMore';
import { attachIdeaCard } from './drive/ideaCard';
import { earnedCount } from './drive/ideas';
import { addPixelIcons } from './drive/pixelIcons';
import { GATE_NOTE_SECONDS, screenGate } from './drive/screenGate';
import { createPrizeKeeper } from './drive/prizeKeeper';
import { attachPrizeScreen } from './drive/prizeScreen';
import type { Part, Prize } from './drive/prizes';
import { createBuilderKeeper } from './drive/builderKeeper';
import { createProgressKeeper, type Table } from './drive/progressKeeper';
import { browserStorage } from './drive/remembered';
import { currentVisitor, dayKey, stampDay, visitorDue } from './drive/visitor';
import { openReadyRequested, withOpenReady, withoutOpenReady } from './drive/startRecovery';
import { NO_MEMORY, type WishMemory } from './drive/wishPlan';
import { newRailwayLayout } from './edit/buildStation';
import type { EditHistory } from './edit/history';
import { emptyLayout } from './edit/empty';
import { grownLayout } from './edit/growTable';
import { goodsRun, sampleLayout } from './layouts/sample';
import { installReadout } from './play/readout';
import { ICON_COLOURS, PALETTE } from './render/palette';
import { ENGINE_COLOURS, WAGON_COLOURS } from './render/trainPaint';
import { screenForm } from './screenForm';
import { formatIssues } from './track/issues';
import { decodeSavedLayout } from './track/savedLayout';
import type { Layout } from './track/types';
import { validateLayout } from './track/validate';

const NO_3D = 'This browser cannot show the 3D map, because WebGL is turned off or not supported.';

function showMessage(element: HTMLElement | null, text: string): void {
  if (!element) return;
  element.textContent = text;
  element.hidden = false;
}

/** The form the stylesheet gives the screen now. */
const formNow = () => screenForm(getComputedStyle(document.documentElement).getPropertyValue('--form'));

function main(): void {
  initAnalytics();
  // The pictures on the controls, before anything paints one.
  addPixelIcons(document, ICON_COLOURS);
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const message = document.querySelector<HTMLElement>('#message');
  // The panel drives nothing without a running scene, so every failure path
  // removes it rather than leaving dead buttons on screen.
  const throttlePanel = document.querySelector<HTMLElement>('#throttle');
  const wishCard = document.querySelector<HTMLElement>('#wish-card');
  const editPanel = document.querySelector<HTMLElement>('#edit');
  const editToggle = document.querySelector<HTMLElement>('#edit-toggle');
  const saveNote = document.querySelector<HTMLElement>('#save-note');
  const prizeBar = document.querySelector<HTMLButtonElement>('#prize-bar');
  const ideasBox = document.querySelector<HTMLElement>('#ideas');
  if (!canvas) {
    editPanel?.remove();
    editToggle?.remove();
    throttlePanel?.remove();
    wishCard?.remove();
    prizeBar?.remove();
    ideasBox?.remove();
    showMessage(message, 'The page is missing its drawing area.');
    track('app_start_failed', { reason: 'no_canvas' });
    return;
  }

  // The one-time way back after a railway would not start: the mark is taken off the address before
  // anything runs, and this visit opens the ready-made railway without touching the saved ones.
  const fallback = openReadyRequested(window.location.search);
  if (fallback) window.history.replaceState(null, '', withoutOpenReady(window.location.href));

  // The player's railways. The earlier game's one save is copied in and left as it is.
  const storage = browserStorage();
  const kept = readRailways(storage);
  const { openId, lastOwnId: storedLastOwnId } = kept.record.player;
  const wanted = fallback || openId === null ? undefined : findRailway(kept.record, openId);
  const opened: OpenedRailway | null = wanted ? openRailway(wanted) : !fallback && openId !== null && holdsId(kept.record, openId) ? { kind: 'unreadable', reason: 'unreadable' } : null;
  const railway = opened && opened.kind !== 'unreadable' ? opened : null;
  const openDraft = railway?.kind === 'build' ? railway.layout : undefined;
  const firstLayout = openDraft ? emptyLayout(openDraft) : (railway?.layout ?? sampleLayout);

  // The open railway of the player's own, `null` on the ready-made one: an edit there starts a new one.
  let currentId: string | null = railway && wanted ? wanted.id : null;
  let lastOwnId = storedLastOwnId;
  let floor = nextStationAfter(openDraft ?? firstLayout, currentId !== null && wanted ? wanted.nextStation : 1);
  let ride: Layout | null = railway?.lastRide ?? null;
  // True while the table holds the player's own work that no write has kept: it is then never swapped for another.
  let unsaved = false;
  // The latest drawing no write has kept, `null` when the record holds what is on the table.
  let pending: Layout | null = null;

  // The day this page was opened on: a later one than any seen is welcomed, and has a visitor. Nothing
  // but the two days is written, and a failed write still says the welcome from what was read.
  const today = dayKey(new Date());
  let day = stampDay(kept.record.player, today);
  if (kept.state === 'record' || kept.state === 'copied') {
    let fresh: typeof day | undefined;
    const stamped = updateRailways(storage, (record) => {
      fresh = stampDay(record.player, today);
      return { ...record, player: fresh.player };
    });
    if (stamped === 'saved' && fresh) day = fresh;
  }

  const loadedKind = opened === null ? 'none' : opened.kind === 'unreadable' ? 'ignored' : 'saved';
  const loadedReason = opened?.kind === 'unreadable' ? opened.reason : opened?.kind === 'build' ? 'invalid' : null;
  track('layout_loaded', { kind: loadedKind, reason: loadedReason });

  const issues = validateLayout(firstLayout);
  if (issues.length > 0) {
    editPanel?.remove();
    editToggle?.remove();
    throttlePanel?.remove();
    wishCard?.remove();
    prizeBar?.remove();
    ideasBox?.remove();
    showMessage(message, formatIssues(issues));
    track('app_start_failed', { reason: 'invalid_layout', issue_codes: [...new Set(issues.map((issue) => issue.code))].slice(0, 20) });
    return;
  }

  const gauge = document.querySelector<HTMLElement>('#throttle-gauge');
  const wish = document.querySelector<HTMLElement>('#wish-line');

  const showNote = (text: string): void => showMessage(saveNote, text);
  const hideNote = (): void => {
    if (saveNote) saveNote.hidden = true;
  };
  // Says what went wrong with a write; `true` when it was saved.
  const settle = (outcome: SaveOutcome): boolean => {
    if (outcome === 'saved') {
      hideNote();
      return true;
    }
    showNote(outcome === 'full' ? SIX_RAILWAYS_NOTE : outcome === 'blocked' ? SAVING_OFF_NOTE : SAVE_FAILED_NOTE);
    const reason = outcome === 'failed' ? 'storage' : outcome;
    track('layout_save_failed', { reason }, { oncePerMs: 60_000, onceKey: reason });
    return false;
  };

  // The stars and towns. A write that fails stays with the keeper, tied to the table it was won on.
  const progress = createProgressKeeper(storage, (outcome) => {
    // A saved star must not take down the note about a drawing that is still unsaved.
    if (outcome !== 'saved' || pending === null) settle(outcome);
  });
  let table: Table = { id: currentId, ready: currentId === null };
  // What each railway has built, for the requests to build.
  const builders = createBuilderKeeper(storage, (outcome) => {
    if (outcome !== 'saved' || pending === null) settle(outcome);
  });
  // While the train moves no screen may cover the picture: the two buttons that open one look dim, and a
  // press says why in the ticket's place.
  let moving = false;
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  const gateNote = document.querySelector<HTMLElement>('#gate-note');
  const hideGateNote = (): void => {
    if (noteTimer !== undefined) clearTimeout(noteTimer);
    if (gateNote) gateNote.hidden = true;
  };
  const setMoving = (now: boolean): void => {
    moving = now;
    for (const element of [document.querySelector<HTMLElement>('#my-railways'), prizeBar]) if (element) element.dataset.dim = String(now);
    if (!now) hideGateNote();
  };
  const mayOpen = (which: 'railways' | 'prizes'): boolean => {
    const gate = screenGate(moving);
    if (gate.open) return true;
    if (gateNote) {
      hideGateNote();
      gateNote.textContent = gate.say;
      gateNote.hidden = false;
      noteTimer = setTimeout(hideGateNote, GATE_NOTE_SECONDS * 1000);
    }
    track('screen_refused', { screen: which }, { oncePerMs: 60_000, onceKey: which });
    return false;
  };

  // The star prizes: the bar, the one message and the shelf live for the page.
  const prizes = createPrizeKeeper(storage, () => progress.stars(), (outcome) => {
    if (outcome !== 'saved' || pending === null) settle(outcome);
  });
  const paintColour = (part: Part, prize: Prize | null): number | null => (prize?.colour ? ((part === 'engine' ? ENGINE_COLOURS : WAGON_COLOURS)[prize.colour] ?? null) : null);
  const prizeScreen = attachPrizeScreen(
    {
      bar: prizeBar,
      next: document.querySelector<HTMLElement>('#prize-next'),
      toGo: document.querySelector<HTMLElement>('#prize-togo'),
      fill: document.querySelector<HTMLElement>('#prize-fill'),
      screen: document.querySelector<HTMLElement>('#prize-screen'),
      message: document.querySelector<HTMLElement>('#prize-message'),
      title: document.querySelector<HTMLElement>('#prize-title'),
      line: document.querySelector<HTMLElement>('#prize-line'),
      sample: document.querySelector<HTMLElement>('#prize-sample'),
      hooray: document.querySelector<HTMLButtonElement>('#prize-hooray'),
      shelf: document.querySelector<HTMLElement>('#prize-shelf'),
      shelfTitle: document.querySelector<HTMLElement>('#prize-shelf-title'),
      engineRow: document.querySelector<HTMLElement>('#prize-engines'),
      wagonRow: document.querySelector<HTMLElement>('#prize-wagons'),
      close: document.querySelector<HTMLButtonElement>('#prize-close'),
      shelfNext: document.querySelector<HTMLElement>('#prize-shelf-next'),
    },
    prizes,
    {
      colour: (part, prize) => paintColour(part, prize) ?? (part === 'engine' ? PALETTE.locoBody : PALETTE.wagonBody),
      onOpened: (prize, stars) => track('prize_opened', { prize: prize.id, stars }),
      onClosed: (prize, how) => track('prize_closed', { prize: prize.id, how }),
      onShelf: (stars) => track('prize_shelf_opened', { stars }),
      mayOpen: () => mayOpen('prizes'),
      onChosen: (part, id) => track('colour_chosen', { part, prize: id }),
    },
  );
  // The Ideas book: its button, card and message live for the page.
  const prizeModal = document.querySelector<HTMLElement>('#prize-screen');
  const prizeBanner = document.querySelector<HTMLElement>('#prize-message');
  const ideaCard = attachIdeaCard(
    {
      toggle: document.querySelector<HTMLButtonElement>('#ideas-toggle'),
      label: document.querySelector<HTMLElement>('#ideas-toggle .label'),
      count: document.querySelector<HTMLElement>('#idea-count'),
      card: document.querySelector<HTMLElement>('#ideas-card'),
      text: document.querySelector<HTMLElement>('#idea-text'),
      hint: document.querySelector<HTMLElement>('#idea-hint'),
      slots: [...document.querySelectorAll<HTMLElement>('#idea-slots li')],
      another: document.querySelector<HTMLButtonElement>('#idea-another'),
      close: document.querySelector<HTMLButtonElement>('#idea-close'),
      note: document.querySelector<HTMLElement>('#idea-note'),
    },
    { stickers: () => progress.stickers(), own: () => !table.ready },
    {
      onOpened: (earned) => track('ideas_opened', { earned_count: earned }),
      onSkipped: (idea) => track('idea_skipped', { idea }),
    },
  );
  // The player's own tables are the size the said prizes have opened; one not yet said grows when it is.
  const toPrizeSize = (layout: Layout): Layout => grownLayout(layout, prizes.saidStep());
  // The first GO or Build after a cheer, on the same table.
  const cheerFollow = createCheerFollow(
    () => performance.now(),
    (next, seconds) => track('cheer_followed', { next, seconds_after: seconds }),
  );

  const keepChange = (changed: Layout): void => {
    floor = nextStationAfter(changed, floor);
    let id: string | null = null;
    const saved = settle(
      updateRailways(storage, (record) => {
        const next = keepDrawing(record, currentId, changed, floor);
        if (!next) return null;
        id = next.id;
        return next.record;
      }),
    );
    if (!saved || id === null) {
      pending = changed;
      if (currentId === null) unsaved = true;
      // A changed ready-made railway is the player's own from here, saved or not.
      if (table.ready) table = { id: null, ready: false };
      return;
    }
    if (table.ready) table = { id, ready: false };
    else table.id = id;
    unsaved = false;
    pending = null;
    currentId = id;
    lastOwnId = id;
    progress.flush();
    builders.flush(table);
    prizes.flush();
    track('layout_saved', { piece_count: changed.pieces.length, sound: validateLayout(changed).length === 0 }, { oncePerMs: 60_000, onceKey: 'saved' });
  };

  // Drive: the railway as it is now becomes the one "Go back to my last ride" brings back.
  const keepRide = (driven: Layout): void => {
    progress.flush();
    const id = currentId;
    if (id === null) return;
    let held = false;
    const saved = settle(
      updateRailways(storage, (record) => {
        held = findRailway(record, id) !== undefined;
        return held ? markRide(saveDrawing(record, id, driven, floor), id) : record;
      }),
    );
    if (!saved) return;
    ride = driven;
    // Another tab may have replaced this railway: then nothing holds the drawing, and it is still unsaved.
    if (held) pending = null;
    else if (pending) showNote(SAVE_FAILED_NOTE);
  };

  // Held by the page, not by the app: DRIVE starts a fresh app, which must neither welcome again nor
  // offer a visitor already brought, even when the write failed.
  let welcoming = day.welcome;
  let welcomeSent = false;
  let visitorBrought = false;
  let visitorShown = false;
  let starts = 0;
  const waitingVisitor = (): ReturnType<typeof currentVisitor> | null => (!visitorBrought && visitorDue(day.player, today) ? currentVisitor(day.player) : null);

  // The wish half done while the player is building: held in the page only, and only for this railway.
  let wishMemory: WishMemory = NO_MEMORY;
  let dispose: ((forGood?: boolean) => void) | undefined;
  // DRIVE hands back the edited layout, problems and all; the page starts a fresh app on it, so
  // everything derived from the track (route, platforms, crossings, people) is built again.
  // Every change is kept as it is made (`onDrawing`), so a reload comes back to it.
  const start = (layout: Layout, history?: EditHistory, draft?: Layout, building = false, restore = false, grownFrom?: Layout['board']): void => {
    // Any restart of the app means the welcome has been seen.
    if (starts++ > 0) welcoming = false;
    // Every start of the app is standing still.
    setMoving(false);
    try {
      const resetView = document.querySelector<HTMLElement>('#reset-view');
      const timeOfDay = document.querySelector<HTMLElement>('#time-of-day');
      const followTrain = document.querySelector<HTMLElement>('#follow-train');
      const mute = document.querySelector<HTMLElement>('#mute');
      const cheerBox = document.querySelector<HTMLElement>('#cheer');
      dispose = startApp(canvas, layout, { throttle: throttlePanel, gauge, wish, wishCard, goods: goodsRun, resetView, timeOfDay, followTrain, mute,
        wishStars: document.querySelector<HTMLElement>('#wish-stars'),
        cheerBox,
        visitor: {
          today,
          due: waitingVisitor,
          welcome: () => welcoming,
          seen: () => (welcoming = false),
          welcomed: (hasStation) => {
            if (welcomeSent) return;
            welcomeSent = true;
            track('welcome_back_shown', { days_away: day.daysAway, own: !table.ready, has_station: hasStation });
          },
          offered: (visitor) => {
            if (visitorShown) return;
            visitorShown = true;
            track('visitor_offered', { visitor });
          },
          delivered: (stationId, stars) => {
            const visitor = waitingVisitor();
            visitorBrought = true;
            const counted = progress.award(table, stationId, stars, today);
            prizeScreen.refresh();
            if (visitor && counted) track('visitor_delivered', { visitor, stars });
          },
        },
        progress: {
          stars: () => progress.stars(),
          towns: () => progress.towns(table),
          award: (stationId, stars) => {
            progress.award(table, stationId, stars);
            prizeScreen.refresh();
          },
          cheered: () => cheerFollow.cheered(),
          followed: (next) => cheerFollow.followed(next),
        },
        ideas: {
          own: () => !table.ready,
          earn: (idea) => {
            if (!progress.earn(idea)) return false;
            track('idea_earned', { idea, earned_count: earnedCount(progress.stickers()) });
            ideaCard.announce(idea);
            // The idea's stars count toward the prizes like a delivery's.
            prizeScreen.refresh();
            return true;
          },
          frame: (dt, { driving, train }) => ideaCard.frame(dt, { driving, train, blocked: screen.isOpen() || prizeModal?.hidden === false || prizeScreen.bannerUp() }),
          stickers: () => progress.stickers(),
        },
        ride: layout === sampleLayout && !draft ? 'first' : 'own',
        builder: { read: () => builders.read(table), write: (note) => builders.write(table, note) },
        buildMine: document.querySelector<HTMLElement>('#build-mine'),
        stopTag: document.querySelector<HTMLElement>('#stop-tag'),
        wishMemory: { read: () => wishMemory, write: (next) => (wishMemory = next) },
        covers: [wishCard, prizeBar],
        // Each piece, never a row: that is as wide as the window.
        panels: [wishCard, prizeBar, ...(throttlePanel?.querySelectorAll<HTMLElement>('button') ?? []), gauge, saveNote, prizeBanner, cheerBox].filter((el): el is HTMLElement => el !== null),
        moving: setMoving,
        prizes: {
          paint: () => {
            const { chosen } = prizes.view();
            return { engine: paintColour('engine', chosen.engine), wagons: paintColour('wagons', chosen.wagons) };
          },
          // Only a table of the player's own grows.
          tableStep: () => (table.ready ? 0 : prizes.saidStep()),
          frame: (standing, underWay, dt) => prizeScreen.frame(standing && !screen.isOpen(), underWay, dt),
          tableDue: () => prizeScreen.tableDue(),
          left: (how) => prizeScreen.left(how),
        },
        grownFrom,
        inspect: import.meta.env.MODE === 'play' ? installReadout : undefined,
        onDrawing: keepChange,
        onDrive: keepRide,
        edit: {
          panel: editPanel,
          toggle: editToggle,
          tools: document.querySelector<HTMLElement>('.edit-tools'),
          problems: document.querySelector<HTMLElement>('#edit-problems'),
          hill: document.querySelector<HTMLElement>('.edit-hill'),
          hillHeight: document.querySelector<HTMLInputElement>('#hill-height'),
          hillValue: document.querySelector<HTMLElement>('#hill-height-value'),
          clear: document.querySelector<HTMLElement>('#edit-clear'),
          confirm: document.querySelector<HTMLElement>('#edit-confirm'),
          sizeCols: document.querySelector<HTMLElement>('#edit-size-cols'),
          sizeRows: document.querySelector<HTMLElement>('#edit-size-rows'),
          resize: document.querySelector<HTMLElement>('#edit-resize'),
          resizeConfirm: document.querySelector<HTMLElement>('#edit-resize-confirm'),
          resizeSize: document.querySelector<HTMLElement>('#edit-resize-size'),
          resizeRemoval: document.querySelector<HTMLElement>('#edit-resize-removal'),
          slope: document.querySelector<HTMLElement>('.edit-slope'),
          slopeRaise: document.querySelector<HTMLButtonElement>('#edit-slope-raise'),
          slopeLower: document.querySelector<HTMLButtonElement>('#edit-slope-lower'),
          brush: document.querySelector<HTMLElement>('.edit-brush'),
          brushTree: document.querySelector<HTMLButtonElement>('#edit-brush-tree'),
          brushBuilding: document.querySelector<HTMLButtonElement>('#edit-brush-building'),
          brushErase: document.querySelector<HTMLButtonElement>('#edit-brush-erase'),
          brushSmall: document.querySelector<HTMLButtonElement>('#edit-brush-small'),
          brushMedium: document.querySelector<HTMLButtonElement>('#edit-brush-medium'),
          brushLarge: document.querySelector<HTMLButtonElement>('#edit-brush-large'),
          station: document.querySelector<HTMLElement>('.edit-station'),
          stationName: document.querySelector<HTMLElement>('#edit-station-name'),
          removeStation: document.querySelector<HTMLButtonElement>('#edit-remove-station'),
          moveStation: document.querySelector<HTMLButtonElement>('#edit-move-station'),
          flipStation: document.querySelector<HTMLButtonElement>('#edit-flip-station'),
          platformShorter: document.querySelector<HTMLButtonElement>('#edit-platform-shorter'),
          platformLonger: document.querySelector<HTMLButtonElement>('#edit-platform-longer'),
          platformLength: document.querySelector<HTMLElement>('#edit-platform-length'),
          renameForm: document.querySelector<HTMLFormElement>('#edit-rename'),
          renameField: document.querySelector<HTMLInputElement>('#edit-station-rename'),
          history,
          onGrown: (next, carried, from) => {
            dispose?.();
            start(next, carried, undefined, false, false, from);
            // The table has grown under a standing train: GO is the next thing.
            const goStop = document.querySelector<HTMLElement>('#go-stop');
            if (goStop) goStop.dataset.lit = 'true';
          },
          onLayout: (next, carried) => {
            dispose?.();
            // Reached only by DRIVE: the fresh app's train stands until GO.
            start(next, carried);
          },
          openDraft: draft,
          reservedIds: () => retiredStationIds(floor),
          lastRide: () => (ride && !table.ready ? toPrizeSize(ride) : ride),
          lastRideButton: document.querySelector<HTMLButtonElement>('#edit-last-ride'),
          openBuilding: building,
          restoreOnOpen: restore,
          build: {
            bar: document.querySelector<HTMLElement>('#build-bar'),
            message: document.querySelector<HTMLElement>('#build-message'),
            card: document.querySelector<HTMLElement>('#station-card'),
            cardName: document.querySelector<HTMLElement>('#station-card-name'),
            hint: document.querySelector<SVGElement>('#draw-hint'),
            saveNote,
          },
        },
      });
    } catch (error) {
      console.error(error);
      // A player's own railway that will not start: reload once onto the ready-made one, keeping the save.
      // This cannot loop: the reloaded page starts the ready-made layout, which never takes this branch.
      if (layout !== sampleLayout || draft) {
        window.location.replace(withOpenReady(window.location.href));
        return;
      }
      editPanel?.remove();
      editToggle?.remove();
      throttlePanel?.remove();
      wishCard?.remove();
      prizeBar?.remove();
      ideasBox?.remove();
      showMessage(message, NO_3D);
      track('app_start_failed', { reason: 'webgl_unavailable' });
      return;
    }
  };
  // The one way a railway gets onto the table, at start-up and from the screen. `null` is the ready-made one.
  const putOnTable = (entry: Railway | null, back: Extract<OpenedRailway, { layout: Layout }> | null, building = false, restore = false): void => {
    cheerFollow.forget();
    wishMemory = NO_MEMORY;
    currentId = entry?.id ?? null;
    table = { id: currentId, ready: entry === null };
    if (entry) lastOwnId = entry.id;
    unsaved = false;
    pending = null;
    prizes.flush();
    prizeScreen.refresh();
    // The ready-made railway never grows. A table opened to build grows at once; one opened to drive is grown
    // by the app once it stands, which shows the whole table, lights GO and keeps the drawing.
    const toBuild = building || restore || back?.kind === 'build';
    const grow = (layout: Layout): Layout => (entry && toBuild ? toPrizeSize(layout) : layout);
    const onTable = back ? grow(back.layout) : sampleLayout;
    const draft = back?.kind === 'build' ? onTable : undefined;
    ride = back?.lastRide ? grow(back.lastRide) : null;
    floor = nextStationAfter(onTable, entry?.nextStation ?? 1);
    dispose?.();
    start(draft ? emptyLayout(draft) : onTable, undefined, draft, building, restore);
  };
  putOnTable(railway && wanted ? wanted : null, railway);
  if (dispose) track('app_opened', { has_saved_layout: loadedKind === 'saved', layout_kind: loadedKind, screen_form: formNow(), touch: window.matchMedia('(pointer: coarse)').matches });
  if (fallback) {
    // Only when the ready-made railway did start: without WebGL nothing is wrong with the kept one.
    if (dispose) {
      showNote(WOULD_NOT_START_NOTE);
      track('saved_layout_start_failed');
    }
  } else if (kept.state === 'newer' || kept.state === 'setAside' || opened?.kind === 'unreadable') {
    showNote(CANNOT_OPEN_NOTE);
  } else if (kept.state === 'copied' && kept.record.railways.length > 0) {
    // The earlier game's save has just been copied in: write the record once.
    if (settle(updateRailways(storage, (record) => record))) track('old_save_copied', { sound: findRailway(kept.record, 'railway-1')?.sound === true });
  }

  // Puts `id` on the table and remembers it as the open one; a failed write still opens it.
  const openById = (id: string | null, { building = false, restore = false } = {}): boolean => {
    let entry: Railway | null = null;
    let back: Extract<OpenedRailway, { layout: Layout }> | null = null;
    if (id !== null) {
      const own = findRailway(readRailways(storage).record, id);
      const opened = own ? openRailway(own) : null;
      if (!own || !opened || opened.kind === 'unreadable') {
        showNote(CANNOT_OPEN_NOTE);
        return false;
      }
      entry = own;
      back = opened;
    }
    progress.flush();
    settle(updateRailways(storage, (record) => setOpen(record, id)));
    putOnTable(entry, back, building || restore, restore);
    return true;
  };

  // Before the table is given up: one more try at the write, then the person is asked.
  const leave = (go: (gaveUp: boolean) => void): void => {
    progress.flush();
    if (pending) keepChange(pending);
    if (!pending) go(false);
    else screen.ask(LEAVE_QUESTION, YES_LEAVE, () => go(true));
  };

  const slotCount = (): number => readRailways(storage).record.railways.length;

  const openScreen = (from: 'drive' | 'build' | 'new_full', mode: ScreenMode, opener: HTMLElement | null = null): void => {
    const now = readRailways(storage);
    // The mark follows the table, not the record; an unsaved table of the player's own marks no card.
    const openId = currentId === null && unsaved ? '' : currentId;
    const cards = railwayCards({ ...now.record, player: { ...now.record.player, openId } }, sampleLayout);
    const said = now.state === 'newer' || now.state === 'setAside' ? CANNOT_OPEN_NOTE : now.state === 'unavailable' ? SAVING_OFF_NOTE : null;
    screen.show(cards, mode, said, opener);
    track('layouts_list_opened', { slot_count: now.record.railways.length, from });
  };

  const pickCard = (card: RailwayCard, restore: boolean): void => {
    // The one already on the table: nothing restarts and the undo steps stay.
    if (!restore && card.id === currentId && !(currentId === null && (pending !== null || unsaved))) {
      screen.hide();
      return;
    }
    leave(() => {
      screen.hide();
      if (openById(card.id, { restore })) track('saved_layout_picked', { kind: card.id === null ? 'shipped' : 'saved', slot_count: slotCount(), restored: restore });
    });
  };

  // Only ever reached from the final Yes.
  const replace = ({ id, drawing }: RailwayCard): void => {
    if (id === null || drawing === null) return;
    const go = (): void => {
      screen.hide();
      let fresh: string | null = null;
      let pieces = 0;
      const outcome = updateRailways(storage, (record) => {
        const replaced = replaceRailway(record, id, newRailwayLayout(), drawing);
        if (!replaced) return null;
        const decoded = decodeSavedLayout(drawing);
        pieces = decoded.kind === 'layout' ? decoded.layout.pieces.length : 0;
        fresh = replaced.id;
        return replaced.record;
      });
      // `full` here only means the railway changed or went since the question was asked.
      if (!settle(outcome === 'full' ? 'failed' : outcome) || fresh === null) return;
      track('railway_replaced', { piece_count: pieces });
      openById(fresh, { building: true });
    };
    // Replacing the one on the table is what the person has just said Yes to.
    if (id === currentId) go();
    else leave(go);
  };

  // A new small table that is not in the record: the first change that can be saved puts it there.
  const openUnsaved = (): void => {
    prizeScreen.refresh();
    const bare = toPrizeSize(newRailwayLayout());
    cheerFollow.forget();
    wishMemory = NO_MEMORY;
    currentId = null;
    table = { id: null, ready: false };
    unsaved = true;
    pending = null;
    ride = null;
    floor = 1;
    dispose?.();
    start(emptyLayout(bare), undefined, bare);
  };

  const addNew = (from: 'entry' | 'more', gaveUp: boolean): void => {
    let id: string | null = null;
    let reused = false;
    let count = 0;
    const outcome = updateRailways(storage, (record) => {
      const bare = bareRailway(record);
      reused = bare !== undefined;
      const added = bare ? { record: saveDrawing(record, bare.id, newRailwayLayout()), id: bare.id } : addRailway(record, newRailwayLayout());
      if (!added) return null;
      id = added.id;
      count = added.record.railways.length;
      return setOpen(added.record, added.id);
    });
    if (outcome === 'full') {
      openScreen('new_full', 'replace');
      return;
    }
    if (!settle(outcome) || id === null) {
      // Nothing can be kept just now (the note says so), but building still works. Only when the person has
      // said to leave, or from the ready-made railway as it came: otherwise a table of their own stays.
      if (gaveUp || (from === 'entry' && currentId === null && !unsaved)) openUnsaved();
      return;
    }
    track('new_railway_started', { from, own_count: count, reused_bare: reused });
    openById(id, { building: true });
  };

  // A new small table: a bare railway is taken again, else one is added; with six the person chooses.
  const newRailway = (from: 'entry' | 'more'): void => {
    if (newTile(readRailways(storage).record) === 'choose') {
      openScreen('new_full', 'replace');
      return;
    }
    leave((gaveUp) => {
      screen.hide();
      addNew(from, gaveUp);
    });
  };

  // Which of the two New buttons the screen's tile stands for.
  let screenFrom: 'entry' | 'more' = 'entry';
  const screen = attachRailwayScreen(
    {
      screen: document.querySelector<HTMLElement>('#railways-screen'),
      title: document.querySelector<HTMLElement>('#railways-title'),
      note: document.querySelector<HTMLElement>('#railways-note'),
      list: document.querySelector<HTMLElement>('#railways-list'),
      ask: document.querySelector<HTMLElement>('#railways-ask'),
      question: document.querySelector<HTMLElement>('#railways-question'),
      yes: document.querySelector<HTMLButtonElement>('#railways-yes'),
      no: document.querySelector<HTMLButtonElement>('#railways-no'),
      back: document.querySelector<HTMLElement>('#railways-back'),
    },
    {
      onOpen: (card) => pickCard(card, false),
      onGoBack: (card) => pickCard(card, true),
      onNew: () => newRailway(screenFrom),
      onReplace: replace,
    },
  );

  // "Build my railway": the own railway on the table (saved or not), else the last own one, else a new table.
  const buildMine = (): void => {
    if (currentId !== null || unsaved) {
      editToggle?.click();
      return;
    }
    // From the ready-made railway this press opens another table: counted here, before the cheer is forgotten.
    cheerFollow.followed('build');
    const own = findRailway(readRailways(storage).record, lastOwnId);
    if (!own) {
      newRailway('entry');
      return;
    }
    openById(own.id, { building: true });
  };

  /** `opener` is the button when it was pressed with the keyboard, so the focus can go back to it. */
  const onPress = (selector: string, press: (opener: HTMLElement | null) => void): void => {
    document.querySelector<HTMLElement>(selector)?.addEventListener('click', (event) => {
      const button = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
      // A mouse click leaves the button focused, and a focused button swallows Space, the stop key.
      if (event.detail > 0) button?.blur();
      // The second click of a double-click was aimed at the piece that stood there before.
      if (event.detail > 1) return;
      if (dispose) press(event.detail > 0 ? null : button);
    });
  };
  const driveMore = attachDriveMore(throttlePanel, document.querySelector<HTMLButtonElement>('#drive-more'), () => track('drive_more_opened', { screen_form: formNow() }));
  onPress('#build-mine', buildMine);
  onPress('#build-more-new', () => newRailway('more'));
  onPress('#my-railways', (opener) => {
    if (!mayOpen('railways')) return;
    screenFrom = 'entry';
    openScreen('drive', 'browse', opener);
  });
  onPress('#build-railways', (opener) => {
    screenFrom = 'more';
    openScreen('build', 'browse', opener);
  });
  import.meta.hot?.dispose(() => {
    screen.dispose();
    prizeScreen.dispose();
    ideaCard.dispose();
    driveMore.dispose();
    dispose?.(true);
  });
}

main();
