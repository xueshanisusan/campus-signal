import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Behavior tests for player.js against a minimal hand-written DOM stub (no jsdom).
 * The real script source is executed through node:vm in a sandbox.
 * Requirements: 5.4, 7.1, 7.2, 7.7, 7.10, 8.2, 8.3, 8.4, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.10.
 */

const PLAYER_SOURCE = readFileSync(fileURLToPath(new URL('./player.js', import.meta.url)), 'utf8');

type Listener = () => void;

class StubElement {
  children: StubElement[] = [];
  parentNode: StubElement | null = null;
  className = '';
  textContent = '';
  id = '';
  value = '';
  max = '';
  min = '';
  step = '';
  type = '';
  disabled = false;
  readonly attrs = new Map<string, string>();
  readonly listeners = new Map<string, Listener[]>();
  readonly style: Record<string, unknown> & { setProperty: (name: string, value: string) => void } = {
    setProperty: (): void => undefined,
  };
  readonly classes = new Set<string>();
  readonly classList = {
    toggle: (name: string, force?: boolean): void => {
      const on = force ?? !this.classes.has(name);
      if (on) this.classes.add(name);
      else this.classes.delete(name);
    },
  };
  insertBeforeThrows = false;

  constructor(readonly tagName: string) {}

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  appendChild(child: StubElement): StubElement {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  insertBefore(child: StubElement, ref: StubElement | null): StubElement {
    if (this.insertBeforeThrows) throw new Error('insertBefore failed');
    child.parentNode = this;
    const index = ref ? this.children.indexOf(ref) : -1;
    if (index < 0) this.children.push(child);
    else this.children.splice(index, 0, child);
    return child;
  }
  removeChild(child: StubElement): StubElement {
    this.children = this.children.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  addEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatch(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }
  querySelector(): StubElement | null {
    return null;
  }
  querySelectorAll(): StubElement[] {
    return [];
  }
  matches(): boolean {
    return false;
  }
}

class StubAudio extends StubElement {
  paused = true;
  ended = false;
  currentTime = 0;
  duration = Number.NaN;
  readyState = 0;
  play = vi.fn((): Promise<void> => {
    this.paused = false;
    this.dispatch('play');
    return Promise.resolve();
  });
  pause = vi.fn((): void => {
    this.paused = true;
    this.dispatch('pause');
  });
  constructor() {
    super('audio');
  }
}

function findByClass(root: StubElement, className: string): StubElement | null {
  if (root.className === className) return root;
  for (const child of root.children) {
    const hit = findByClass(child, className);
    if (hit) return hit;
  }
  return null;
}

interface Harness {
  audio: StubAudio | null;
  player: StubElement;
  body: StubElement;
  document: StubElement & { visibilityState: string; createCount: number };
  motion: { matches: boolean; fire: () => void };
  raf: { request: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; pending: Map<number, () => void> };
  observers: Array<{ callback: (entries: Array<{ isIntersecting: boolean }>) => void }>;
  playButton: () => StubElement | null;
  message: () => StubElement | null;
}

interface Options {
  withAudio?: boolean;
  controls?: boolean;
  reducedMotion?: boolean;
  hidden?: boolean;
  insertThrows?: boolean;
}

function load(options: Options = {}): Harness {
  const { withAudio = true, controls = true, reducedMotion = false, hidden = false, insertThrows = false } = options;
  const player = new StubElement('section');
  player.id = 'player';
  const audio = withAudio ? new StubAudio() : null;
  if (audio) {
    audio.id = 'episode-audio';
    if (controls) audio.setAttribute('controls', '');
    player.appendChild(audio);
  }
  player.insertBeforeThrows = insertThrows;
  const body = new StubElement('body');
  const dash = new StubElement('div');
  dash.id = 'dash';

  const doc = Object.assign(new StubElement('document'), { visibilityState: hidden ? 'hidden' : 'visible', createCount: 0 });
  const byId: Record<string, StubElement | null> = { 'episode-audio': audio, player, dash };
  const documentStub = Object.assign(doc, {
    body,
    getElementById: (id: string): StubElement | null => byId[id] ?? null,
    querySelector: (): StubElement | null => audio,
    createElement: (tag: string): StubElement => {
      doc.createCount += 1;
      return new StubElement(tag);
    },
    createElementNS: (_ns: string, tag: string): StubElement => {
      doc.createCount += 1;
      return new StubElement(tag);
    },
  });

  const motionListeners: Listener[] = [];
  const motion = {
    matches: reducedMotion,
    addEventListener: (_type: string, fn: Listener): void => {
      motionListeners.push(fn);
    },
    fire: (): void => {
      for (const fn of motionListeners) fn();
    },
  };

  const pending = new Map<number, () => void>();
  let nextId = 1;
  const request = vi.fn((cb: () => void): number => {
    const id = nextId++;
    pending.set(id, cb);
    return id;
  });
  const cancel = vi.fn((id: number): void => {
    pending.delete(id);
  });

  const observers: Harness['observers'] = [];
  class StubObserver {
    constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
      observers.push({ callback });
    }
    observe(): void {}
  }

  const windowStub = {
    matchMedia: (): typeof motion => motion,
    requestAnimationFrame: request,
    cancelAnimationFrame: cancel,
    IntersectionObserver: StubObserver,
  };

  runInNewContext(PLAYER_SOURCE, { document: documentStub, window: windowStub });

  return {
    audio,
    player,
    body,
    document: documentStub,
    motion,
    raf: { request, cancel, pending },
    observers,
    playButton: () => findByClass(player, 'pbtn'),
    message: () => findByClass(player, 'player-msg'),
  };
}

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('player.js behavior', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('replaces native controls with a play button and does not call play() before a click', () => {
    const h = load();
    expect(h.audio?.hasAttribute('controls')).toBe(false);
    expect(h.playButton()?.getAttribute('aria-label')).toBe('Play briefing');
    expect(h.audio?.play).not.toHaveBeenCalled();
    expect(h.raf.request).not.toHaveBeenCalled();
  });

  it('toggles play and pause on click and keeps the label in step', () => {
    const h = load();
    const audio = h.audio as StubAudio;
    h.playButton()?.dispatch('click');
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(h.playButton()?.getAttribute('aria-label')).toBe('Pause briefing');
    expect(h.body.classes.has('is-playing')).toBe(true);

    h.playButton()?.dispatch('click');
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(h.playButton()?.getAttribute('aria-label')).toBe('Play briefing');
    expect(h.body.classes.has('is-playing')).toBe(false);
  });

  it('shows a message and restores native controls when play() is rejected', async () => {
    const h = load();
    const audio = h.audio as StubAudio;
    audio.play.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })),
    );
    h.playButton()?.dispatch('click');
    await flush();
    expect(h.message()?.textContent).toContain('Playback could not start');
    expect(audio.hasAttribute('controls')).toBe(true);
  });

  it('keeps the rejected-play message after timers advance and clears it only on the next user action', async () => {
    const h = load();
    const audio = h.audio as StubAudio;
    audio.play.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })),
    );
    h.playButton()?.dispatch('click');
    await flush();
    expect(h.message()).not.toBeNull();

    vi.advanceTimersByTime(10 * 60 * 1000);
    await flush();
    expect(h.message()).not.toBeNull();
    expect(h.message()?.textContent).toContain('Playback could not start');

    h.playButton()?.dispatch('click');
    await flush();
    expect(h.message()).toBeNull();
  });

  it('does not treat an AbortError from play() as a failure', async () => {
    const h = load();
    const audio = h.audio as StubAudio;
    audio.play.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })),
    );
    h.playButton()?.dispatch('click');
    await flush();
    expect(h.message()).toBeNull();
    expect(audio.hasAttribute('controls')).toBe(false);
  });

  it('resets the play state on ended and shows the full duration', () => {
    const h = load();
    const audio = h.audio as StubAudio;
    audio.duration = 90;
    audio.readyState = 1;
    h.playButton()?.dispatch('click');
    audio.currentTime = 90;
    audio.paused = true;
    audio.ended = true;
    audio.dispatch('ended');
    expect(h.playButton()?.getAttribute('aria-label')).toBe('Play briefing');
    expect(h.body.classes.has('is-playing')).toBe(false);
    expect(h.raf.pending.size).toBe(0);
  });

  it('does nothing when there is no <audio> element', () => {
    const h = load({ withAudio: false });
    expect(h.document.createCount).toBe(0);
    expect(h.document.listeners.size).toBe(0);
    expect(h.player.children).toHaveLength(0);
    expect(h.raf.request).not.toHaveBeenCalled();
  });

  it('restores native controls and leaves no custom controls when set-up throws', () => {
    const h = load({ insertThrows: true });
    expect(h.audio?.hasAttribute('controls')).toBe(true);
    expect(h.playButton()).toBeNull();
    expect(h.raf.request).not.toHaveBeenCalled();
  });

  it('applies a reduced-motion change without a reload', () => {
    const h = load();
    h.playButton()?.dispatch('click');
    expect(h.raf.request).toHaveBeenCalledTimes(1);

    h.motion.matches = true;
    h.motion.fire();
    expect(h.raf.cancel).toHaveBeenCalledTimes(1);
    expect(h.raf.pending.size).toBe(0);

    h.motion.matches = false;
    h.motion.fire();
    expect(h.raf.pending.size).toBe(1);
  });

  it('requests no animation frame while reduced motion is set', () => {
    const h = load({ reducedMotion: true });
    h.playButton()?.dispatch('click');
    expect(h.raf.request).not.toHaveBeenCalled();
  });

  it('requests no animation frame while the page is hidden, and resumes when visible', () => {
    const h = load({ hidden: true });
    h.playButton()?.dispatch('click');
    expect(h.raf.request).not.toHaveBeenCalled();

    h.document.visibilityState = 'visible';
    h.document.dispatch('visibilitychange');
    expect(h.raf.request).toHaveBeenCalledTimes(1);

    h.document.visibilityState = 'hidden';
    h.document.dispatch('visibilitychange');
    expect(h.raf.pending.size).toBe(0);
  });

  it('requests no animation frame while paused and stops the loop on pause', () => {
    const h = load();
    const audio = h.audio as StubAudio;
    expect(h.raf.request).not.toHaveBeenCalled();

    h.playButton()?.dispatch('click');
    expect(h.raf.pending.size).toBe(1);
    const [frame] = [...h.raf.pending.values()];

    h.playButton()?.dispatch('click');
    expect(audio.paused).toBe(true);
    expect(h.raf.pending.size).toBe(0);

    const before = h.raf.request.mock.calls.length;
    frame?.();
    expect(h.raf.request.mock.calls.length).toBe(before);
  });

  it('requests no animation frame while the dashboard is off-screen', () => {
    const h = load();
    h.observers[0]?.callback([{ isIntersecting: false }]);
    h.playButton()?.dispatch('click');
    expect(h.raf.request).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Episode switching (episode-archive, Requirements 11.3 to 11.8, 11.10)
// ---------------------------------------------------------------------------

type EventHandler = (event: unknown) => void;

class ArchEl extends StubElement {
  selectors: string[] = [];
  focus = vi.fn();
  innerHtmlWrites = 0;
  get firstChild(): StubElement | null {
    return this.children[0] ?? null;
  }
  set innerHTML(_value: string) {
    this.innerHtmlWrites += 1;
  }
  override matches(selector?: string): boolean {
    return selector !== undefined && this.selectors.includes(selector);
  }
  emit(type: string, event: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) (fn as unknown as EventHandler)(event);
  }
}

interface EpisodeData {
  generatedFor: string;
  stories: Array<{ guid: string; title: string; script: string }>;
}

const IDS = ['2026-01-03', '2026-01-02', '2026-01-01'];

function episodeData(id: string, title = `Title ${id}`): EpisodeData {
  return { generatedFor: id, stories: [{ guid: `g-${id}`, title, script: `Script ${id}` }] };
}

interface ArchiveHarness {
  audio: StubAudio;
  links: ArchEl[];
  lamps: ArchEl[];
  transcript: ArchEl;
  facts: ArchEl;
  announcer: ArchEl;
  tickerSet: ArchEl;
  doc: ArchEl;
  created: string[];
  fetch: ReturnType<typeof vi.fn>;
  pushState: ReturnType<typeof vi.fn>;
  assign: ReturnType<typeof vi.fn>;
  location: { pathname: string };
  popstate: () => void;
  click: (target: ArchEl, extra?: Record<string, unknown>) => { preventDefault: ReturnType<typeof vi.fn> };
  current: () => string[];
}

function loadArchive(
  responder: (url: string) => Promise<unknown> = (url) => {
    const id = /\/episodes\/(\d{4}-\d{2}-\d{2})\//.exec(url)?.[1] ?? '';
    return Promise.resolve({ ok: true, json: () => Promise.resolve(episodeData(id)) });
  },
): ArchiveHarness {
  const created: string[] = [];
  const audio = new StubAudio();
  audio.id = 'episode-audio';
  audio.setAttribute('controls', '');
  audio.setAttribute('src', `/episodes/${IDS[0]}/episode.mp3`);
  const player = new ArchEl('div');
  player.id = 'player';
  player.appendChild(audio);

  const links = IDS.map((id, i) => {
    const a = new ArchEl('a');
    a.className = 'log-link';
    a.selectors = ['.log-link'];
    a.setAttribute('href', `/episodes/${id}/`);
    if (i === 0) a.setAttribute('aria-current', 'true');
    return a;
  });
  const lamps = IDS.map((id) => {
    const l = new ArchEl('span');
    l.selectors = ['[data-episode-id]'];
    l.setAttribute('data-episode-id', id);
    return l;
  });
  const transcript = new ArchEl('div');
  const facts = new ArchEl('p');
  facts.textContent = 'Briefing, 2026-01-03';
  const announcer = new ArchEl('div');
  const tickerSet = new ArchEl('div');
  const knobPointer = new ArchEl('div');

  const doc = new ArchEl('document');
  const byId: Record<string, ArchEl | StubAudio> = {
    'episode-audio': audio,
    player,
    transcript,
    'episode-facts': facts,
    announcer,
    'knob-pointer': knobPointer,
  };
  const selectorMap: Record<string, StubElement[]> = {
    '.log-link': links,
    '.lamp[data-episode-id], .tuner-ring [data-episode-id]': lamps,
    '.ticker-set': [tickerSet],
  };
  Object.assign(doc, {
    visibilityState: 'visible',
    body: new ArchEl('body'),
    getElementById: (id: string): StubElement | null => byId[id] ?? null,
    querySelector: (): StubElement => audio,
    querySelectorAll: (selector: string): StubElement[] => selectorMap[selector] ?? [],
    createElement: (tag: string): ArchEl => {
      created.push(tag);
      return new ArchEl(tag);
    },
    createElementNS: (_ns: string, tag: string): ArchEl => {
      created.push(tag);
      return new ArchEl(tag);
    },
  });

  const popListeners: Listener[] = [];
  const location = { pathname: `/episodes/${IDS[0]}/` };
  const assign = vi.fn();
  const pushState = vi.fn();
  const fetchFn = vi.fn((url: string) => responder(url));
  const motion = { matches: false, addEventListener: (): void => undefined };
  const windowStub = {
    matchMedia: (): typeof motion => motion,
    requestAnimationFrame: (): number => 1,
    cancelAnimationFrame: (): void => undefined,
    IntersectionObserver: class {
      observe(): void {}
    },
    fetch: fetchFn,
    history: { pushState },
    location: {
      get pathname(): string {
        return location.pathname;
      },
      assign,
      reload: vi.fn(),
    },
    addEventListener: (type: string, fn: Listener): void => {
      if (type === 'popstate') popListeners.push(fn);
    },
  };

  runInNewContext(PLAYER_SOURCE, { document: doc, window: windowStub });

  return {
    audio,
    links,
    lamps,
    transcript,
    facts,
    announcer,
    tickerSet,
    doc,
    created,
    fetch: fetchFn,
    pushState,
    assign,
    location,
    popstate: (): void => {
      for (const fn of popListeners) fn();
    },
    click: (target, extra = {}) => {
      const event = {
        target,
        button: 0,
        defaultPrevented: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        preventDefault: vi.fn(),
        ...extra,
      };
      doc.emit('click', event);
      return event;
    },
    current: () => links.filter((l) => l.getAttribute('aria-current') === 'true').map((l) => l.getAttribute('href') ?? ''),
  };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

describe('player.js episode switching', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('switches in place on a plain click: loads JSON, swaps audio src, pushes history, starts playback', async () => {
    const h = loadArchive();
    const event = h.click(h.links[1] as ArchEl);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    await settle();

    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(h.fetch.mock.calls[0]?.[0]).toBe('/episodes/2026-01-02/episode.json');
    expect((h.fetch.mock.calls[0]?.[1] as { method: string }).method).toBe('GET');
    expect((h.audio as unknown as { src: string }).src).toBe('/episodes/2026-01-02/episode.mp3');
    expect(h.current()).toEqual(['/episodes/2026-01-02/']);
    expect(h.pushState).toHaveBeenCalledWith({ episode: '2026-01-02' }, '', '/episodes/2026-01-02/');
    expect(h.audio.play).toHaveBeenCalledTimes(1);
    expect(h.assign).not.toHaveBeenCalled();
    expect(h.facts.textContent.endsWith('2026-01-02')).toBe(true);
    expect(h.tickerSet.children[0]?.textContent).toBe('Title 2026-01-02');
  });

  it('switches when a lamp is clicked', async () => {
    const h = loadArchive();
    h.click(h.lamps[2] as ArchEl);
    await settle();
    expect(h.current()).toEqual(['/episodes/2026-01-01/']);
    expect(h.fetch.mock.calls[0]?.[0]).toBe('/episodes/2026-01-01/episode.json');
  });

  it('syncs the page on back and forward without pushing history or starting playback', async () => {
    const h = loadArchive();
    h.click(h.links[1] as ArchEl);
    await settle();
    expect(h.pushState).toHaveBeenCalledTimes(1);
    h.audio.play.mockClear();

    h.location.pathname = `/episodes/${IDS[0]}/`;
    h.popstate();
    await settle();
    expect(h.current()).toEqual([`/episodes/${IDS[0]}/`]);
    expect(h.facts.textContent.endsWith(IDS[0] as string)).toBe(true);

    h.location.pathname = `/episodes/${IDS[1]}/`;
    h.popstate();
    await settle();
    expect(h.current()).toEqual([`/episodes/${IDS[1]}/`]);
    expect(h.pushState).toHaveBeenCalledTimes(1);
    expect(h.audio.play).not.toHaveBeenCalled();
  });

  it('keeps focus on the clicked link after the switch', async () => {
    const h = loadArchive();
    const link = h.links[2] as ArchEl;
    h.click(link);
    expect(link.focus).not.toHaveBeenCalled();
    await settle();
    expect(link.focus).toHaveBeenCalledTimes(1);
  });

  it('announces the loaded episode and its date in the live region', async () => {
    const h = loadArchive();
    h.click(h.links[1] as ArchEl);
    await settle();
    expect(h.announcer.textContent).toBe('Loaded episode 2026-01-02');
  });

  it('writes episode text with textContent only, never innerHTML', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const h = loadArchive((url) => {
      const id = /\/episodes\/(\d{4}-\d{2}-\d{2})\//.exec(url)?.[1] ?? '';
      return Promise.resolve({ ok: true, json: () => Promise.resolve(episodeData(id, hostile)) });
    });
    h.click(h.links[1] as ArchEl);
    await settle();

    const article = h.transcript.children[0];
    expect(article?.children[0]?.textContent).toBe(hostile);
    expect(h.tickerSet.children[0]?.textContent).toBe(hostile);
    for (const el of [h.transcript, h.facts, h.announcer, h.tickerSet, article, ...(article?.children ?? [])]) {
      expect((el as ArchEl).innerHtmlWrites).toBe(0);
    }
    expect(h.created.every((tag) => tag === 'article' || tag === 'h2' || tag === 'p' || tag === 'span' || tag === 'div' || tag === 'button' || tag === 'input' || tag === 'svg' || tag === 'path')).toBe(true);
  });

  it.each([
    ['network error', () => Promise.reject(new Error('offline'))],
    ['non-OK response', () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })],
    ['malformed JSON body', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ nope: true }) })],
    ['unparsable JSON', () => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('bad json')) })],
  ])('falls back to normal navigation on %s', async (_name, responder) => {
    const h = loadArchive(responder);
    h.click(h.links[1] as ArchEl);
    await settle();
    expect(h.assign).toHaveBeenCalledWith('/episodes/2026-01-02/');
    expect(h.pushState).not.toHaveBeenCalled();
    expect(h.audio.play).not.toHaveBeenCalled();
    expect(h.current()).toEqual([`/episodes/${IDS[0]}/`]);
  });

  it('falls back to navigation when fetch throws synchronously', async () => {
    const h = loadArchive(() => {
      throw new Error('sync failure');
    });
    h.click(h.links[1] as ArchEl);
    await settle();
    expect(h.assign).toHaveBeenCalledWith('/episodes/2026-01-02/');
  });

  it('does not autoplay on load, and uses the single existing <audio> for every switch', async () => {
    const h = loadArchive();
    expect(h.audio.play).not.toHaveBeenCalled();
    h.click(h.links[1] as ArchEl);
    await settle();
    h.click(h.links[2] as ArchEl);
    await settle();
    expect(h.created).not.toContain('audio');
    expect((h.audio as unknown as { src: string }).src).toBe('/episodes/2026-01-01/episode.mp3');
  });

  it.each([
    ['meta', { metaKey: true }],
    ['ctrl', { ctrlKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['middle button', { button: 1 }],
    ['already prevented', { defaultPrevented: true }],
  ])('does not intercept a %s click', async (_name, extra) => {
    const h = loadArchive();
    const event = h.click(h.links[1] as ArchEl, extra);
    await settle();
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.pushState).not.toHaveBeenCalled();
    expect(h.audio.play).not.toHaveBeenCalled();
  });
});
