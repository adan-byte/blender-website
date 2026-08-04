(() => {
  const FRAME_COUNT = 240;
  const FRAME_PATH = (i) => `frames/frame_${String(i + 1).padStart(4, "0")}.webp`;
  const FRAME_SPEED = 2.0;
  const IMAGE_SCALE = 0.86;
  const BG_SAMPLE_EVERY = 18;

  // Frames 46-127 show the bag's open pouch-top at an awkward angle (reads
  // as a dark obstruction) — skipped so the scrub never lands on them,
  // rather than trimming/hiding it with any visual effect.
  const SKIP_START = 46;
  const SKIP_END = 128; // exclusive
  const EFFECTIVE_FRAME_COUNT = FRAME_COUNT - (SKIP_END - SKIP_START);
  function toDisplayFrame(effectiveIndex) {
    return effectiveIndex < SKIP_START ? effectiveIndex : effectiveIndex + (SKIP_END - SKIP_START);
  }

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const canvasWrap = document.getElementById("canvas-wrap");
  const heroSection = document.getElementById("hero");
  const heroSplit = document.getElementById("hero-split");
  const scrollContainer = document.getElementById("scroll-container");

  const frames = new Array(FRAME_COUNT);
  let currentFrame = -1;

  /* ---------- Background color sampled from each frame's own corners so the
     canvas fill matches the footage exactly and the page reads as one surface ---------- */
  const rootBg = getComputedStyle(document.documentElement).getPropertyValue("--bg-frame-fill").trim() || "#f2f3f2";
  let bgColor = rootBg;
  let lastSampledFrame = -999;
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = 4;
  sampleCanvas.height = 1;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

  function sampleBgColor(img) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return null;
    const s = Math.max(8, Math.round(Math.min(iw, ih) * 0.02));
    try {
      sampleCtx.clearRect(0, 0, 4, 1);
      sampleCtx.drawImage(img, 0, 0, s, s, 0, 0, 1, 1);
      sampleCtx.drawImage(img, iw - s, 0, s, s, 1, 0, 1, 1);
      sampleCtx.drawImage(img, 0, ih - s, s, s, 2, 0, 1, 1);
      sampleCtx.drawImage(img, iw - s, ih - s, s, s, 3, 0, 1, 1);
      const data = sampleCtx.getImageData(0, 0, 4, 1).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 4; i++) {
        r += data[i * 4];
        g += data[i * 4 + 1];
        b += data[i * 4 + 2];
      }
      return `rgb(${Math.round(r / 4)}, ${Math.round(g / 4)}, ${Math.round(b / 4)})`;
    } catch (e) {
      return null;
    }
  }

  /* ---------- Lenis smooth scroll ---------- */
  gsap.registerPlugin(ScrollTrigger);

  const lenis = new Lenis({
    duration: 1.15,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
  });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  /* ---------- Hero reveal gate: hides/disables the fixed hero+canvas+marquee
     stack while .hero-split is on screen, reveals them once scrolled past.
     Runs eagerly (not deferred behind frame preload) so fast scrollers are
     covered from the very first tick. ---------- */
  function initHeroGate() {
    if (!heroSplit) return;
    ScrollTrigger.create({
      trigger: heroSplit,
      start: "top top",
      end: "bottom top",
      onLeave: () => document.body.classList.add("hero-revealed"),
      onEnterBack: () => document.body.classList.remove("hero-revealed"),
    });
  }
  initHeroGate();

  /* ---------- Canvas sizing (relative to its own panel, not the full window) ---------- */
  function sizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvasWrap.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizeCanvas();
  window.addEventListener("resize", sizeCanvas);

  function drawFrame(index) {
    const img = frames[index];
    if (!img) return;
    const rect = canvasWrap.getBoundingClientRect();
    const cw = rect.width, ch = rect.height;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return;

    if (Math.abs(index - lastSampledFrame) >= BG_SAMPLE_EVERY) {
      const sampled = sampleBgColor(img);
      if (sampled) bgColor = sampled;
      lastSampledFrame = index;
    }

    const scale = Math.max(cw / iw, ch / ih) * IMAGE_SCALE;
    const dw = iw * scale, dh = ih * scale;
    const dx = (cw - dw) / 2, dy = (ch - dh) / 2;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  /* ---------- Two-phase preloader (no blocking loading screen) ---------- */
  function loadFrame(i) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = resolve;
      img.onerror = resolve;
      img.src = FRAME_PATH(i);
      frames[i] = img;
    });
  }

  async function preload() {
    const FIRST_BATCH = 10;
    for (let i = 0; i < FIRST_BATCH; i++) {
      await loadFrame(i);
    }
    drawFrame(0);
    currentFrame = 0;
    initScrollAnimations();

    const rest = [];
    for (let i = FIRST_BATCH; i < FRAME_COUNT; i++) rest.push(loadFrame(i));
    await Promise.all(rest);
  }

  /* ---------- Frame-to-scroll binding ---------- */
  function initFrameScrub() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const accelerated = Math.min(self.progress * FRAME_SPEED, 1);
        const effectiveIndex = Math.min(Math.floor(accelerated * EFFECTIVE_FRAME_COUNT), EFFECTIVE_FRAME_COUNT - 1);
        const index = toDisplayFrame(effectiveIndex);
        if (index !== currentFrame) {
          currentFrame = index;
          requestAnimationFrame(() => drawFrame(currentFrame));
        }
      },
    });
  }

  /* ---------- Hero fade + canvas glow-reveal ---------- */
  function initHeroTransition() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        const heroOpacity = Math.max(0, 1 - p * 15);
        heroSection.style.opacity = heroOpacity;
        heroSection.style.pointerEvents = heroOpacity > 0.02 ? "auto" : "none";

        // Plain cross-fade — no mask/wipe geometry, so there's never a hard
        // edge cutting across the canvas content, just a soft glow-in.
        const revealProgress = Math.min(1, Math.max(0, (p - 0.01) / 0.06));
        canvasWrap.style.opacity = revealProgress;
      },
    });
  }

  /* ---------- Marquee ---------- */
  function initMarquee() {
    const wrap = document.getElementById("marquee-1");
    const text = wrap.querySelector(".marquee-text");
    const speed = parseFloat(wrap.dataset.scrollSpeed) || -18;

    gsap.to(text, {
      xPercent: speed,
      ease: "none",
      scrollTrigger: {
        trigger: scrollContainer,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
      },
    });

    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        let opacity = 0;
        if (p >= 0.1 && p < 0.16) opacity = (p - 0.1) / 0.06;
        else if (p >= 0.16 && p < 0.8) opacity = 1;
        else if (p >= 0.8 && p < 0.9) opacity = 1 - (p - 0.8) / 0.1;
        wrap.style.opacity = (opacity * 0.05).toFixed(3);
      },
    });
  }

  /* ---------- Section positioning (midpoint of enter/leave, centered in viewport) ---------- */
  function positionSections() {
    const containerHeight = scrollContainer.offsetHeight;
    const vh = window.innerHeight;
    document.querySelectorAll(".scroll-section").forEach((section) => {
      const enter = parseFloat(section.dataset.enter) / 100;
      const leave = parseFloat(section.dataset.leave) / 100;
      const mid = (enter + leave) / 2;
      const persist = section.dataset.persist === "true";
      // Viewport-corrected centering: the section's center lands in the
      // viewport's vertical center exactly when scroll progress reaches its
      // midpoint (progress maps to scrollY = mid * (containerHeight - vh)).
      // Persisted sections (the final CTA) are the exception: they're meant to
      // settle near the very end of the scroll and stay put through the
      // footer, so they anchor off raw container height instead — the
      // viewport correction would pull a late-midpoint section upward, right
      // under the fixed header, at the point it needs to be resting lowest.
      const topPx = persist ? mid * containerHeight : mid * (containerHeight - vh) + vh / 2;
      section.style.top = `${topPx}px`;
    });
  }

  /* ---------- Section entrance animation system ---------- */
  const ANIMATIONS = {
    "fade-up": (children) => ({ y: 50, opacity: 0, stagger: 0.12, duration: 0.9, ease: "power3.out" }),
    "slide-left": (children) => ({ x: -80, opacity: 0, stagger: 0.14, duration: 0.9, ease: "power3.out" }),
    "slide-right": (children) => ({ x: 80, opacity: 0, stagger: 0.14, duration: 0.9, ease: "power3.out" }),
    "scale-up": (children) => ({ scale: 0.85, opacity: 0, stagger: 0.12, duration: 1.0, ease: "power2.out" }),
    "rotate-in": (children) => ({ y: 40, rotation: 3, opacity: 0, stagger: 0.1, duration: 0.9, ease: "power3.out" }),
    "stagger-up": (children) => ({ y: 60, opacity: 0, stagger: 0.15, duration: 0.8, ease: "power3.out" }),
    "clip-reveal": (children) => ({ clipPath: "inset(100% 0 0 0)", opacity: 0, stagger: 0.15, duration: 1.2, ease: "power4.inOut" }),
  };

  function setupSectionAnimation(section) {
    const type = section.dataset.animation;
    const persist = section.dataset.persist === "true";
    const enter = parseFloat(section.dataset.enter) / 100;
    const leave = parseFloat(section.dataset.leave) / 100;
    const children = section.querySelectorAll(
      ".section-label, .section-heading, .section-body, .cta-actions, .stat, .stats-grid > .stat"
    );

    const vars = ANIMATIONS[type] ? ANIMATIONS[type](children) : ANIMATIONS["fade-up"](children);
    const tl = gsap.timeline({ paused: true });
    tl.from(children, vars);

    let entered = false;

    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        if (p >= enter && (p < leave || persist)) {
          if (!entered) {
            entered = true;
            tl.play();
          }
        } else if (p < enter) {
          if (entered && !persist) {
            entered = false;
            tl.reverse();
          }
        } else if (p >= leave && !persist) {
          if (entered) {
            entered = false;
            tl.reverse();
          }
        }
      },
    });
  }

  /* ---------- Counter animations ---------- */
  function initCounters() {
    document.querySelectorAll(".stat-number").forEach((el) => {
      const target = parseFloat(el.dataset.value);
      const decimals = parseInt(el.dataset.decimals || "0", 10);
      gsap.fromTo(
        el,
        { textContent: 0 },
        {
          textContent: target,
          duration: 2,
          ease: "power1.out",
          snap: { textContent: decimals === 0 ? 1 : 0.01 },
          scrollTrigger: {
            trigger: el.closest(".scroll-section"),
            start: "top 80%",
            toggleActions: "play none none reverse",
          },
        }
      );
    });
  }

  /* ---------- Footer reveal ---------- */
  function initFooterReveal() {
    const footer = document.querySelector(".site-footer");
    if (!footer) return;
    gsap.from([footer.querySelector(".footer-inner"), footer.querySelector(".footer-bottom")], {
      y: 36,
      opacity: 0,
      stagger: 0.15,
      duration: 0.9,
      ease: "power3.out",
      scrollTrigger: { trigger: footer, start: "top 88%", toggleActions: "play none none reverse" },
    });
  }

  /* ---------- Init ---------- */
  function initScrollAnimations() {
    positionSections();
    initFrameScrub();
    initHeroTransition();
    initMarquee();
    initCounters();
    initFooterReveal();
    document.querySelectorAll(".scroll-section").forEach(setupSectionAnimation);
    ScrollTrigger.refresh();
  }

  window.addEventListener("resize", () => {
    positionSections();
    ScrollTrigger.refresh();
  });

  /* ---------- Resync ScrollTrigger if fonts/images settle after the first
     refresh, so .hero-split's rendered height can't silently desync the
     scrollContainer-keyed triggers below it ---------- */
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener("load", () => ScrollTrigger.refresh());

  preload();
})();
