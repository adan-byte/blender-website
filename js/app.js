(() => {
  const FRAME_COUNT = 240;
  const FRAME_PATH = (i) => `frames/frame_${String(i + 1).padStart(4, "0")}.webp`;
  const FRAME_SPEED = 2.0;
  const IMAGE_SCALE = 0.86;
  const BG_FILL = "#f4f5f5";

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const canvasWrap = document.getElementById("canvas-wrap");
  const heroSection = document.getElementById("hero");
  const scrollContainer = document.getElementById("scroll-container");

  const frames = new Array(FRAME_COUNT);
  let currentFrame = -1;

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
    const scale = Math.max(cw / iw, ch / ih) * IMAGE_SCALE;
    const dw = iw * scale, dh = ih * scale;
    const dx = (cw - dw) / 2, dy = (ch - dh) / 2;
    ctx.fillStyle = BG_FILL;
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
        const index = Math.min(Math.floor(accelerated * FRAME_COUNT), FRAME_COUNT - 1);
        if (index !== currentFrame) {
          currentFrame = index;
          requestAnimationFrame(() => drawFrame(currentFrame));
        }
      },
    });
  }

  /* ---------- Hero fade + circle-wipe canvas reveal ---------- */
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

        const wipeProgress = Math.min(1, Math.max(0, (p - 0.01) / 0.06));
        const radius = wipeProgress * 75;
        const featherStart = Math.max(0, radius - 10);
        const mask = `radial-gradient(circle at 50% 50%, black ${featherStart}%, transparent ${radius}%)`;
        canvasWrap.style.maskImage = mask;
        canvasWrap.style.webkitMaskImage = mask;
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

  /* ---------- Section positioning (midpoint of enter/leave) ---------- */
  function positionSections() {
    document.querySelectorAll(".scroll-section").forEach((section) => {
      const enter = parseFloat(section.dataset.enter);
      const leave = parseFloat(section.dataset.leave);
      section.style.top = `${(enter + leave) / 2}%`;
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

  /* ---------- Init ---------- */
  function initScrollAnimations() {
    positionSections();
    initFrameScrub();
    initHeroTransition();
    initMarquee();
    initCounters();
    document.querySelectorAll(".scroll-section").forEach(setupSectionAnimation);
    ScrollTrigger.refresh();
  }

  window.addEventListener("resize", () => {
    positionSections();
    ScrollTrigger.refresh();
  });

  preload();
})();
