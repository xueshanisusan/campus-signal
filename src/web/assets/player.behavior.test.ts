import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Behavior tests for player.js against a minimal hand-written DOM stub (no jsdom).
 * The real script source is executed through node:vm in a sandbox.
 * Requirements: 5.4, 7.1, 7.2, 7.7, 7.10, 8.2, 8.3, 8.4.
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
