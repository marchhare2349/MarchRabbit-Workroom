(function (global) {
  'use strict';

  const MOODS = Object.freeze(['welcome', 'thinking', 'reading', 'happy', 'confused', 'sleepy']);
  const LABELS = Object.freeze({
    welcome: '반갑게 인사하는 3월토끼',
    thinking: '곰곰이 생각하는 3월토끼',
    reading: '책을 읽는 3월토끼',
    happy: '기뻐하는 3월토끼',
    confused: '조금 난처한 표정의 3월토끼',
    sleepy: '졸린 눈으로 쉬는 3월토끼'
  });
  const REACTION_MS = Object.freeze({
    welcome: 780, thinking: 850, reading: 820,
    happy: 760, confused: 720, sleepy: 1100
  });
  const instances = new WeakMap();
  const scriptURL = document.currentScript && document.currentScript.src;
  const assetBase = new URL('.', scriptURL || document.baseURI);
  let blinkAssetPromise;

  function preloadBlinkSheet() {
    if (!blinkAssetPromise) {
      blinkAssetPromise = new Promise(function (resolve) {
        const image = new Image();
        image.onload = function () { resolve(true); };
        image.onerror = function () { resolve(false); };
        image.src = new URL('assets/mascot-blink.png', assetBase).href;
        if (image.complete && image.naturalWidth > 0) resolve(true);
      });
    }
    return blinkAssetPromise;
  }

  function normaliseMood(value) {
    return MOODS.includes(value) ? value : 'welcome';
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  /**
   * Mount into an otherwise empty visual container, including a span in a button.
   * Repeated mounts reuse the same controller; no extra buttons or tab stops are added.
   * All controller methods remain safe after destroy().
   */
  function mount(element, options) {
    if (!element || element.nodeType !== 1 || !element.classList) {
      throw new TypeError('RabbitMascot.mount requires a DOM element.');
    }
    options = options || {};
    const existing = instances.get(element);
    if (existing) {
      existing.configure(options);
      return existing.controller;
    }

    const ownerDocument = element.ownerDocument;
    const ownerWindow = ownerDocument.defaultView || global;
    const query = ownerWindow.matchMedia
      ? ownerWindow.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const savedAttributes = new Map();
    ['role', 'aria-label', 'data-mood', 'data-motion', 'data-active',
      'data-blinking', 'data-reaction', 'data-interactive', 'data-reduced-motion'
    ].forEach(function (name) {
      savedAttributes.set(name, element.getAttribute(name));
    });
    const hadClass = element.classList.contains('rabbit-mascot');
    const visual = ownerDocument.createElement('span');
    const sprite = ownerDocument.createElement('span');
    const open = ownerDocument.createElement('span');
    const blinkLayer = ownerDocument.createElement('span');
    visual.className = 'rabbit-visual';
    visual.setAttribute('aria-hidden', 'true');
    sprite.className = 'rabbit-sprite';
    open.className = 'rabbit-open';
    blinkLayer.className = 'rabbit-blink';
    sprite.append(open, blinkLayer);
    visual.append(sprite);
    element.append(visual);
    element.classList.add('rabbit-mascot');
    element.setAttribute('role', 'img');

    let mood = normaliseMood(options.mood);
    let motionRequested = options.animated !== false;
    let interactive = options.interactive !== false;
    let reducedMotion = Boolean(query && query.matches);
    let inViewport = true;
    let destroyed = false;
    let initialised = false;
    let blinkReady = false;
    let observer = null;
    const timers = { next: null, close: null, double: null, reaction: null };

    function clearTimer(name) {
      if (timers[name] !== null) {
        ownerWindow.clearTimeout(timers[name]);
        timers[name] = null;
      }
    }

    function later(name, callback, delay) {
      clearTimer(name);
      timers[name] = ownerWindow.setTimeout(function () {
        timers[name] = null;
        if (!destroyed) callback();
      }, delay);
    }

    function isActive() {
      return !destroyed && motionRequested && !reducedMotion && inViewport
        && ownerDocument.visibilityState !== 'hidden';
    }

    function resetBlink() {
      clearTimer('next');
      clearTimer('close');
      clearTimer('double');
      element.dataset.blinking = 'false';
    }

    function pause() {
      resetBlink();
      clearTimer('reaction');
      element.removeAttribute('data-reaction');
    }

    function scheduleNextBlink() {
      clearTimer('next');
      if (!isActive() || !blinkReady || mood === 'happy') return;
      later('next', function () { performBlink(true); }, randomBetween(3000, 6000));
    }

    function performBlink(allowDouble) {
      if (!isActive() || !blinkReady || mood === 'happy') return;
      resetBlink();
      element.dataset.blinking = 'true';
      const duration = mood === 'sleepy'
        ? randomBetween(340, 520)
        : randomBetween(115, 160);
      later('close', function () {
        element.dataset.blinking = 'false';
        if (!isActive()) return;
        if (allowDouble && mood !== 'sleepy' && Math.random() < 0.18) {
          later('double', function () { performBlink(false); }, randomBetween(150, 220));
        } else {
          scheduleNextBlink();
        }
      }, duration);
    }

    function syncActivity() {
      if (destroyed) return;
      element.dataset.motion = motionRequested && !reducedMotion ? 'on' : 'off';
      element.dataset.reducedMotion = String(reducedMotion);
      element.dataset.active = String(isActive());
      if (!isActive()) {
        pause();
      } else if (timers.next === null && timers.close === null && timers.double === null) {
        scheduleNextBlink();
      }
    }

    function reaction() {
      if (!isActive()) return;
      clearTimer('reaction');
      element.removeAttribute('data-reaction');
      // Restart only the small one-shot gesture, leaving the slow body loop intact.
      void sprite.offsetWidth;
      element.dataset.reaction = mood;
      later('reaction', function () {
        element.removeAttribute('data-reaction');
      }, REACTION_MS[mood]);
    }

    function setMood(nextMood) {
      if (destroyed) return controller;
      const next = normaliseMood(nextMood);
      if (initialised && next === mood && element.dataset.mood === next) return controller;
      pause();
      initialised = true;
      mood = next;
      element.dataset.mood = mood;
      element.setAttribute('aria-label', LABELS[mood]);
      syncActivity();
      if (mood === 'happy' || mood === 'confused') reaction();
      return controller;
    }

    function setMotion(enabled) {
      if (destroyed) return controller;
      motionRequested = Boolean(enabled);
      syncActivity();
      return controller;
    }

    function onClick(event) {
      if (interactive && !event.defaultPrevented) controller.react();
    }

    function onVisibilityChange() { syncActivity(); }
    function onMotionPreference(event) {
      reducedMotion = event.matches;
      syncActivity();
    }

    function configure(nextOptions) {
      if (destroyed) return;
      if (Object.prototype.hasOwnProperty.call(nextOptions, 'interactive')) {
        interactive = nextOptions.interactive !== false;
        element.dataset.interactive = String(interactive);
      }
      if (Object.prototype.hasOwnProperty.call(nextOptions, 'animated')) {
        setMotion(nextOptions.animated !== false);
      }
      if (Object.prototype.hasOwnProperty.call(nextOptions, 'mood')) {
        setMood(nextOptions.mood);
      }
    }

    const controller = Object.freeze({
      setMood: setMood,
      setMotion: setMotion,
      blink: function () {
        if (!destroyed) performBlink(false);
        return controller;
      },
      react: function () {
        if (!destroyed) {
          reaction();
          performBlink(false);
        }
        return controller;
      },
      destroy: function () {
        if (destroyed) return;
        pause();
        destroyed = true;
        if (observer) observer.disconnect();
        ownerDocument.removeEventListener('visibilitychange', onVisibilityChange);
        element.removeEventListener('click', onClick);
        if (query) {
          if (query.removeEventListener) query.removeEventListener('change', onMotionPreference);
          else if (query.removeListener) query.removeListener(onMotionPreference);
        }
        visual.remove();
        if (!hadClass) element.classList.remove('rabbit-mascot');
        savedAttributes.forEach(function (value, name) {
          if (value === null) element.removeAttribute(name);
          else element.setAttribute(name, value);
        });
        instances.delete(element);
      }
    });

    instances.set(element, { controller: controller, configure: configure });
    element.dataset.interactive = String(interactive);
    element.dataset.blinking = 'false';
    element.addEventListener('click', onClick);
    ownerDocument.addEventListener('visibilitychange', onVisibilityChange);
    if (query) {
      if (query.addEventListener) query.addEventListener('change', onMotionPreference);
      else if (query.addListener) query.addListener(onMotionPreference);
    }
    if (ownerWindow.IntersectionObserver) {
      observer = new ownerWindow.IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.target === element) {
            inViewport = entry.isIntersecting;
            syncActivity();
          }
        });
      }, { threshold: 0 });
      observer.observe(element);
    }
    setMood(mood);
    preloadBlinkSheet().then(function (loaded) {
      if (destroyed) return;
      blinkReady = loaded;
      syncActivity();
    });
    return controller;
  }

  global.RabbitMascot = Object.freeze({ mount: mount, moods: MOODS });
})(globalThis);
