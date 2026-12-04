/*
 * Player_Script: progressive enhancement for the single <audio> element.
 * Plain, dependency-free JavaScript in one IIFE (no globals). Makes no network request
 * of its own. The pure math below mirrors src/web/player/progress.ts exactly; keep the two
 * in step (constants included).
 */
(function () {
  'use strict';

  var audio = document.getElementById('episode-audio') || document.querySelector('audio');
  if (!audio) return;

  // ---- constants (mirror progress.ts) ----

  /** Needle rotation at progress 0, degrees. */
  var NEEDLE_START_DEGREES = -74.17;
  /** Needle rotation at progress 1, degrees. */
  var NEEDLE_END_DEGREES = 74.17;
  /** Knob rotation at progress 0, degrees. */
  var KNOB_START_DEGREES = -120;
  /** Knob rotation at progress 1, degrees. */
  var KNOB_END_DEGREES = 80;
  /** Distance the odometer advances over a full playback, miles. */
  var ODOMETER_SPAN_MILES = 10;
  /** Number of odometer digits; the last digit is tenths of a mile. */
  var ODOMETER_DIGITS = 6;
  /** Odometer reading at progress 0, miles. */
  var ODOMETER_BASE_MILES = 0;
  /** Needle pivot in the cluster SVG's user units (x y). */
  var NEEDLE_PIVOT = '700 560';
  /** Seek control step, seconds. */
  var SEEK_STEP_SECONDS = 0.1;
  /** Text shown when play() is rejected. */
  var PLAY_FAILED_TEXT = 'Playback could not start. Use the audio controls below to play the briefing.';
  var PLAY_LABEL = 'Play briefing';
  var PAUSE_LABEL = 'Pause briefing';
  var SEEK_LABEL = 'Seek in briefing';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  /** Elements whose CSS animation is paused while their region is off-screen. */
  var ANIMATED_SELECTOR = '.fog, .al-lit, .lamp-flicker, .ticker-track, .onair i, .eq span';

  // ---- pure helpers (mirror progress.ts) ----

  function finiteOrZero(value) {
    return typeof value === 'number' && isFinite(value) ? value : 0;
  }

  function clampProgress(progress) {
    return Math.min(1, Math.max(0, finiteOrZero(progress)));
  }

  function wholeSeconds(seconds) {
    return Math.floor(Math.max(0, finiteOrZero(seconds)));
  }

  function progressToNeedleDegrees(progress) {
    var p = clampProgress(progress);
    return NEEDLE_START_DEGREES + (NEEDLE_END_DEGREES - NEEDLE_START_DEGREES) * p;
  }

  function progressToKnobDegrees(progress) {
    var p = clampProgress(progress);
    return KNOB_START_DEGREES + (KNOB_END_DEGREES - KNOB_START_DEGREES) * p;
  }

  function progressToOdometer(progress, baseMiles) {
    var p = clampProgress(progress);
    var base = Math.max(0, finiteOrZero(baseMiles));
    var tenths = Math.floor((base + p * ODOMETER_SPAN_MILES) * 10);
    var modulus = Math.pow(10, ODOMETER_DIGITS);
    var wrapped = isFinite(tenths) ? tenths % modulus : 0;
    var text = String(wrapped);
    while (text.length < ODOMETER_DIGITS) text = '0' + text;
    return text;
  }

  function formatTime(seconds) {
    var total = wholeSeconds(seconds);
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    return minutes + ':' + (rest < 10 ? '0' : '') + rest;
  }

  function spellDuration(totalSeconds) {
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    var parts = [];
    if (minutes > 0) parts.push(minutes + ' ' + (minutes === 1 ? 'minute' : 'minutes'));
    if (seconds > 0 || minutes === 0) parts.push(seconds + ' ' + (seconds === 1 ? 'second' : 'seconds'));
    return parts.join(' ');
  }

  function formatValueText(elapsedSeconds, totalSeconds) {
    var total = wholeSeconds(totalSeconds);
    var elapsed = Math.min(wholeSeconds(elapsedSeconds), total);
    return spellDuration(elapsed) + ' of ' + spellDuration(total);
  }

  function seekValueToCurrentTime(value, max, durationSeconds) {
    var m = finiteOrZero(max);
    if (m <= 0) return 0;
    var duration = Math.max(0, finiteOrZero(durationSeconds));
    var fraction = Math.min(1, Math.max(0, finiteOrZero(value) / m));
    return fraction * duration;
  }

  // ---- DOM hooks ----

  var player = document.getElementById('player');
  var host = (player && player.querySelector('.player-inner')) || player || audio.parentNode;
  var needle = document.getElementById('needle');
  var odo = document.getElementById('odo');
  var knobPointer = document.getElementById('knob-pointer');
  var hero = document.getElementById('hero');
  var dash = document.getElementById('dash');
  var ticker = document.getElementById('ticker');

  var motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  // ---- state ----

  var controls = null;
  var playButton = null;
  var seek = null;
  var elapsedText = null;
  var totalText = null;
  var message = null;
  var heroVisible = true;
  var rafId = 0;
  var hadControlsAttribute = audio.hasAttribute('controls');
  /** Ids of the Listed_Episodes, in list order. Empty when the page has no Transmission_Log. */
  var episodeIds = [];
  var selectedId = '';
  var switchToken = 0;
  var heroButton = null;

  function reducedMotion() {
    return !!(motionQuery && motionQuery.matches);
  }

  function duration() {
    var d = audio.duration;
    return typeof d === 'number' && isFinite(d) && d > 0 ? d : 0;
  }

  function progress() {
    var d = duration();
    return d > 0 ? clampProgress(audio.currentTime / d) : 0;
  }

  // ---- rendering ----

  function svgIcon(className, pathData) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(path);
    return svg;
  }

  function renderDial(p) {
    if (needle) needle.setAttribute('transform', 'rotate(' + progressToNeedleDegrees(p) + ' ' + NEEDLE_PIVOT + ')');
    // With a Transmission_Log the knob shows the selected episode (renderKnob), not playback progress.
    if (knobPointer && episodeIds.length === 0) knobPointer.style.transform = 'rotate(' + progressToKnobDegrees(p) + 'deg)';
    if (odo) odo.textContent = progressToOdometer(p, ODOMETER_BASE_MILES);
  }

  function renderTimes(ended) {
    if (!seek) return;
    var d = duration();
    var current = ended && d > 0 ? d : audio.currentTime;
    var p = ended ? 1 : progress();
    elapsedText.textContent = formatTime(current);
    totalText.textContent = d > 0 ? formatTime(d) : '';
    seek.value = String(Math.min(finiteOrZero(current), d));
    seek.style.setProperty('--p', (p * 100) + '%');
    seek.setAttribute('aria-valuetext', formatValueText(current, d));
  }

  function render(ended) {
    renderTimes(ended);
    renderDial(ended ? 1 : progress());
  }

  function renderPlayState() {
    var playing = !audio.paused && !audio.ended;
    if (playButton) playButton.setAttribute('aria-label', playing ? PAUSE_LABEL : PLAY_LABEL);
    document.body.classList.toggle('is-playing', playing);
    syncLoop();
  }

  // ---- animation loop: only while playing, page visible, dashboard on-screen, motion allowed ----

  function loopWanted() {
    return !audio.paused && !audio.ended && document.visibilityState !== 'hidden' &&
      heroVisible && !reducedMotion();
  }

  function frame() {
    rafId = 0;
    if (!loopWanted()) return;
    render(false);
    rafId = window.requestAnimationFrame(frame);
  }

  function syncLoop() {
    if (loopWanted()) {
      if (!rafId) rafId = window.requestAnimationFrame(frame);
    } else if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // ---- off-screen pause of decorative animation ----

  function setAnimationsPaused(root, paused) {
    if (!root) return;
    var nodes = root.querySelectorAll(ANIMATED_SELECTOR);
    var state = paused ? 'paused' : '';
    for (var i = 0; i < nodes.length; i += 1) nodes[i].style.animationPlayState = state;
    if (root.matches && root.matches(ANIMATED_SELECTOR)) root.style.animationPlayState = state;
  }

  function observeRegion(region, onChange) {
    if (!region || typeof window.IntersectionObserver !== 'function') return;
    var observer = new window.IntersectionObserver(function (entries) {
      var entry = entries[entries.length - 1];
      if (entry) onChange(entry.isIntersecting);
    });
    observer.observe(region);
  }

  // ---- messages ----

  function showMessage(text) {
    if (!message) {
      message = document.createElement('p');
      message.className = 'player-msg';
      message.setAttribute('role', 'status');
      (player || host).appendChild(message);
    }
    message.textContent = text;
  }

  function clearMessage() {
    if (message && message.parentNode) message.parentNode.removeChild(message);
    message = null;
  }

  // ---- actions ----

  function togglePlayback() {
    clearMessage();
    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }
    var result;
    try {
      result = audio.play();
    } catch (error) {
      onPlayRejected(error);
      return;
    }
    if (result && typeof result.then === 'function') {
      result.then(null, onPlayRejected);
    }
  }

  function onPlayRejected(error) {
    // A pause() that interrupts a pending play() is not a failure.
    if (error && error.name === 'AbortError') return;
    showMessage(PLAY_FAILED_TEXT);
    if (hadControlsAttribute) audio.setAttribute('controls', '');
    renderPlayState();
  }

  function onSeekInput() {
    clearMessage();
    var d = duration();
    audio.currentTime = seekValueToCurrentTime(Number(seek.value), Number(seek.max), d);
    render(false);
  }

  function onMetadata() {
    var d = duration();
    if (!seek) return;
    seek.max = String(d);
    seek.disabled = d <= 0;
    render(false);
  }

  function onEnded() {
    renderPlayState();
    render(true);
  }

  // ---- setup ----

  function buildControls() {
    var wrapper = document.createElement('div');
    wrapper.className = 'player-controls';
    wrapper.style.display = 'contents';

    playButton = document.createElement('button');
    playButton.type = 'button';
    playButton.className = 'pbtn';
    playButton.setAttribute('aria-label', PLAY_LABEL);
    playButton.appendChild(svgIcon('i-play', 'M6 4l14 8-14 8z'));
    playButton.appendChild(svgIcon('i-pause', 'M6 4h4v16H6zM14 4h4v16h-4z'));

    var meta = document.createElement('div');
    meta.className = 'pmeta';
    var scrub = document.createElement('div');
    scrub.className = 'scrub';

    elapsedText = document.createElement('span');
    elapsedText.className = 'time';
    elapsedText.textContent = formatTime(0);

    seek = document.createElement('input');
    seek.type = 'range';
    seek.min = '0';
    seek.max = '0';
    seek.step = String(SEEK_STEP_SECONDS);
    seek.value = '0';
    seek.disabled = true;
    seek.setAttribute('aria-label', SEEK_LABEL);
    seek.setAttribute('aria-valuetext', formatValueText(0, 0));

    totalText = document.createElement('span');
    totalText.className = 'time r';

    scrub.appendChild(elapsedText);
    scrub.appendChild(seek);
    scrub.appendChild(totalText);
    meta.appendChild(scrub);
    wrapper.appendChild(playButton);
    wrapper.appendChild(meta);
    return wrapper;
  }

  function teardown() {
    if (controls && controls.parentNode) controls.parentNode.removeChild(controls);
    controls = null;
    playButton = null;
    seek = null;
    if (hadControlsAttribute) audio.setAttribute('controls', '');
  }

  function setup() {
    controls = buildControls();
    host.insertBefore(controls, audio);

    playButton.addEventListener('click', togglePlayback);
    seek.addEventListener('input', onSeekInput);
    audio.addEventListener('loadedmetadata', onMetadata);
    audio.addEventListener('durationchange', onMetadata);
    audio.addEventListener('timeupdate', function () { render(false); });
    audio.addEventListener('play', renderPlayState);
    audio.addEventListener('pause', renderPlayState);
    audio.addEventListener('ended', onEnded);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'hidden') render(false);
      syncLoop();
    });

    if (motionQuery) {
      var onMotionChange = function () {
        render(audio.ended);
        syncLoop();
      };
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(onMotionChange);
      }
    }

    observeRegion(dash || hero, function (visible) {
      heroVisible = visible;
      setAnimationsPaused(hero, !visible);
      if (visible) render(audio.ended);
      syncLoop();
    });
    observeRegion(ticker, function (visible) {
      setAnimationsPaused(ticker, !visible);
    });

    if (audio.readyState >= 1) onMetadata();
    renderPlayState();
    render(audio.ended);

    // Hide the native controls only after everything above succeeded.
    audio.removeAttribute('controls');
  }

  // ---- episode switching (archive) ----

  /** Knob rotation for the first listed episode, degrees (mirrors progress.ts). */
  var KNOB_FIRST_ITEM_DEGREES = -80;
  /** Knob rotation for the last listed episode, degrees (mirrors progress.ts). */
  var KNOB_LAST_ITEM_DEGREES = 80;
  /** Text announced in the live region, followed by the episode date. */
  var LOADED_TEXT = 'Loaded episode';
  var HERO_PLAY_TEXT = 'Play';
  var HERO_PAUSE_TEXT = 'Pause';
  /** Mount prefix from data-base-path on the audio element; '' when the site is at the root. */
  var basePath = '';
  var EPISODE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  var EPISODE_PATH_PATTERN = /\/episodes\/(\d{4}-\d{2}-\d{2})(?:\/|$|[?#])/;

  function isEpisodeId(id) {
    return typeof id === 'string' && EPISODE_ID_PATTERN.test(id);
  }

  /** Page path of one episode: <base>/episodes/<id>/ */
  function episodePagePath(id) {
    return basePath + '/episodes/' + id + '/';
  }

  function episodeJsonPath(id) {
    return episodePagePath(id) + 'episode.json';
  }

  function episodeMp3Path(id) {
    return episodePagePath(id) + 'episode.mp3';
  }

  function knobAngleForSelection(count, selectedIndex) {
    if (typeof count !== 'number' || Math.floor(count) !== count || count <= 0) return KNOB_START_DEGREES;
    if (typeof selectedIndex !== 'number' || Math.floor(selectedIndex) !== selectedIndex) return KNOB_START_DEGREES;
    if (selectedIndex < 0 || selectedIndex >= count) return KNOB_START_DEGREES;
    if (count === 1) return 0;
    return KNOB_FIRST_ITEM_DEGREES +
      ((KNOB_LAST_ITEM_DEGREES - KNOB_FIRST_ITEM_DEGREES) * selectedIndex) / (count - 1);
  }

  function idFromHref(href) {
    var match = EPISODE_PATH_PATTERN.exec(String(href || ''));
    return match ? match[1] : '';
  }

  function allOf(selector) {
    return document.querySelectorAll ? document.querySelectorAll(selector) : [];
  }

  function setTransition(el) {
    if (el && el.style) el.style.transition = reducedMotion() ? 'none' : '';
  }

  function renderSelection() {
    var links = allOf('.log-link');
    for (var i = 0; i < links.length; i += 1) {
      if (idFromHref(links[i].getAttribute('href')) === selectedId) links[i].setAttribute('aria-current', 'true');
      else links[i].removeAttribute('aria-current');
    }
    var marks = allOf('.lamp[data-episode-id], .tuner-ring [data-episode-id]');
    for (var j = 0; j < marks.length; j += 1) {
      setTransition(marks[j]);
      marks[j].classList.toggle('on', marks[j].getAttribute('data-episode-id') === selectedId);
    }
    renderKnob();
  }

  function renderKnob() {
    if (!knobPointer || episodeIds.length === 0) return;
    setTransition(knobPointer);
    knobPointer.style.transform = 'rotate(' + knobAngleForSelection(episodeIds.length, episodeIds.indexOf(selectedId) < 0 ? undefined : episodeIds.indexOf(selectedId)) + 'deg)';
  }

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function isEpisodeData(data) {
    if (!data || typeof data.generatedFor !== 'string' || !Array.isArray(data.stories)) return false;
    for (var i = 0; i < data.stories.length; i += 1) {
      var s = data.stories[i];
      if (!s || typeof s.title !== 'string' || typeof s.script !== 'string') return false;
    }
    return true;
  }

  function applyEpisode(id, data) {
    audio.src = episodeMp3Path(id);

    var transcript = document.getElementById('transcript');
    if (transcript) {
      clearChildren(transcript);
      for (var i = 0; i < data.stories.length; i += 1) {
        var article = document.createElement('article');
        article.className = 'story panel';
        var h2 = document.createElement('h2');
        h2.textContent = data.stories[i].title;
        var p = document.createElement('p');
        p.textContent = data.stories[i].script;
        article.appendChild(h2);
        article.appendChild(p);
        transcript.appendChild(article);
      }
    }

    var facts = document.getElementById('episode-facts');
    if (facts) {
      var before = facts.textContent || '';
      var cut = before.lastIndexOf(', ');
      facts.textContent = (cut >= 0 ? before.slice(0, cut + 2) : '') + data.generatedFor;
    }

    var sets = allOf('.ticker-set');
    for (var k = 0; k < sets.length; k += 1) {
      clearChildren(sets[k]);
      for (var m = 0; m < data.stories.length; m += 1) {
        var span = document.createElement('span');
        span.textContent = data.stories[m].title;
        sets[k].appendChild(span);
      }
    }

    selectedId = id;
    renderSelection();
    clearMessage();
    render(false);
  }

  function announce(text) {
    var region = document.getElementById('announcer');
    if (region) region.textContent = text;
  }

  function navigateNormally(id) {
    try {
      if (isEpisodeId(id)) window.location.assign(episodePagePath(id));
    } catch (error) { /* nothing more to do */ }
  }

  /** Load one episode in place. `userAction` starts playback; `push` records history. Falls back to navigation. */
  function switchEpisode(id, userAction, push, focusEl) {
    switchToken += 1;
    var token = switchToken;
    var fail = function () {
      if (token === switchToken) navigateNormally(id);
    };
    var request;
    try {
      request = window.fetch(episodeJsonPath(id), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
    } catch (error) {
      fail();
      return;
    }
    request.then(function (response) {
      if (!response || !response.ok) throw new Error('episode request failed');
      return response.json();
    }).then(function (data) {
      if (token !== switchToken) return;
      if (!isEpisodeData(data)) throw new Error('episode data invalid');
      applyEpisode(id, data);
      if (push && window.history && typeof window.history.pushState === 'function') {
        window.history.pushState({ episode: id }, '', episodePagePath(id));
      }
      announce(LOADED_TEXT + ' ' + data.generatedFor);
      if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
      if (userAction) {
        var result;
        try {
          result = audio.play();
        } catch (error) {
          onPlayRejected(error);
          return;
        }
        if (result && typeof result.then === 'function') result.then(null, onPlayRejected);
      }
    }).then(null, fail);
  }

  function closestOf(node, selector) {
    while (node && typeof node.matches === 'function') {
      if (node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function onDocumentClick(event) {
    if (!event || event.defaultPrevented) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!window.fetch || typeof window.fetch !== 'function') return;
    var target = event.target;

    var link = closestOf(target, '.log-link');
    if (link) {
      var linkId = idFromHref(link.getAttribute('href'));
      if (linkId === '') return;
      event.preventDefault();
      switchEpisode(linkId, true, true, link);
      return;
    }

    var mark = closestOf(target, '[data-episode-id]');
    if (mark) {
      var markId = mark.getAttribute('data-episode-id');
      if (!isEpisodeId(markId)) return;
      event.preventDefault();
      switchEpisode(markId, true, true, null);
      return;
    }

    if (closestOf(target, '#knob') && episodeIds.length > 0) {
      var at = episodeIds.indexOf(selectedId);
      event.preventDefault();
      switchEpisode(episodeIds[(at + 1) % episodeIds.length], true, true, null);
    }
  }

  function onPopState() {
    var id = idFromHref(window.location && window.location.pathname);
    if (id === '' || episodeIds.indexOf(id) < 0 || typeof window.fetch !== 'function') {
      try {
        window.location.reload();
      } catch (error) { /* nothing more to do */ }
      return;
    }
    switchEpisode(id, false, false, null);
  }

  function renderHeroButton() {
    if (!heroButton) return;
    var playing = !audio.paused && !audio.ended;
    heroButton.setAttribute('aria-label', playing ? PAUSE_LABEL : PLAY_LABEL);
    heroButton.textContent = playing ? HERO_PAUSE_TEXT : HERO_PLAY_TEXT;
  }

  function setupHeroButton() {
    var content = hero && hero.querySelector ? hero.querySelector('.ws-content') : null;
    if (!content) return;
    heroButton = document.createElement('button');
    heroButton.type = 'button';
    heroButton.className = 'hero-play';
    heroButton.addEventListener('click', togglePlayback);
    audio.addEventListener('play', renderHeroButton);
    audio.addEventListener('pause', renderHeroButton);
    audio.addEventListener('ended', renderHeroButton);
    content.appendChild(heroButton);
    renderHeroButton();
  }

  function setupEpisodes() {
    // The server puts the mount prefix on the audio element when the site is not at the root.
    basePath = audio.getAttribute('data-base-path') || '';
    var links = allOf('.log-link');
    for (var i = 0; i < links.length; i += 1) {
      var id = idFromHref(links[i].getAttribute('href'));
      if (id !== '') episodeIds.push(id);
      if (links[i].getAttribute('aria-current') !== null && id !== '') selectedId = id;
    }
    if (selectedId === '') selectedId = idFromHref(audio.getAttribute('src'));
    if (episodeIds.length === 0) return;
    renderSelection();
    document.addEventListener('click', onDocumentClick);
    if (typeof window.addEventListener === 'function') window.addEventListener('popstate', onPopState);
  }

  try {
    setup();
  } catch (error) {
    teardown();
  }

  try {
    setupHeroButton();
    setupEpisodes();
  } catch (error) { /* progressive enhancement: the page still works without it */ }
})();
