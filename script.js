/* ============================================
   FLYBY POWER - Interactive JavaScript
   ============================================ */

function initInteractive() {
  // Mobile Marquee Loop Cloning (Must run before Lucide and Counter observations)
  if (typeof document !== 'undefined') {
    const tracks = document.querySelectorAll('.mobile-marquee-track');
    tracks.forEach(track => {
      if (track.querySelector('.marquee-clone')) return;
      const children = Array.from(track.children);
      children.forEach(child => {
        const clone = child.cloneNode(true);
        clone.classList.add('marquee-clone');
        track.appendChild(clone);
      });
    });
  }

  // Initialize Lucide icons
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }

  // Hint the browser to decode images off the main thread without changing
  // layout (native lazy loading is kept for below-the-fold artwork).
  document.querySelectorAll('img').forEach((img) => {
    if (!img.decoding) img.decoding = 'async';
  });

  // Warm lazy images shortly before they reach the viewport so their decode
  // never lands on the same frame as a scroll/compositor update.
  if ('IntersectionObserver' in window) {
    const decodeObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const img = entry.target;
        if (img.decode) img.decode().catch(() => {});
      });
    }, { rootMargin: '1400px 0px' });

    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      decodeObserver.observe(img);
    });
  }

  // Page loader (revealed only after frame preloading finishes)
  const pageLoader = document.getElementById('pageLoader');

  // Initialize Lenis Smooth Scroll (skipped when reduced motion is requested)
  const reduceMotionForScroll = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lenis = null;
  if (typeof Lenis !== 'undefined' && !reduceMotionForScroll) {
    lenis = new Lenis({
      duration: 1.15, // Responsive glide: smooth but never laggy
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.6
    });

    if (typeof gsap !== 'undefined') {
      gsap.ticker.add((time) => {
        lenis.raf(time * 1000);
      });
      gsap.ticker.lagSmoothing(0);
    } else {
      function raf(time) {
        lenis.raf(time);
        requestAnimationFrame(raf);
      }
      requestAnimationFrame(raf);
    }

    // Sync Lenis with GSAP ScrollTrigger
    if (typeof ScrollTrigger !== 'undefined') {
      lenis.on('scroll', ScrollTrigger.update);
    }
  }

  // ============================================
  // NAVIGATION
  // ============================================
  const navbar = document.getElementById('navbar');
  const navLinks = document.getElementById('navLinks');
  const navHamburger = document.getElementById('navHamburger');
  const navOverlay = document.getElementById('navOverlay');
  const allNavLinks = document.querySelectorAll('.nav-links a');
  const sections = document.querySelectorAll('section[id]');

  // ============================================
  // SHARED SCROLL PIPELINE
  // A single passive listener + one rAF pass per
  // frame keeps nav, reveals and buttons in sync
  // without layout thrash.
  // ============================================
  const scrollTasks = [];
  let scrollFrameQueued = false;
  let sectionData = [];

  function runScrollTasks() {
    scrollFrameQueued = false;
    for (let i = 0; i < scrollTasks.length; i++) {
      scrollTasks[i]();
    }
  }

  function onScrollTask(fn) {
    scrollTasks.push(fn);
  }

  window.addEventListener('scroll', () => {
    if (scrollFrameQueued) return;
    scrollFrameQueued = true;
    window.requestAnimationFrame(runScrollTasks);
  }, { passive: true });

  // Sections whose dark backdrop lives on a child element (image/overlay)
  const darkSectionIds = new Set(['home', 'about', 'solar-bridge', 'cta']);

  function colorLuminance(parts) {
    return (0.299 * parseFloat(parts[0]) + 0.587 * parseFloat(parts[1]) + 0.114 * parseFloat(parts[2])) / 255;
  }

  function readSectionDark(el) {
    if (darkSectionIds.has(el.id)) return true;
    if (el.classList.contains('section-light') ||
        el.classList.contains('section-white') ||
        el.classList.contains('section-grey') ||
        el.classList.contains('ev-showcase')) {
      return false;
    }
    if (el.classList.contains('section-dark') ||
        el.classList.contains('why-choose-section') ||
        el.classList.contains('dark-bg')) {
      return true;
    }

    const styles = window.getComputedStyle(el);
    const bg = styles.backgroundColor.match(/[\d.]+/g);

    // Opaque background colour wins
    if (bg && bg.length >= 3 && (bg.length < 4 || parseFloat(bg[3]) > 0.5)) {
      return colorLuminance(bg) < 0.5;
    }

    // Otherwise fall back to the first colour of a background gradient
    const gradient = styles.backgroundImage.match(/rgba?\([^)]+\)/);
    if (gradient) {
      const parts = gradient[0].match(/[\d.]+/g);
      if (parts && parts.length >= 3) return colorLuminance(parts) < 0.5;
    }

    // Unknown/transparent sections sit on the light page background
    return false;
  }

  function cacheSectionData() {
    sectionData = Array.from(sections).map(section => ({
      id: section.getAttribute('id'),
      top: section.offsetTop,
      height: section.offsetHeight,
      dark: readSectionDark(section)
    }));
  }

  let lastNavScrolled = null;
  let lastNavDark = null;
  let lastActiveHref = '';

  function updateNavbarState() {
    const scrollY = window.scrollY;

    if ((scrollY > 50) !== lastNavScrolled) {
      lastNavScrolled = scrollY > 50;
      navbar.classList.toggle('scrolled', lastNavScrolled);
    }

    let active = null;
    for (let i = 0; i < sectionData.length; i++) {
      const data = sectionData[i];
      if (scrollY >= data.top - 80 && scrollY < data.top + data.height - 80) {
        active = data;
      }
    }

    const isDark = active ? active.dark : true;
    if (isDark !== lastNavDark) {
      lastNavDark = isDark;
      navbar.classList.toggle('nav-bg-dark', isDark);
      navbar.classList.toggle('nav-bg-light', !isDark);
    }

    const activeHref = active ? `#${active.id}` : '';
    if (activeHref !== lastActiveHref) {
      lastActiveHref = activeHref;
      allNavLinks.forEach(link => {
        link.classList.toggle('active', link.getAttribute('href') === activeHref);
      });
    }
  }

  onScrollTask(updateNavbarState);
  cacheSectionData();
  updateNavbarState();

  function refreshSectionData() {
    cacheSectionData();
    runScrollTasks();
  }

  window.addEventListener('resize', refreshSectionData, { passive: true });
  window.addEventListener('load', refreshSectionData);
  setTimeout(refreshSectionData, 500);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refreshSectionData);
  }

  // Images and fonts settle after load; keep section offsets accurate so the
  // nav never reads a stale (wrong-colour) section.
  if ('ResizeObserver' in window) {
    let lastDocHeight = document.documentElement.scrollHeight;
    new ResizeObserver(() => {
      const h = document.documentElement.scrollHeight;
      if (Math.abs(h - lastDocHeight) < 4) return;
      lastDocHeight = h;
      refreshSectionData();
    }).observe(document.body);
  }

  // Mobile menu toggle
  navHamburger.addEventListener('click', () => {
    navHamburger.classList.toggle('active');
    navLinks.classList.toggle('active');
    navOverlay.classList.toggle('active');
    document.body.style.overflow = navLinks.classList.contains('active') ? 'hidden' : '';
  });

  navOverlay.addEventListener('click', () => {
    navHamburger.classList.remove('active');
    navLinks.classList.remove('active');
    navOverlay.classList.remove('active');
    document.body.style.overflow = '';
  });

  // Close mobile menu on link click
  allNavLinks.forEach(link => {
    link.addEventListener('click', () => {
      navHamburger.classList.remove('active');
      navLinks.classList.remove('active');
      navOverlay.classList.remove('active');
      document.body.style.overflow = '';
    });
  });

  // ============================================
  // SCROLL REVEAL ANIMATIONS
  // ============================================
  const revealElements = document.querySelectorAll('.reveal, .reveal-left, .reveal-right, .reveal-scale');

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
  });

  revealElements.forEach(el => {
    revealObserver.observe(el);
  });

  // ============================================
  // COUNTER ANIMATION
  // ============================================
  const counters = document.querySelectorAll('.counter');
  let countersAnimated = new Set();

  const counterObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting && !countersAnimated.has(entry.target)) {
        countersAnimated.add(entry.target);
        animateCounter(entry.target);
      }
    });
  }, {
    threshold: 0.5
  });

  counters.forEach(counter => {
    counterObserver.observe(counter);
  });

  function animateCounter(element) {
    const target = parseInt(element.getAttribute('data-target'));
    const duration = 2000;
    const startTime = performance.now();
    const startValue = 0;

    function update(currentTime) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Ease out cubic
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startValue + (target - startValue) * easeOut);

      element.textContent = current.toLocaleString() + (target >= 90 && target <= 100 ? '%' : '+');

      if (progress < 1) {
        requestAnimationFrame(update);
      }
    }

    requestAnimationFrame(update);
  }



  // ============================================
  // SOLAR SAVINGS CALCULATOR
  // ============================================
  const billRange = document.getElementById('billRange');
  const sunRange = document.getElementById('sunRange');
  const sizeRange = document.getElementById('sizeRange');

  const billVal = document.getElementById('billVal');
  const sunVal = document.getElementById('sunVal');
  const sizeVal = document.getElementById('sizeVal');

  const annualSavingsVal = document.getElementById('annualSavingsVal');
  const paybackVal = document.getElementById('paybackVal');
  const irrVal = document.getElementById('irrVal');

  function updateCalculator() {
    if (!billRange || !sunRange || !sizeRange) return;

    const B = parseFloat(billRange.value);
    const Sh = parseFloat(sunRange.value);
    const Psize = parseFloat(sizeRange.value);

    // Update displays
    if (billVal) billVal.textContent = `$${B}`;
    if (sunVal) sunVal.textContent = `${Sh} hrs`;
    if (sizeVal) sizeVal.textContent = `${Psize} kW`;

    // Calculations
    const annualUsage = (B * 12) / 0.15; // kWh/year
    const annualGen = Psize * Sh * 365; // kWh/year
    const coverage = Math.min(1.0, annualGen / annualUsage);

    // Annual Savings
    const annualSavings = B * 12 * coverage * 0.843;

    // System cost
    const systemCost = Psize * 1970;

    // Payback period
    const payback = annualSavings > 0 ? (systemCost / annualSavings) : 0;

    // Calculate Project IRR over 25 years (numerical binary search)
    let irr = 0;
    if (systemCost > 0 && annualSavings > 0) {
      let low = -0.99;
      let high = 2.0;
      const tolerance = 0.0001;
      const maxIterations = 100;
      for (let i = 0; i < maxIterations; i++) {
        let mid = (low + high) / 2;
        let npv = -systemCost;
        for (let t = 1; t <= 25; t++) {
          npv += annualSavings / Math.pow(1 + mid, t);
        }
        if (Math.abs(npv) < tolerance) {
          irr = mid;
          break;
        }
        if (npv > 0) {
          low = mid;
        } else {
          high = mid;
        }
      }
      irr = (low + high) / 2;
    }
    const irrPercent = irr * 100;

    // Format results
    if (annualSavingsVal) {
      annualSavingsVal.textContent = `$${Math.round(annualSavings).toLocaleString()}`;
    }
    if (paybackVal) {
      paybackVal.textContent = `${payback.toFixed(1)} Years`;
    }
    if (irrVal) {
      irrVal.textContent = `${irrPercent.toFixed(1)}%`;
    }
  }

  if (billRange) {
    billRange.addEventListener('input', updateCalculator);
    sunRange.addEventListener('input', updateCalculator);
    sizeRange.addEventListener('input', updateCalculator);
    updateCalculator(); // Initialize values
  }



  // ============================================
  // FAQ ACCORDION
  // ============================================
  const faqItems = document.querySelectorAll('.faq-item');

  faqItems.forEach(item => {
    const question = item.querySelector('.faq-question');

    question.addEventListener('click', () => {
      const isActive = item.classList.contains('active');

      // Close all items
      faqItems.forEach(i => i.classList.remove('active'));

      // Toggle clicked item
      if (!isActive) {
        item.classList.add('active');
      }
    });
  });

  // ============================================
  // CONTACT FORM
  // ============================================
  const contactForm = document.getElementById('contactForm');

  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const submitBtn = contactForm.querySelector('.form-submit');
      const originalText = submitBtn.textContent;

      // Simulate form submission
      submitBtn.textContent = 'Sending...';
      submitBtn.style.opacity = '0.7';
      submitBtn.disabled = true;

      setTimeout(() => {
        submitBtn.textContent = '✓ Message Sent!';
        submitBtn.style.background = '#2e7d32';
        submitBtn.style.opacity = '1';

        // Reset form
        setTimeout(() => {
          contactForm.reset();
          submitBtn.textContent = originalText;
          submitBtn.style.background = '';
          submitBtn.disabled = false;
        }, 3000);
      }, 1500);
    });
  }

  // ============================================
  // BACK TO TOP BUTTON
  // ============================================
  const backToTop = document.getElementById('backToTop');

  let backToTopVisible = false;
  onScrollTask(() => {
    const show = window.scrollY > 600;
    if (show !== backToTopVisible) {
      backToTopVisible = show;
      backToTop.classList.toggle('visible', show);
    }
  });

  backToTop.addEventListener('click', () => {
    if (lenis) {
      lenis.scrollTo(0, { duration: 1.1 });
    } else {
      window.scrollTo({ top: 0, behavior: reduceMotionForScroll ? 'auto' : 'smooth' });
    }
  });

  // ============================================
  // SMOOTH SCROLL FOR ANCHOR LINKS
  // ============================================
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      e.preventDefault();
      const target = document.querySelector(this.getAttribute('href'));
      if (target) {
        if (lenis) {
          lenis.scrollTo(target, { offset: -80, duration: 1.1 });
        } else {
          const offsetTop = target.offsetTop - 80; // Account for fixed navbar
          window.scrollTo({
            top: offsetTop,
            behavior: reduceMotionForScroll ? 'auto' : 'smooth'
          });
        }
      }
    });
  });

  // ============================================
  // HERO SCROLL-DRIVEN VIDEO + GSAP TIMELINE
  // ============================================
  const heroBg = document.getElementById('heroBg');
  const heroImage = document.getElementById('heroImage');
  const heroCanvas = document.getElementById('heroCanvas');
  const heroCtx = heroCanvas ? heroCanvas.getContext('2d') : null;
  const heroOverlay = document.getElementById('heroOverlay');
  const heroSunGlow = document.getElementById('heroSunGlow');
  const heroPanelGlow = document.getElementById('heroPanelGlow');
  const heroParticles = document.getElementById('heroParticles');
  const heroEnergyLines = document.getElementById('heroEnergyLines');
  const heroScrollIndicator = document.getElementById('heroScrollIndicator');
  const heroScrollWrapper = document.getElementById('heroScrollWrapper');
  const heroSection = document.getElementById('home');
  const heroEyebrow = document.getElementById('heroEyebrow');
  const heroHeading = document.getElementById('heroHeading');
  const heroSubtitle = document.getElementById('heroSubtitle');
  const heroBtnPrimary = document.getElementById('heroBtnPrimary');
  const heroBtnSecondary = document.getElementById('heroBtnSecondary');

  // --- Reduced motion check ---
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --- Buttery Smooth Lerp Ticker variables ---
  let smoothProgress = 0;
  let targetProgress = 0;
  let lastRenderedProgress = -1;
  // --- Canvas Image Sequence Scrubbing ---
  let isReady = false;

  if (heroImage && heroCanvas) heroImage.style.display = 'none';

  const isMobile = window.innerWidth < 768;
  const frameDir = isMobile ? 'images/hero-frames-mobile' : 'images/hero-frames';
  const imgW = isMobile ? 720 : 1280;
  const imgH = isMobile ? 1280 : 720;

  const frameCount = 600;
  const frames = new Array(frameCount + 1).fill(null);

  // Preload frame 1 immediately to unlock the UI
  const firstFrame = new Image();
  firstFrame.src = `${frameDir}/frame-0001.webp`;
  frames[1] = firstFrame;
  firstFrame.onload = () => {
    isReady = true;
    resizeCanvas();
    if (heroCanvas) heroCanvas.classList.add('ready');
    if (pageLoader) {
      setTimeout(() => {
        pageLoader.classList.add('loaded');
        if (typeof gsap !== 'undefined') {
          // Entrance animations for the redesigned capsule navbar links and CTA
          const navTL = gsap.timeline({ delay: 0.2 });
          navTL.fromTo('.nav-links a:not(.nav-cta)', 
            { opacity: 0, y: -10 }, 
            { opacity: 1, y: 0, duration: 0.5, stagger: 0.08, ease: 'power2.out' }
          )
          .fromTo('.nav-cta', 
            { opacity: 0, scale: 0.95 }, 
            { opacity: 1, scale: 1, duration: 0.5, ease: 'power2.out' }, 
            '-=0.3'
          );
        }
      }, 300);
    }
    loadChunks();
  };
  firstFrame.onerror = () => { loadChunks(); };

  // Helper to generate progressive preloading indices
  function getProgressiveIndices() {
    const indices = [];
    const visited = new Set();
    visited.add(1);

    function addStep(step, start) {
      for (let i = start; i <= frameCount; i += step) {
        if (!visited.has(i)) {
          indices.push(i);
          visited.add(i);
        }
      }
    }

    addStep(20, 20); // Batch 1: Every 20th frame (coarse timeline anchors)
    addStep(20, 10); // Batch 2: Every 10th frame (medium anchors)
    addStep(10, 5);  // Batch 3: Every 5th frame
    addStep(2, 2);   // Batch 4: Every 2nd frame (even frames)
    addStep(1, 3);   // Batch 5: The remaining odd frames

    return indices;
  }

  // Load remaining frames in small, idle-scheduled batches so decoding never
  // competes with scrolling or entrance animations.
  function loadChunks() {
    const queue = getProgressiveIndices();
    let queueIndex = 0;

    function scheduleBatch(fn) {
      // Never burn CPU decoding the hero sequence while the visitor is
      // reading the rest of the page (or the tab is hidden). Resume the
      // queue as soon as they come back toward the hero.
      if (document.hidden) {
        setTimeout(fn, 500);
      } else if (window.scrollY > heroRange + 400) {
        setTimeout(fn, 1200);
      } else if ('requestIdleCallback' in window) {
        window.requestIdleCallback(fn, { timeout: 300 });
      } else {
        setTimeout(fn, 60);
      }
    }

    function loadBatch() {
      if (queueIndex >= queue.length) return;
      // While away from the hero only one lightweight probe runs, so the
      // queue restarts quickly when the user returns.
      const away = window.scrollY > heroRange + 400;
      const batchSize = away ? 0 : 10;
      let batchPromises = [];
      for (let i = 0; i < batchSize && queueIndex < queue.length; i++) {
        const frameIdx = queue[queueIndex];
        queueIndex++;
        batchPromises.push(new Promise((resolve) => {
          const img = new Image();
          frames[frameIdx] = img;
          img.decoding = 'async';
          img.src = `${frameDir}/frame-${frameIdx.toString().padStart(4, '0')}.webp`;
          img.onload = () => {
            if (isReady && window.scrollY < heroRange) renderFrame();
            resolve();
          };
          img.onerror = resolve;
        }));
      }
      if (away) {
        scheduleBatch(loadBatch);
        return;
      }
      Promise.all(batchPromises).then(() => {
        scheduleBatch(loadBatch);
      });
    }
    loadBatch();
  }

  // Keep the canvas work scoped to the hero's scroll region.
  let heroRange = window.innerHeight * 13;

  function measureHeroRange() {
    heroRange = heroScrollWrapper
      ? heroScrollWrapper.offsetHeight + window.innerHeight
      : window.innerHeight * 13;
  }

  measureHeroRange();

  function resizeCanvas() {
    if (!heroCanvas) return;
    heroCanvas.width = window.innerWidth;
    heroCanvas.height = window.innerHeight;
    measureHeroRange();
    renderFrame();
  }

  window.addEventListener('resize', resizeCanvas, { passive: true });

  // Safety fallback
  setTimeout(() => {
    if (!isReady) {
      isReady = true;
      resizeCanvas();
      if (heroCanvas) heroCanvas.classList.add('ready');
      if (pageLoader) pageLoader.classList.add('loaded');
    }
  }, 4000);

  function renderFrame() {
    if (!heroCtx || !isReady) return;

    // Map progress (0 to 1) to frame index (1 to 600)
    let frameIndex = Math.floor(smoothProgress * (frameCount - 1)) + 1;
    frameIndex = Math.max(1, Math.min(frameCount, frameIndex));

    let imgToDraw = frames[frameIndex];

    // If the exact frame isn't completely loaded yet, fallback to the nearest completely loaded frame (bidirectional search)
    if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) {
      let dist = 1;
      while (dist < frameCount) {
        const prevIdx = frameIndex - dist;
        if (prevIdx >= 1 && frames[prevIdx] && frames[prevIdx].complete && frames[prevIdx].naturalWidth > 0) {
          imgToDraw = frames[prevIdx];
          break;
        }
        const nextIdx = frameIndex + dist;
        if (nextIdx <= frameCount && frames[nextIdx] && frames[nextIdx].complete && frames[nextIdx].naturalWidth > 0) {
          imgToDraw = frames[nextIdx];
          break;
        }
        dist++;
      }
    }

    // Abort if absolutely no frames are loaded yet
    if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) return;

    const canvasW = heroCanvas.width;
    const canvasH = heroCanvas.height;
    const canvasRatio = canvasW / canvasH;
    const imgRatio = imgW / imgH;

    let drawW, drawH, drawX, drawY;
    if (canvasRatio > imgRatio) {
      drawW = canvasW;
      drawH = canvasW / imgRatio;
      drawX = 0;
      drawY = (canvasH - drawH) / 2;
    } else {
      drawH = canvasH;
      drawW = canvasH * imgRatio;
      drawX = (canvasW - drawW) / 2;
      drawY = 0;
    }

    heroCtx.clearRect(0, 0, canvasW, canvasH);
    heroCtx.drawImage(imgToDraw, drawX, drawY, drawW, drawH);
  }

  // --- GSAP Timeline setup ---
  let heroTL = null;

  if (typeof gsap !== 'undefined' && !prefersReducedMotion) {
    heroTL = gsap.timeline({ paused: true });

    // --- Background effects (0% - 100%) ---
    // Sun rises (using GPU yPercent translation instead of layout top)
    if (heroSunGlow) {
      heroTL.fromTo(heroSunGlow,
        { yPercent: 0, scale: 1, opacity: 0.3 },
        { yPercent: -100, scale: 2.2, opacity: 1, ease: 'none', duration: 1 },
        0
      );
    }

    // Panel glow activates (using transform scale/xPercent and opacity only)
    if (heroPanelGlow) {
      heroTL.fromTo(heroPanelGlow,
        { opacity: 0, scale: 0.8, xPercent: -50 },
        { opacity: 1, scale: 1.1, xPercent: -50, ease: 'none', duration: 0.6 },
        0.2
      );
    }

    // Energy lines intensify
    if (heroEnergyLines) {
      heroTL.fromTo(heroEnergyLines,
        { opacity: 0.3 },
        { opacity: 1, ease: 'none', duration: 1 },
        0
      );
    }

    // Particles intensify
    if (heroParticles) {
      heroTL.fromTo(heroParticles,
        { opacity: 0.4 },
        { opacity: 1, ease: 'none', duration: 1 },
        0
      );
    }

    // Scroll indicator fades out fast
    if (heroScrollIndicator) {
      heroTL.to(heroScrollIndicator,
        { opacity: 0, duration: 0.08, ease: 'none' },
        0
      );
    }

    // Fade in text late in the scroll after the 3D animation completes
    const heroContentWrapper = document.getElementById('heroContent');
    if (heroContentWrapper) {
      heroTL.fromTo(heroContentWrapper,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, duration: 0.20, ease: 'power3.out' },
        0.75
      );
    }
  }

  // --- Buttery Smooth Lerp Ticker on requestAnimationFrame ---

  if (typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined' && heroScrollWrapper && !prefersReducedMotion) {
    gsap.registerPlugin(ScrollTrigger);

    ScrollTrigger.create({
      trigger: heroScrollWrapper,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        targetProgress = self.progress;
      }
    });

    // Run tick loop at native refresh rate (60Hz / 120Hz / 144Hz)
    function tick() {
      if (isReady) {
        // Only calculate and render while the user is near the hero section
        if (window.scrollY < heroRange) {
          const lerpFactor = isMobile ? 0.15 : 0.04;
          smoothProgress += (targetProgress - smoothProgress) * lerpFactor;

          // Snap when close enough to avoid endless microscopic decimal calculations
          if (Math.abs(targetProgress - smoothProgress) < 0.001) {
            smoothProgress = targetProgress;
          }

          if (Math.abs(lastRenderedProgress - smoothProgress) > 0.001) {
            if (heroTL) {
              heroTL.progress(smoothProgress);
            }
            renderFrame();
            lastRenderedProgress = smoothProgress;
          }
        }
      }
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);

    window.addEventListener('resize', () => {
      ScrollTrigger.refresh();
    });

  } else if (prefersReducedMotion) {
    // Reduced motion: show the hero copy and content immediately
    const heroContentWrapper = document.getElementById('heroContent');
    if (heroContentWrapper) {
      heroContentWrapper.style.opacity = '1';
      heroContentWrapper.style.transform = 'none';
    }
    [heroEyebrow, heroHeading, heroSubtitle, heroBtnPrimary, heroBtnSecondary].forEach(el => {
      if (el) {
        el.style.opacity = '1';
        el.style.transform = 'none';
        el.style.filter = 'none';
      }
    });
  }

  // ============================================
  // SERVICES CAROUSEL & REVEAL ANIMATIONS
  // ============================================
  (function () {
    if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') return;

    gsap.registerPlugin(ScrollTrigger);

    const servicesSection = document.querySelector('.services-section');
    if (!servicesSection) return;

    const badge = servicesSection.querySelector('.services-editorial-badge');
    const titleLines = servicesSection.querySelectorAll('.services-editorial-title .title-line');
    const desc = servicesSection.querySelector('.services-editorial-desc');
    const cta = servicesSection.querySelector('.btn-services-cta');
    const cards = servicesSection.querySelectorAll('.floating-service-card');
    const featureCards = servicesSection.querySelectorAll('.feature-glass-card');
    const particles = servicesSection.querySelectorAll('.bg-floating-particles .particle');
    const leaf1 = servicesSection.querySelector('.floating-deco.leaf-1');
    const leaf2 = servicesSection.querySelector('.floating-deco.leaf-2');

    // 1. Set initial states for entrance animations
    if (badge) gsap.set(badge, { opacity: 0, y: -20 });
    
    // Mask reveal text line by line
    if (titleLines.length > 0) {
      titleLines.forEach(line => {
        // Create an inner wrapper for the actual text content to slide it up
        const text = line.innerHTML;
        line.innerHTML = `<span class="title-line-inner" style="display:inline-block;transform:translate3d(0,105%,0);">${text}</span>`;
      });
    }

    if (desc) gsap.set(desc, { opacity: 0, y: 30 });
    if (cta) gsap.set(cta, { opacity: 0, y: 15 });
    
    if (cards.length > 0) {
      gsap.set(cards, { opacity: 0 });
    }

    if (featureCards.length > 0) {
      featureCards.forEach(card => {
        gsap.set(card, { opacity: 0, y: 30 });
      });
    }

    // 2. Main entrance timeline
    const servicesEntranceTl = gsap.timeline({
      scrollTrigger: {
        trigger: servicesSection,
        start: 'top 75%',
        toggleActions: 'play none none none'
      }
    });

    // Badge fades downward
    if (badge) {
      servicesEntranceTl.to(badge, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' });
    }

    // Heading line by line reveal
    const innerLines = servicesSection.querySelectorAll('.title-line-inner');
    if (innerLines.length > 0) {
      servicesEntranceTl.to(innerLines, {
        y: '0%',
        duration: 0.8,
        stagger: 0.15,
        ease: 'power3.out'
      }, '-=0.4');
    }

    // Description slides upward
    if (desc) {
      servicesEntranceTl.to(desc, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, '-=0.5');
    }

    // CTA button fades in
    if (cta) {
      servicesEntranceTl.to(cta, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, '-=0.4');
    }

    // Floating cards staggered entry
    if (cards.length > 0) {
      servicesEntranceTl.from(cards, {
        opacity: 0,
        scale: 0.9,
        y: 40,
        duration: 1.0,
        stagger: 0.15,
        ease: 'power4.out',
        clearProps: 'all'
      }, '-=0.6');
    }

    // Bottom features glass cards staggered reveal
    if (featureCards.length > 0) {
      servicesEntranceTl.to(featureCards, {
        opacity: 1,
        y: 0,
        duration: 0.8,
        stagger: 0.12,
        ease: 'power3.out'
      }, '-=0.7');
    }

    // 3. Lightweight slow loop animations
    // Rotate leaves slowly
    if (leaf1) {
      gsap.to(leaf1, {
        rotation: 360,
        duration: 40,
        repeat: -1,
        ease: 'none'
      });
    }
    if (leaf2) {
      gsap.to(leaf2, {
        rotation: -360,
        duration: 35,
        repeat: -1,
        ease: 'none'
      });
    }

    // Floating particle drift triggers
    if (particles.length > 0) {
      particles.forEach((part, i) => {
        gsap.to(part, {
          y: `-=${50 + i * 20}`,
          x: `+=${20 + i * 10}`,
          opacity: 0.8,
          duration: 15 + i * 3,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut'
        });
      });
    }

    // 4. Gentle continuous card floating loops
    // Commented out to eliminate continuous floating movements
    /*
    if (cards.length > 0) {
      cards.forEach((card, i) => {
        const wrapper = card.querySelector('.card-image-wrapper');
        if (wrapper) {
          gsap.to(wrapper, {
            y: '+=8',
            duration: 3 + i * 0.4,
            repeat: -1,
            yoyo: true,
            ease: 'sine.inOut',
            delay: i * 0.15
          });
        }
      });
    }
    */

  })();

  (function () {
    if (typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined') {
      // ============================================
      // ABOUT SECTION REDESIGN ANIMATION (Premium Sunset Background)
      // ============================================
      const aboutSection = document.getElementById('about');
      if (aboutSection) {
        const bgImage = aboutSection.querySelector('.about-bg-image');
        const glassCard = aboutSection.querySelector('.about-glass-card');
        const eyebrow = aboutSection.querySelector('.about-eyebrow');
        const title = aboutSection.querySelector('.about-title');
        const paragraph = aboutSection.querySelector('.about-paragraph');
        const icons = aboutSection.querySelectorAll('.reveal-icon');
        const divider = aboutSection.querySelector('.about-divider');
        const stats = aboutSection.querySelectorAll('.about-stat-val');

        // Set initial states
        if (aboutSection) gsap.set(aboutSection, { opacity: 0 });
        if (glassCard) gsap.set(glassCard, { opacity: 0, y: 60 });
        if (eyebrow) gsap.set(eyebrow, { opacity: 0, y: 15 });
        if (title) gsap.set(title, { opacity: 0, y: 25 });
        if (paragraph) gsap.set(paragraph, { opacity: 0, y: 20 });
        if (icons.length > 0) gsap.set(icons, { opacity: 0, y: 20 });
        if (divider) gsap.set(divider, { scaleX: 0 });
        if (bgImage) gsap.set(bgImage, { scale: 1.05 });

        // ScrollTrigger timeline for entrance animation
        const aboutEntranceTl = gsap.timeline({
          scrollTrigger: {
            trigger: aboutSection,
            start: 'top 75%',
            toggleActions: 'play none none none'
          }
        });

        // 1. Entire section fades upward
        aboutEntranceTl.to(aboutSection, { opacity: 1, duration: 1.0, ease: 'power2.out' });

        // 2. Parallax zoom background image from 105% -> 100%
        if (bgImage) {
          aboutEntranceTl.to(bgImage, { scale: 1.0, duration: 1.8, ease: 'power2.out' }, 0);
        }

        // 3. Glass card fades and slides upward
        if (glassCard) {
          aboutEntranceTl.to(glassCard, { opacity: 1, y: 0, duration: 1.2, ease: 'power3.out' }, 0.2);
        }

        // 4. Content elements stagger inside
        if (eyebrow) {
          aboutEntranceTl.to(eyebrow, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0.4);
        }
        if (title) {
          aboutEntranceTl.to(title, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.5);
        }
        if (paragraph) {
          aboutEntranceTl.to(paragraph, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 0.6);
        }

        // 5. Icons animate sequentially with 100ms delay
        if (icons.length > 0) {
          aboutEntranceTl.to(icons, {
            opacity: 1,
            y: 0,
            duration: 0.8,
            stagger: 0.1, // 100ms stagger between icons
            ease: 'back.out(1.4)'
          }, 0.7);
        }

        // 6. Divider expands horizontally
        if (divider) {
          aboutEntranceTl.to(divider, { scaleX: 1, duration: 1.0, ease: 'power2.inOut' }, 0.9);
        }

        // 7. Statistics count up from 0 when scrolled into view
        stats.forEach(stat => {
          const targetVal = parseFloat(stat.getAttribute('data-target'));
          const suffix = stat.getAttribute('data-suffix') || '';
          const countObj = { value: 0 };
          
          gsap.timeline({
            scrollTrigger: {
              trigger: stat,
              start: 'top 85%',
              toggleActions: 'play none none none'
            }
          }).to(countObj, {
            value: targetVal,
            duration: 2.0,
            ease: 'power2.out',
            onUpdate: () => {
              stat.textContent = Math.round(countObj.value) + suffix;
            }
          });
        });
      }

      // ============================================
      // TECHNICAL TRAINING BENTO GRID ANIMATION
      // ============================================
      const trainingSection = document.getElementById('training');
      if (trainingSection) {
        const badge = trainingSection.querySelector('.training-badge-pill');
        const title = trainingSection.querySelector('.training-hero-title');
        const desc = trainingSection.querySelector('.training-hero-desc');
        const ctas = trainingSection.querySelectorAll('.training-hero-ctas a');
        const bentoCards = trainingSection.querySelectorAll('.bento-card');
        const largeImage = trainingSection.querySelector('.bento-card-large img');
        const stats = trainingSection.querySelectorAll('.floating-stat-card');
        const statNumbers = trainingSection.querySelectorAll('.floating-stat-number');

        // Set initial states
        if (badge) gsap.set(badge, { opacity: 0, y: -20 });
        if (title) gsap.set(title, { opacity: 0, y: 30 });
        if (desc) gsap.set(desc, { opacity: 0, y: 20 });
        if (ctas.length > 0) gsap.set(ctas, { opacity: 0, y: 15 });
        if (bentoCards.length > 0) gsap.set(bentoCards, { opacity: 0, y: 40 });
        if (largeImage) gsap.set(largeImage, { scale: 0.95, opacity: 0 });
        if (stats.length > 0) gsap.set(stats, { opacity: 0, scale: 0.8 });

        const trainingTl = gsap.timeline({
          scrollTrigger: {
            trigger: trainingSection,
            start: 'top 70%',
            toggleActions: 'play none none none'
          }
        });

        // 1. Badge fades down
        if (badge) {
          trainingTl.to(badge, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0);
        }
        // 2. Headline animates upward
        if (title) {
          trainingTl.to(title, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.1);
        }
        // 3. Description fades in
        if (desc) {
          trainingTl.to(desc, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 0.2);
        }
        // 4. CTA buttons appear with delay
        if (ctas.length > 0) {
          trainingTl.to(ctas, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', stagger: 0.1 }, 0.3);
        }
        // 5. Bento cards staggered reveal
        if (bentoCards.length > 0) {
          trainingTl.to(bentoCards, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.1 }, 0.4);
        }
        // 6. Large image scale 95% to 100%
        if (largeImage) {
          trainingTl.to(largeImage, { opacity: 1, scale: 1, duration: 1.2, ease: 'power2.out' }, 0.5);
        }
        // 7. Floating stats badges slide/fade in
        if (stats.length > 0) {
          trainingTl.to(stats, { opacity: 1, scale: 1, duration: 0.8, ease: 'back.out(1.5)', stagger: 0.12 }, 0.6);
        }

        // 8. Statistics count up
        statNumbers.forEach(stat => {
          const targetVal = parseInt(stat.getAttribute('data-target'), 10);
          const suffix = stat.getAttribute('data-suffix') || '';
          const countObj = { value: 0 };

          gsap.timeline({
            scrollTrigger: {
              trigger: stat,
              start: 'top 85%',
              toggleActions: 'play none none none'
            }
          }).to(countObj, {
            value: targetVal,
            duration: 2.0,
            ease: 'power2.out',
            onUpdate: () => {
              stat.textContent = Math.round(countObj.value) + suffix;
            }
          });
        });
      }

      // ============================================
      // WIND ENERGY REDESIGN SECTION ANIMATION
      // ============================================
      const windSection = document.querySelector('.wind-redesign-section');
      if (windSection) {
        const badge = windSection.querySelector('.wind-badge-pill');
        const title = windSection.querySelector('.wind-hero-title');
        const descParagraphs = windSection.querySelectorAll('.wind-desc-block p');
        const timelineContainer = windSection.querySelector('.wind-timeline-container');
        const timelineNodes = windSection.querySelectorAll('.wind-timeline-node');
        const ctas = windSection.querySelectorAll('.wind-hero-ctas a');
        const imageWrapper = windSection.querySelector('.wind-image-wrapper');
        const statCards = windSection.querySelectorAll('.wind-stat-card');
        const statNumbers = windSection.querySelectorAll('.wind-stat-number');

        // Set initial states
        if (badge) gsap.set(badge, { opacity: 0, y: -20 });
        if (title) gsap.set(title, { opacity: 0, y: 30 });
        if (descParagraphs.length > 0) gsap.set(descParagraphs, { opacity: 0, y: 20 });
        if (timelineContainer) gsap.set(timelineContainer, { opacity: 0, y: 20 });
        if (ctas.length > 0) gsap.set(ctas, { opacity: 0, y: 15 });
        if (imageWrapper) gsap.set(imageWrapper, { opacity: 0, scale: 0.95 });
        if (statCards.length > 0) gsap.set(statCards, { opacity: 0, y: 30 });

        const windTl = gsap.timeline({
          scrollTrigger: {
            trigger: windSection,
            start: 'top 70%',
            toggleActions: 'play none none none',
            onEnter: () => {
              windSection.classList.add('active');
            }
          }
        });

        // 1. Badge fades down
        if (badge) {
          windTl.to(badge, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0);
        }
        // 2. Headline animates upward
        if (title) {
          windTl.to(title, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.1);
        }
        // 3. Description paragraphs fade in
        if (descParagraphs.length > 0) {
          windTl.to(descParagraphs, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out', stagger: 0.15 }, 0.2);
        }
        // 4. Image zooms in and fades in
        if (imageWrapper) {
          windTl.to(imageWrapper, { opacity: 1, scale: 1, duration: 1.0, ease: 'power2.out' }, 0.25);
        }
        // 5. Timeline container reveals
        if (timelineContainer) {
          windTl.to(timelineContainer, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 0.4);
        }
        // 6. Timeline nodes stagger slightly
        if (timelineNodes.length > 0) {
          gsap.set(timelineNodes, { opacity: 0, scale: 0.9 });
          windTl.to(timelineNodes, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.2)', stagger: 0.08 }, 0.5);
        }
        // 7. CTAs appear
        if (ctas.length > 0) {
          windTl.to(ctas, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', stagger: 0.1 }, 0.6);
        }
        // 8. Stats cards stagger reveal
        if (statCards.length > 0) {
          windTl.to(statCards, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', stagger: 0.1 }, 0.7);
        }

        // 9. Statistics count up
        statNumbers.forEach(stat => {
          const targetVal = parseInt(stat.getAttribute('data-target'), 10);
          const suffix = stat.getAttribute('data-suffix') || '';
          const countObj = { value: 0 };

          gsap.timeline({
            scrollTrigger: {
              trigger: stat,
              start: 'top 85%',
              toggleActions: 'play none none none'
            }
          }).to(countObj, {
            value: targetVal,
            duration: 2.0,
            ease: 'power2.out',
            onUpdate: () => {
              stat.textContent = Math.round(countObj.value) + suffix;
            }
          });
        });
      }

      // Wind Image Hover Interactions
      const windImageWrapper = document.querySelector('.wind-image-wrapper');
      if (windImageWrapper) {
        const speedVal = windImageWrapper.querySelector('#windCardSpeed .wind-dash-val');
        const outputVal = windImageWrapper.querySelector('#windCardOutput .wind-dash-val');
        const carbonVal = windImageWrapper.querySelector('#windCardCarbon .wind-dash-val');
        
        let hoverTl = null;
        
        windImageWrapper.addEventListener('mouseenter', () => {
          const speedObj = { val: 0.0 };
          const outputObj = { val: 0.0 };
          const carbonObj = { val: 0 };
          
          if (hoverTl) hoverTl.kill();
          hoverTl = gsap.timeline();
          
          hoverTl.to(speedObj, {
            val: 8.4,
            duration: 1.5,
            ease: 'power2.out',
            onUpdate: () => {
              if (speedVal) speedVal.textContent = speedObj.val.toFixed(1) + ' m/s';
            }
          }, 0);
          
          hoverTl.to(outputObj, {
            val: 3.5,
            duration: 1.5,
            ease: 'power2.out',
            onUpdate: () => {
              if (outputVal) outputVal.textContent = outputObj.val.toFixed(1) + ' MW';
            }
          }, 0);
          
          hoverTl.to(carbonObj, {
            val: 520,
            duration: 1.5,
            ease: 'power2.out',
            onUpdate: () => {
              if (carbonVal) carbonVal.textContent = Math.round(carbonObj.val) + ' Tons / Yr';
            }
          }, 0);
        });
      }

      // ============================================
      // SOLAR SOLUTIONS STACKED STORYTELLING ANIMATION
      // ============================================
      const solarSection = document.getElementById('solar');
      if (solarSection) {
        const solarLabelWrapper = solarSection.querySelector('.solar-label-wrapper');
        const solarTitle = solarSection.querySelector('.solar-title');
        const solarDesc = solarSection.querySelector('.solar-desc');
        const storyWrapper = solarSection.querySelector('.solar-story-panels-wrapper');

        // Fade in intro headers first
        gsap.set(solarLabelWrapper, { opacity: 0, y: -20 });
        gsap.set(solarTitle, { opacity: 0, y: 30 });
        gsap.set(solarDesc, { opacity: 0, y: 20 });

        const headerTl = gsap.timeline({
          scrollTrigger: {
            trigger: solarSection,
            start: 'top 75%',
            toggleActions: 'play none none none'
          }
        });

        headerTl.to(solarLabelWrapper, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' })
          .to(solarTitle, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out' }, '-=0.4')
          .to(solarDesc, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, '-=0.4');

        // Stacked storytelling panels scroll animation
        if (storyWrapper) {
          const storyMedia = gsap.matchMedia();

          // Desktop / tablet: pinned stacked-panel storytelling.
          // 769px keeps this in sync with the <= 768px layout in styles.css.
          storyMedia.add('(min-width: 769px)', () => {
            // Set initial starting state for story panel contents to animate on scroll
            gsap.set('.panel-1 .solar-story-glass-card', { opacity: 1, y: 0 });
            gsap.set('.panel-2 .solar-story-glass-card', { opacity: 0, y: 60 });
            gsap.set('.panel-3 .solar-story-glass-card', { opacity: 0, y: 60 });

            const storyTl = gsap.timeline({
              scrollTrigger: {
                trigger: storyWrapper,
                start: 'top top',
                end: '+=280%', // extended scroll length for slower, smoother transition
                scrub: 1.2,    // smooth catch-up interpolation instead of instant jumps
                pin: true,
                anticipatePin: 1
              }
            });

            // Transition 1: Panel 1 recedes/scales down, Panel 2 slides up from bottom
            storyTl.to('.solar-story-panel.panel-1', {
              scale: 0.96,
              opacity: 0.85,
              duration: 1,
              ease: 'power2.inOut' // smoother acceleration/deceleration curve
            }, 'transition-1')
            .to('.solar-story-panel.panel-1 .solar-story-img', {
              y: '12%',
              scale: 1.05,
              duration: 1,
              ease: 'power2.inOut'
            }, 'transition-1')
            .to('.solar-story-panel.panel-2', {
              y: '0%',
              duration: 1,
              ease: 'power2.inOut'
            }, 'transition-1')
            .to('.panel-2 .solar-story-glass-card', {
              opacity: 1,
              y: 0,
              duration: 0.6,
              ease: 'power2.out'
            }, 'transition-1+=0.3');

            // Transition 2: Panel 2 recedes/scales down, Panel 3 slides up from bottom
            storyTl.to('.solar-story-panel.panel-2', {
              scale: 0.96,
              opacity: 0.85,
              duration: 1,
              ease: 'power2.inOut'
            }, 'transition-2')
            .to('.solar-story-panel.panel-2 .solar-story-img', {
              y: '12%',
              scale: 1.05,
              duration: 1,
              ease: 'power2.inOut'
            }, 'transition-2')
            .to('.solar-story-panel.panel-3', {
              y: '0%',
              duration: 1,
              ease: 'power2.inOut'
            }, 'transition-2')
            .to('.panel-3 .solar-story-glass-card', {
              opacity: 1,
              y: 0,
              duration: 0.6,
              ease: 'power2.out'
            }, 'transition-2+=0.3');
          });

          // Mobile (<= 768px): panels stack in normal flow (see styles.css), so
          // the pinned scrub timeline does not apply. Without this branch the
          // pin-spacer adds thousands of pixels of empty scroll and panels 2/3
          // stay at opacity 0, which makes the cards look blank/missing.
          storyMedia.add('(max-width: 768px)', () => {
            gsap.set(
              '.solar-story-panel, .solar-story-panel .solar-story-img, .solar-story-glass-card',
              { clearProps: 'all' }
            );
          });
        }
      }

      // ============================================
      // WHY CHOOSE US REDESIGN ANIMATION
      // ============================================
      const whyUs = document.getElementById('why-us');
      if (whyUs) {
        const title = whyUs.querySelector('.why-title');
        const subtitle = whyUs.querySelector('.why-subtitle');
        const nav = whyUs.querySelector('.why-header-right');
        const carousel = whyUs.querySelector('.why-carousel-container');
        const pagination = whyUs.querySelector('.why-pagination');

        gsap.set(title, { opacity: 0, y: 30 });
        gsap.set(subtitle, { opacity: 0 });
        gsap.set(nav, { opacity: 0, scale: 0.95 });
        gsap.set(carousel, { opacity: 0, y: 40 });
        gsap.set(pagination, { opacity: 0 });

        const whyTl = gsap.timeline({
          scrollTrigger: {
            trigger: whyUs,
            start: 'top 75%',
            toggleActions: 'play none none none'
          }
        });

        whyTl.to(title, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out' })
          .to(subtitle, { opacity: 1, duration: 0.7, ease: 'power2.out' }, '-=0.4')
          .to(nav, { opacity: 1, scale: 1, duration: 0.6, ease: 'back.out(1.5)' }, '-=0.4')
          .to(carousel, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, '-=0.3')
          .to(pagination, { opacity: 1, duration: 0.5, ease: 'power2.out' }, '-=0.3');
      }
    }
  })();

  // ============================================
  // ENERGY FLOW ANIMATION ON SCROLL
  // ============================================
  const energyNodes = document.querySelectorAll('.energy-node-icon');

  const energyObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        // Calculate delay based on node class (node-1, node-2, etc.) to animate sequentially from left to right
        const parentNode = entry.target.closest('.energy-node');
        let index = 0;
        if (parentNode) {
          const match = parentNode.className.match(/node-(\d+)/);
          if (match) {
            index = parseInt(match[1], 10) - 1;
          }
        }
        entry.target.style.animation = 'energyPulse 3s ease-in-out infinite';
        entry.target.style.animationDelay = `${index * 0.4}s`;
      } else {
        entry.target.style.animation = '';
        entry.target.style.animationDelay = '';
      }
    });
  }, {
    threshold: 0.2
  });

  energyNodes.forEach(node => {
    energyObserver.observe(node);
  });

  // Add energy pulse keyframes dynamically
  const styleSheet = document.createElement('style');
  styleSheet.textContent = `
    @keyframes energyPulse {
      0%, 100% {
        transform: scale(1);
        border-color: var(--color-green-200);
        box-shadow: var(--shadow-md);
      }
      15% {
        transform: scale(1.08);
        border-color: var(--color-green-400);
        box-shadow: 0 0 20px rgba(46,125,50,0.4), 0 0 0 6px rgba(46,125,50,0.1);
      }
      30%, 90% {
        transform: scale(1);
        border-color: var(--color-green-200);
        box-shadow: var(--shadow-md);
      }
    }
  `;
  document.head.appendChild(styleSheet);

  // ============================================
  // PRELOAD IMAGES
  // ============================================
  const imagePaths = [
    'images/hero-bg.png',
    'images/solar-residential.png',
    'images/solar-commercial.png',
    'images/ev-charger.png',
    'images/wind-turbines.png',
    'images/training.png',
    'images/solar-installation.png'
  ];

  imagePaths.forEach(path => {
        const img = new Image();
    img.src = path;
  });


  // ============================================
  // END OF PRODUCT CAROUSEL REMOVED
  // ============================================

}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initInteractive);
} else {
  initInteractive();
}
// ============================================
// PARTNERS SECTION HOVER EFFECTS
// ============================================
(function () {
  document.querySelectorAll('.bs-card').forEach(function (card) {
    var spot = card.querySelector('.bs-spot');
    var color = card.dataset.color || '#888888';
    spot.style.background = 'radial-gradient(120px circle at 50% 50%, ' + color + '33, transparent 70%)';

    let r;
    let ticking = false;

    card.addEventListener('mouseenter', function () {
      r = card.getBoundingClientRect();
    });

    card.addEventListener('mousemove', function (e) {
      if (!ticking && r) {
        window.requestAnimationFrame(() => {
          var x = ((e.clientX - r.left) / r.width) * 100;
          var y = ((e.clientY - r.top) / r.height) * 100;
          spot.style.background = 'radial-gradient(120px circle at ' + x + '% ' + y + '%, ' + color + '33, transparent 70%)';
          ticking = false;
        });
        ticking = true;
      }
    });

    card.addEventListener('mouseleave', function () {
      r = null;
      spot.style.background = 'radial-gradient(120px circle at 50% 50%, ' + color + '33, transparent 70%)';
    });
  });
})();
// ============================================
// INSTAGRAM REELS MARQUEE SECTION
// ============================================
(function () {
  // Configurable array for future Instagram Reels integration.
  // Replace the image URLs with actual video embeds/URLs later.
  const reelsData = [
    {
      category: "Solar",
      mediaUrl: "images/solar-residential.png",
      caption: "Check out this beautiful 10kW residential installation in action! ☀️🔋 #solar #cleanenergy",
      color: "#F2B544"
    },
    {
      category: "EV Charging",
      mediaUrl: "images/ev-charger.png",
      caption: "Level 2 EV Charger installed and ready to go! Charge from home effortlessly. 🚗⚡",
      color: "#2BD4C5"
    },
    {
      category: "Training",
      mediaUrl: "images/training.png",
      caption: "Hands-on technical training session today. Empowering the next generation of engineers. 🛠️🎓",
      color: "#FF8A3D"
    },
    {
      category: "Wind Energy",
      mediaUrl: "images/wind-turbines.png",
      caption: "Our new residential wind turbine model testing phase. Harvesting the breeze! 🌬️🏠",
      color: "#9ca3af"
    },
    {
      category: "Commercial",
      mediaUrl: "images/solar-commercial.png",
      caption: "Massive commercial rooftop project completed! Helping businesses slash their energy bills. 🏢📉",
      color: "#F2B544"
    },
    {
      category: "Solar",
      mediaUrl: "images/solar-installation.png",
      caption: "Team hard at work on another premium install. Precision matters. 👷‍♂️🔧",
      color: "#2BD4C5"
    }
  ];

  const track1 = document.getElementById('reelsTrack1');
  const track2 = document.getElementById('reelsTrack2');
  if (!track1 || !track2) return;

  function createCardHTML(reel) {
    return `
      <div class="reel-card">
        <img src="${reel.mediaUrl}" class="reel-media" alt="${reel.category} video" loading="lazy" decoding="async">
        <div class="reel-play-btn">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
        </div>
        <div class="reel-overlay">
          <div class="reel-top">
            <div class="reel-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>
            </div>
            <div class="reel-tag" style="background: ${reel.color}33; color: ${reel.color}; border-color: ${reel.color}66;">
              ${reel.category}
            </div>
          </div>
          <div class="reel-bottom">
            <p class="reel-caption">${reel.caption}</p>
          </div>
        </div>
      </div>
    `;
  }

  // Generate cards
  let cardsHTML1 = '';
  let cardsHTML2 = '';

  // Track 1 gets original order
  reelsData.forEach(reel => { cardsHTML1 += createCardHTML(reel); });
  // Track 2 gets reversed order for variety
  [...reelsData].reverse().forEach(reel => { cardsHTML2 += createCardHTML(reel); });

  // Duplicate for infinite loop (3 sets should be enough to fill any screen width safely)
  track1.innerHTML = cardsHTML1 + cardsHTML1 + cardsHTML1;
  track2.innerHTML = cardsHTML2 + cardsHTML2 + cardsHTML2;

  // Animation State
  let x1 = 0;
  let x2 = 0;
  let baseSpeed = 0.8;
  let scrollVelocity = baseSpeed;
  let targetVelocity = baseSpeed;
  let isHovering = false;
  let isVisible = false;
  const reelsReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastScrollY = window.scrollY;
  let tickingScroll = false;

  // Intersection Observer to pause when out of view
  const observer = new IntersectionObserver((entries) => {
    isVisible = entries[0].isIntersecting;
  }, { threshold: 0 });
  observer.observe(document.getElementById('reels'));

  // Pause on hover
  const allCards = document.querySelectorAll('.reel-card');
  allCards.forEach(card => {
    card.addEventListener('mouseenter', () => isHovering = true);
    card.addEventListener('mouseleave', () => isHovering = false);
  });

  // Calculate scroll velocity
  window.addEventListener('scroll', () => {
    if (!tickingScroll) {
      window.requestAnimationFrame(() => {
        const currentScrollY = window.scrollY;
        const delta = currentScrollY - lastScrollY;
        // Boost velocity based on scroll speed, much more subtly
        let boost = Math.abs(delta) * 0.05;
        if (boost > 5) boost = 5;
        targetVelocity = baseSpeed + boost;

        lastScrollY = currentScrollY;
        tickingScroll = false;
      });
      tickingScroll = true;
    }
  }, { passive: true });

  // Calculate exact set width dynamically
  let setWidth = 1824; // fallback
  setTimeout(() => {
    if (allCards.length > 0) {
      const cardW = allCards[0].offsetWidth;
      // 24px gap is defined in CSS
      setWidth = (cardW + 24) * reelsData.length;
    }
  }, 100);

  window.addEventListener('resize', () => {
    if (allCards.length > 0) {
      setWidth = (allCards[0].offsetWidth + 24) * reelsData.length;
    }
  });

  // Render Loop
  function renderMarquee() {
    if (reelsReduceMotion) {
      requestAnimationFrame(renderMarquee);
      return;
    }

    if (isVisible) {
      // Lerp velocity back to base speed very softly
      targetVelocity += (baseSpeed - targetVelocity) * 0.03;

      // If hovering, smooth down to 0
      let currentSpeed = isHovering ? 0 : targetVelocity;
      scrollVelocity += (currentSpeed - scrollVelocity) * 0.08;

      // Only translate on desktop (mobile uses native scroll snap)
      if (window.innerWidth > 768) {
        // Move Track 1 Left
        x1 -= scrollVelocity;
        // Move Track 2 Right
        x2 += scrollVelocity * 0.85;

        // Reset positions dynamically
        if (x1 <= -setWidth) x1 += setWidth;
        if (x2 >= 0) x2 -= setWidth;

        // Use toFixed to prevent extreme subpixel values, but keep some decimal for smoothness
        track1.style.transform = `translate3d(${x1.toFixed(2)}px, 0, 0)`;
        track2.style.transform = `translate3d(${(x2 - setWidth).toFixed(2)}px, 0, 0)`;
      } else {
        // Reset transforms if resized to mobile
        track1.style.transform = '';
        track2.style.transform = '';
      }
    }
    requestAnimationFrame(renderMarquee);
  }

  // Start loop
  requestAnimationFrame(renderMarquee);

})();
// ============================================
// BRANDS SECTION LOGIC
// ============================================
(function () {
  const brandsSection = document.getElementById('brands');
  if (!brandsSection) return;

  var state = { product: 'all' };
  let isExpanded = false;

  const gridWrap = document.querySelector('#brands .grid-wrap');
  const brandsGrid = document.getElementById('brandsGrid');
  const btnToggleBrands = document.getElementById('btnToggleBrands');

  // Create the extra grid wrapper dynamically
  const brandsExtraWrap = document.createElement('div');
  brandsExtraWrap.id = 'brandsExtraWrap';
  brandsExtraWrap.className = 'brands-extra-wrap';
  brandsExtraWrap.style.height = '0px';
  brandsExtraWrap.style.overflow = 'hidden';
  brandsExtraWrap.style.transition = 'height 350ms ease-in-out';

  const brandsGridExtra = document.createElement('div');
  brandsGridExtra.id = 'brandsGridExtra';
  brandsGridExtra.className = 'brands-grid';
  brandsGridExtra.style.paddingTop = '20px';

  brandsExtraWrap.appendChild(brandsGridExtra);
  gridWrap.appendChild(brandsExtraWrap);

  // Spotlight follow using RequestAnimationFrame for performance
  const cards = Array.from(document.querySelectorAll('.brands-card'));
  cards.forEach(function (card) {
    var spot = card.querySelector('.spot');
    var color = card.dataset.color || '#888';
    let r;
    let ticking = false;

    card.addEventListener('mouseenter', function () {
      r = card.getBoundingClientRect();
    });

    card.addEventListener('mousemove', function (e) {
      if (!ticking && r) {
        window.requestAnimationFrame(() => {
          var x = ((e.clientX - r.left) / r.width) * 100;
          var y = ((e.clientY - r.top) / r.height) * 100;
          spot.style.background = 'radial-gradient(150px circle at ' + x + '% ' + y + '%, ' + color + '26, transparent 70%)';
          ticking = false;
        });
        ticking = true;
      }
    });

    card.addEventListener('mouseleave', function () {
      r = null;
      spot.style.background = '';
    });
  });

  // Filter pills
  document.querySelectorAll('#brands .pill').forEach(function (pill) {
    pill.addEventListener('click', function () {
      var f = pill.dataset.filter;
      var v = pill.dataset.val;
      state[f] = v;

      // Update active pill styles per row
      document.querySelectorAll('#brands [data-filter="' + f + '"]').forEach(function (p) {
        p.classList.remove('active-neutral');
      });

      pill.classList.add('active-neutral');

      // Reset to collapsed on filter change to behave nicely
      isExpanded = false;
      brandsExtraWrap.classList.remove('expanded');
      if (btnToggleBrands) btnToggleBrands.classList.remove('expanded');

      applyFilters();
    });
  });

  function applyFilters() {
    const activeCards = cards.filter(function (card) {
      var prod = card.dataset.product;
      return state.product === 'all' || prod === state.product;
    });

    // Hide inactive cards
    cards.forEach(function (card) {
      if (activeCards.includes(card)) {
        card.classList.remove('hidden');
      } else {
        card.classList.add('hidden');
      }
    });

    const isMobile = window.innerWidth <= 768;

    // Distribute matching cards: on mobile, put all cards in main grid; on desktop, first 4
    const featuredCards = isMobile ? activeCards : activeCards.slice(0, 4);
    const extraCards = isMobile ? [] : activeCards.slice(4);

    featuredCards.forEach(function (card) {
      brandsGrid.appendChild(card);
      // Restore src if it was lazy loaded
      const img = card.querySelector('img');
      if (img && card.dataset.src) {
        img.src = card.dataset.src;
        delete card.dataset.src;
      }
    });

    extraCards.forEach(function (card) {
      brandsGridExtra.appendChild(card);
      // Lazy load images: cache source in data-src initially
      const img = card.querySelector('img');
      if (img && img.src && !card.dataset.src) {
        card.dataset.src = img.src;
        img.removeAttribute('src');
      }
    });

    // Update empty message
    var emptyMsg = document.getElementById('brandsEmptyMsg');
    if (emptyMsg) {
      emptyMsg.classList.toggle('show', activeCards.length === 0);
    }

    // Toggle button visibility and height
    const btnWrap = document.querySelector('.brands-btn-wrap');
    if (isMobile) {
      if (btnWrap) btnWrap.style.display = 'none';
      brandsExtraWrap.style.height = '0px';
    } else {
      if (activeCards.length > 4) {
        if (btnWrap) btnWrap.style.display = 'block';
        if (btnToggleBrands) {
          btnToggleBrands.querySelector('.btn-text').textContent = 'View All ' + activeCards.length + ' Brands';
        }
        brandsExtraWrap.style.height = '0px';
      } else {
        if (btnWrap) btnWrap.style.display = 'none';
        brandsExtraWrap.style.height = '0px';
      }
    }

    // ScrollTrigger refresh
    if (typeof ScrollTrigger !== 'undefined') {
      setTimeout(() => ScrollTrigger.refresh(), 350);
    }
  }

  // Toggle button event listener
  if (btnToggleBrands) {
    btnToggleBrands.addEventListener('click', function () {
      isExpanded = !isExpanded;
      const activeCardsCount = cards.filter(function (card) {
        var prod = card.dataset.product;
        return state.product === 'all' || prod === state.product;
      }).length;

      if (isExpanded) {
        brandsExtraWrap.classList.add('expanded');
        btnToggleBrands.classList.add('expanded');
        
        // Restore lazy loaded images when expanding (skip cards filtered out)
        brandsGridExtra.querySelectorAll('.brands-card:not(.hidden)').forEach(function (card) {
          const img = card.querySelector('img');
          if (img && card.dataset.src) {
            img.src = card.dataset.src;
            delete card.dataset.src;
          }
        });

        brandsExtraWrap.style.height = brandsGridExtra.scrollHeight + 'px';
        btnToggleBrands.querySelector('.btn-text').textContent = 'Show Less';
      } else {
        brandsExtraWrap.classList.remove('expanded');
        btnToggleBrands.classList.remove('expanded');
        brandsExtraWrap.style.height = '0px';
        btnToggleBrands.querySelector('.btn-text').textContent = 'View All ' + activeCardsCount + ' Brands';
      }

      if (typeof ScrollTrigger !== 'undefined') {
        setTimeout(() => ScrollTrigger.refresh(), 350);
      }
    });
  }

  // Adjust expanded height and handle mobile/desktop card distribution transitions on window resize
  let wasMobile = window.innerWidth <= 768;
  window.addEventListener('resize', function () {
    const isMobile = window.innerWidth <= 768;
    if (isMobile !== wasMobile) {
      wasMobile = isMobile;
      applyFilters();
    }
    if (isExpanded && brandsExtraWrap.classList.contains('expanded')) {
      brandsExtraWrap.style.height = brandsGridExtra.scrollHeight + 'px';
    }
  });

  // Run filter distribution on initial page load
  applyFilters();
})();

// ============================================
// PARTNERS & BRANDS MARQUEE LOGIC
// ============================================
(function () {
  const marqueeContainer = document.getElementById('brandsMarquee');
  if (!marqueeContainer) return;

  const marqueeTrack = marqueeContainer.querySelector('.marquee-track');
  if (!marqueeTrack) return;

  let isHovered = false;
  let autoScrollSpeed = 1.4; // Slightly faster speed as requested

  // Animation values using CSS transforms for subpixel smoothness
  let currentX = 0;
  let targetX = 0;
  let halfWidth = 0;

  function updateWidth() {
    if (marqueeTrack) {
      halfWidth = marqueeTrack.scrollWidth / 2;
    }
  }

  // Set initial halfWidth after content renders
  setTimeout(updateWidth, 150);
  window.addEventListener('load', updateWidth);
  window.addEventListener('resize', updateWidth);

  // Pause auto-scroll on hover (mouse only)
  marqueeContainer.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') {
      isHovered = true;
    }
  });

  marqueeContainer.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') {
      isHovered = false;
    }
  });

  // Touch handlers to pause auto-scroll during touch interaction and handle swipe
  let touchStartX = 0;
  marqueeContainer.addEventListener('touchstart', (e) => {
    isHovered = true;
    if (e.touches.length > 0) {
      touchStartX = e.touches[0].clientX;
    }
  }, { passive: true });

  marqueeContainer.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      const touchX = e.touches[0].clientX;
      const deltaX = touchX - touchStartX;
      touchStartX = touchX;
      targetX += deltaX * 1.3; // swipe sensitivity
    }
  }, { passive: true });

  marqueeContainer.addEventListener('touchend', () => {
    isHovered = false;
  }, { passive: true });

  // Convert vertical mouse scroll over marquee to horizontal scrolling
  marqueeContainer.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      e.stopPropagation();
      
      // Update targetX based on mouse scroll speed
      targetX -= e.deltaY * 0.9;
    }
  }, { passive: false });

  // Main animation loop
  const marqueeReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let marqueeVisible = true;
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver((entries) => {
      marqueeVisible = entries[0].isIntersecting;
    }, { rootMargin: '240px 0px' }).observe(marqueeContainer);
  }

  function updateMarquee() {
    if (!marqueeVisible) {
      requestAnimationFrame(updateMarquee);
      return;
    }

    // If not hovered, auto-scroll left (respect reduced motion)
    if (!isHovered && !marqueeReduceMotion) {
      targetX -= autoScrollSpeed;
    }

    // Lerp currentX towards targetX for ultra-smooth movement
    currentX += (targetX - currentX) * 0.12;

    // Handle seamless wrapping
    if (halfWidth > 0) {
      if (targetX <= -halfWidth) {
        targetX += halfWidth;
        currentX += halfWidth;
      } else if (targetX > 0) {
        targetX -= halfWidth;
        currentX -= halfWidth;
      }
    }

    // Apply translation style
    marqueeTrack.style.transform = `translate3d(${currentX.toFixed(2)}px, 0, 0)`;

    requestAnimationFrame(updateMarquee);
  }

  // Start the animation loop
  requestAnimationFrame(updateMarquee);
})();

// ============================================
// SWIPABLE HINT ON SCROLL OBSERVER (MOBILE ONLY)
// ============================================
(function () {
  if (typeof window !== 'undefined') {
    const isMobile = window.innerWidth <= 768;
    if (isMobile && typeof IntersectionObserver !== 'undefined') {
      const swipeContainers = document.querySelectorAll('.brands-grid, .trust-grid, .testimonials-carousel, .solar-showcase');
      const swipeObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('swipe-hint');
            swipeObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.15 });

      swipeContainers.forEach(container => {
        swipeObserver.observe(container);
      });
    }
  }
})();

// ============================================
// EV SHOWCASE ACCORDION INTERACTION
// ============================================
(function () {
  const container = document.querySelector('.accordion-container');
  if (!container) return;

  const cards = container.querySelectorAll('.accordion-card');

  // Handle desktop hover interactions
  cards.forEach(card => {
    card.addEventListener('mouseenter', () => {
      if (window.innerWidth > 768) {
        cards.forEach(c => c.classList.remove('active'));
        card.classList.add('active');
      }
    });
  });

  container.addEventListener('mouseleave', () => {
    if (window.innerWidth > 768) {
      cards.forEach(c => c.classList.remove('active'));
      // Optional: keep first card active, or keep all collapsed as default
      // The prompt says "Default State: Each card should be narrow" so collapsing is correct.
    }
  });

  // Handle mobile click/touch interactions
  cards.forEach(card => {
    card.addEventListener('click', (e) => {
      if (window.innerWidth <= 768) {
        // Prevent click if clicking direct link or child interactions that bubble
        if (e.target.closest('.btn-explore')) return;

        const isActive = card.classList.contains('active');
        cards.forEach(c => c.classList.remove('active'));
        if (!isActive) {
          card.classList.add('active');
        }
      }
    });
  });
})();

// ============================================
// SOLAR SOLUTIONS 3D TILT EFFECT
// ============================================
(function () {
  if (typeof window !== 'undefined') {
    const reduceTilt = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = document.querySelectorAll('.solar-redesign-card');
    cards.forEach(card => {
      let tiltFrame = 0;
      let lastX = 0;
      let lastY = 0;

      card.addEventListener('mousemove', (e) => {
        if (window.innerWidth <= 768 || reduceTilt) return;
        lastX = e.clientX;
        lastY = e.clientY;
        if (tiltFrame) return;
        tiltFrame = requestAnimationFrame(() => {
          tiltFrame = 0;
          const rect = card.getBoundingClientRect();
          const x = lastX - rect.left;
          const y = lastY - rect.top;
          const centerX = rect.width / 2;
          const centerY = rect.height / 2;

          const rotateX = ((centerY - y) / centerY) * 3; // Max 3 degrees
          const rotateY = ((x - centerX) / centerX) * 3; // Max 3 degrees

          card.style.transition = 'none';
          card.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-12px)`;
        });
      });

      card.addEventListener('mouseleave', () => {
        if (tiltFrame) {
          cancelAnimationFrame(tiltFrame);
          tiltFrame = 0;
        }
        card.style.transition = 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 300ms cubic-bezier(0.16, 1, 0.3, 1)';
        card.style.transform = 'rotateX(0deg) rotateY(0deg) translateY(0px)';
      });
    });
  }
})();

// ============================================
// WHY CHOOSE US CAROUSEL & INTERACTIVE TRACK
// ============================================
(function () {
  const track = document.getElementById('whyCarouselTrack');
  const container = document.getElementById('whyCarouselContainer');
  const prevBtn = document.getElementById('whyPrevBtn');
  const nextBtn = document.getElementById('whyNextBtn');
  const dots = document.querySelectorAll('.why-dot');
  const cards = document.querySelectorAll('.why-card');

  if (!track || !container || !prevBtn || !nextBtn || cards.length === 0) return;

  let activeIndex = 0; // Default active card (Renewable Energy Specialists)
  const cardWidth = 380;
  const gap = 32;
  
  // Update carousel positioning based on index
  function updateCarousel() {
    if (window.innerWidth <= 768) {
      // Clear inline override styles to let native CSS snap scroll function cleanly
      track.style.transform = '';
      cards.forEach(card => {
        card.style.transform = '';
      });
      return;
    }
    const containerWidth = container.offsetWidth;
    // Calculate the translateX needed to center the active card
    const targetTranslate = (containerWidth / 2) - (cardWidth / 2) - (activeIndex * (cardWidth + gap));
    
    // Apply transform to the track
    track.style.transform = `translate3d(${targetTranslate}px, 0, 0)`;

    // Update active class on cards
    cards.forEach((card, idx) => {
      if (idx === activeIndex) {
        card.classList.add('active');
        // snap active styles
        card.style.transform = 'scale(1.08) translateY(-12px)';
      } else {
        card.classList.remove('active');
        // snap inactive styles
        card.style.transform = 'scale(0.9) translateY(0px)';
      }
    });

    // Update pagination dots
    dots.forEach((dot, idx) => {
      if (idx === activeIndex) {
        dot.classList.add('active');
      } else {
        dot.classList.remove('active');
      }
    });
  }

  // Set event listeners on buttons
  prevBtn.addEventListener('click', () => {
    if (activeIndex > 0) {
      activeIndex--;
      updateCarousel();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (activeIndex < cards.length - 1) {
      activeIndex++;
      updateCarousel();
    }
  });

  // Set event listeners on pagination dots
  dots.forEach(dot => {
    dot.addEventListener('click', () => {
      activeIndex = parseInt(dot.getAttribute('data-index'), 10);
      updateCarousel();
    });
  });

  // Set event listeners on cards (click to make active)
  cards.forEach(card => {
    card.addEventListener('click', () => {
      activeIndex = parseInt(card.getAttribute('data-index'), 10);
      updateCarousel();
    });
  });

  // Handle window resizing
  window.addEventListener('resize', updateCarousel);

  // Initialize carousel position
  setTimeout(updateCarousel, 150);

  // Drag / Swipe support
  let isDragging = false;
  let startX = 0;
  let dragTranslate = 0;
  let baseTranslate = 0;

  container.addEventListener('mousedown', (e) => {
    if (window.innerWidth <= 768) return; // skip mouse drag on mobile
    if (e.target.closest('button')) return;
    isDragging = true;
    startX = e.clientX;
    const containerWidth = container.offsetWidth;
    baseTranslate = (containerWidth / 2) - (cardWidth / 2) - (activeIndex * (cardWidth + gap));
    container.style.cursor = 'grabbing';
    track.style.transition = 'none'; // disable transition
  });

  window.addEventListener('mousemove', (e) => {
    if (window.innerWidth <= 768) return;
    if (!isDragging) return;
    const currentX = e.clientX;
    const diff = currentX - startX;
    dragTranslate = baseTranslate + diff;
    track.style.transform = `translate3d(${dragTranslate}px, 0, 0)`;
  });

  window.addEventListener('mouseup', (e) => {
    if (window.innerWidth <= 768) return;
    if (!isDragging) return;
    isDragging = false;
    container.style.cursor = 'grab';
    track.style.transition = 'transform 600ms cubic-bezier(0.25, 1, 0.5, 1)';
    
    const diff = e.clientX - startX;
    const threshold = 100;
    if (diff < -threshold && activeIndex < cards.length - 1) {
      activeIndex++;
    } else if (diff > threshold && activeIndex > 0) {
      activeIndex--;
    }
    updateCarousel();
  });

  // Touch support for mobile
  container.addEventListener('touchstart', (e) => {
    if (window.innerWidth <= 768) return; // use native scroll-snap swipe on mobile
    isDragging = true;
    startX = e.touches[0].clientX;
    const containerWidth = container.offsetWidth;
    baseTranslate = (containerWidth / 2) - (cardWidth / 2) - (activeIndex * (cardWidth + gap));
    track.style.transition = 'none';
  });

  container.addEventListener('touchmove', (e) => {
    if (window.innerWidth <= 768) return;
    if (!isDragging) return;
    const currentX = e.touches[0].clientX;
    const diff = currentX - startX;
    dragTranslate = baseTranslate + diff;
    track.style.transform = `translate3d(${dragTranslate}px, 0, 0)`;
  });

  container.addEventListener('touchend', (e) => {
    if (window.innerWidth <= 768) return;
    if (!isDragging) return;
    isDragging = false;
    track.style.transition = 'transform 600ms cubic-bezier(0.25, 1, 0.5, 1)';
    const diff = e.changedTouches[0].clientX - startX;
    const threshold = 80;
    if (diff < -threshold && activeIndex < cards.length - 1) {
      activeIndex++;
    } else if (diff > threshold && activeIndex > 0) {
      activeIndex--;
    }
    updateCarousel();
  });
})();

// ============================================
// WHY CHOOSE US 3D TILT EFFECT
// ============================================
(function () {
  if (typeof window !== 'undefined') {
    const reduceTilt = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = document.querySelectorAll('.why-card');
    cards.forEach(card => {
      let tiltFrame = 0;
      let lastX = 0;
      let lastY = 0;

      card.addEventListener('mousemove', (e) => {
        if (window.innerWidth <= 768 || reduceTilt) return;
        lastX = e.clientX;
        lastY = e.clientY;
        if (tiltFrame) return;
        tiltFrame = requestAnimationFrame(() => {
          tiltFrame = 0;
          const rect = card.getBoundingClientRect();
          const x = lastX - rect.left;
          const y = lastY - rect.top;
          const centerX = rect.width / 2;
          const centerY = rect.height / 2;

          const rotateX = ((centerY - y) / centerY) * 3;
          const rotateY = ((x - centerX) / centerX) * 3;

          card.style.transition = 'none';
          const isActive = card.classList.contains('active');
          const lift = isActive ? -16 : -6;

          card.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(${lift}px) scale(${isActive ? 1.08 : 0.9})`;
        });
      });

      card.addEventListener('mouseleave', () => {
        if (tiltFrame) {
          cancelAnimationFrame(tiltFrame);
          tiltFrame = 0;
        }
        card.style.transition = 'transform 500ms cubic-bezier(0.25, 1, 0.5, 1), box-shadow 500ms cubic-bezier(0.25, 1, 0.5, 1)';
        const isActive = card.classList.contains('active');
        if (isActive) {
          card.style.transform = 'rotateX(0deg) rotateY(0deg) translateY(-12px) scale(1.08)';
        } else {
          card.style.transform = 'rotateX(0deg) rotateY(0deg) translateY(0px) scale(0.9)';
        }
      });
    });
  }
})();

// ============================================
// SOLAR SOLUTIONS LUXURY MOUSE LIGHTING REFLECTION
// ============================================
(function () {
  if (typeof window !== 'undefined') {
    const reduceGlow = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = document.querySelectorAll('.solar-story-glass-card');
    cards.forEach(card => {
      let glowFrame = 0;
      let lastX = 0;
      let lastY = 0;

      card.addEventListener('mousemove', (e) => {
        if (reduceGlow) return;
        lastX = e.clientX;
        lastY = e.clientY;
        if (glowFrame) return;
        glowFrame = requestAnimationFrame(() => {
          glowFrame = 0;
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mouse-x', `${lastX - rect.left}px`);
          card.style.setProperty('--mouse-y', `${lastY - rect.top}px`);
        });
      });
    });
  }
})();

// ============================================
// PANELS & INVERTERS GLOWING STARS BACKGROUND
// ============================================
(function () {
  if (typeof window !== 'undefined') {
    // The star field is decorative. Only animate it while the brands
    // section is on screen so it never costs frames elsewhere on the page.
    let starsInView = false;
    const brandsSection = document.getElementById('brands');
    if (brandsSection && 'IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        starsInView = entries[0].isIntersecting;
      }, { rootMargin: '240px 0px' }).observe(brandsSection);
    } else {
      starsInView = true;
    }

    const initStars = () => {
      const cards = document.querySelectorAll('.brands-card');
      cards.forEach(card => {
        // Prevent double initialization
        if (card.querySelector('.bs-stars-grid')) return;

        const brandColor = card.getAttribute('data-color') || 'rgba(34, 197, 94, 0.6)';
        card.style.setProperty('--glow-color', brandColor);

        const grid = document.createElement('div');
        grid.className = 'bs-stars-grid';

        const numStars = 108;
        const stars = [];

        for (let i = 0; i < numStars; i++) {
          const container = document.createElement('div');
          container.className = 'bs-star-container';

          const star = document.createElement('div');
          star.className = 'bs-star';

          const glow = document.createElement('div');
          glow.className = 'bs-glow';

          container.appendChild(star);
          container.appendChild(glow);
          grid.appendChild(container);
          stars.push(star);
        }

        card.appendChild(grid);

        // Hover Effect Stagger Ripple
        card.addEventListener('mouseenter', () => {
          card.classList.add('is-hovered');
          stars.forEach((star, idx) => {
            const delay = (idx * 0.005).toFixed(3);
            star.style.transitionDelay = `${delay}s`;
            const glow = star.nextElementSibling;
            if (glow) glow.style.transitionDelay = `${delay}s`;
            star.classList.add('is-glowing');
          });
        });

        card.addEventListener('mouseleave', () => {
          card.classList.remove('is-hovered');
          stars.forEach(star => {
            star.style.transitionDelay = '';
            const glow = star.nextElementSibling;
            if (glow) glow.style.transitionDelay = '';
            star.classList.remove('is-glowing');
          });
        });

        // Periodic random stars glowing (Idle animation)
        setInterval(() => {
          if (!starsInView || document.hidden) return;
          if (card.classList.contains('is-hovered')) return;

          // Select 5 random stars
          const selectedIdxs = [];
          while (selectedIdxs.length < 5) {
            const r = Math.floor(Math.random() * numStars);
            if (!selectedIdxs.includes(r)) {
              selectedIdxs.push(r);
            }
          }

          selectedIdxs.forEach(idx => {
            const star = stars[idx];
            if (!star) return;
            const delay = (idx % 10) * 0.08;
            star.style.transitionDelay = `${delay}s`;
            const glow = star.nextElementSibling;
            if (glow) glow.style.transitionDelay = `${delay}s`;

            star.classList.add('is-glowing');

            setTimeout(() => {
              if (!card.classList.contains('is-hovered')) {
                star.classList.remove('is-glowing');
                star.style.transitionDelay = '';
                if (glow) glow.style.transitionDelay = '';
              }
            }, 2000);
          });
        }, 3000);
      });
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initStars);
    } else {
      initStars();
    }
  }
})();


// ============================================
// EV CHARGER GALLERY SHOWCASE
// ============================================
(() => {
  function initEvGallery() {
    const wrapper = document.getElementById('evShowcaseWrapper');
    const mainImg = document.getElementById('evShowcaseMainImg');
    const titleEl = document.getElementById('evIndicatorTitle');
    const subEl = document.getElementById('evIndicatorSub');
    const prevBtn = document.getElementById('evGalleryPrev');
    const nextBtn = document.getElementById('evGalleryNext');
    const thumbs = Array.from(document.querySelectorAll('#evGalleryThumbs .ev-thumb-btn'));

    if (!wrapper || !mainImg || thumbs.length === 0) return;

    let activeIndex = 0;
    let autoTimer = null;
    let galleryInView = true;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Only cycle (and preload) while the showroom is actually on screen.
    const showcaseSection = document.getElementById('ev-showcase');
    if (showcaseSection && 'IntersectionObserver' in window) {
      galleryInView = false;
      new IntersectionObserver((entries) => {
        const visible = entries[0].isIntersecting;
        galleryInView = visible;
        if (!visible) return;
        // Warm the gallery images once, off the scroll path.
        const warm = () => {
          thumbs.forEach((t) => {
            if (!t.dataset.src) return;
            const pre = new Image();
            pre.decoding = 'async';
            pre.src = t.dataset.src;
          });
        };
        if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 800 });
        else setTimeout(warm, 120);
      }, { rootMargin: '400px 0px' }).observe(showcaseSection);
    }

    function selectSlide(idx) {
      activeIndex = (idx + thumbs.length) % thumbs.length;
      const btn = thumbs[activeIndex];
      const nextSrc = btn.dataset.src;
      const nextAlt = btn.dataset.alt || '';
      const nextFit = btn.dataset.fit || 'cover';

      thumbs.forEach((t, i) => {
        const isActive = i === activeIndex;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      mainImg.style.opacity = '0.35';
      setTimeout(() => {
        mainImg.src = nextSrc;
        mainImg.alt = nextAlt;
        mainImg.classList.toggle('is-contain', nextFit === 'contain');
        mainImg.style.opacity = '1';
      }, 120);

      if (titleEl && btn.dataset.title) titleEl.textContent = btn.dataset.title;
      if (subEl && btn.dataset.sub) subEl.textContent = btn.dataset.sub;
    }

    function stopAuto() {
      if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
      }
    }

    function startAuto() {
      if (prefersReducedMotion) return;
      stopAuto();
      autoTimer = setInterval(() => {
        if (!galleryInView || document.hidden) return;
        selectSlide(activeIndex + 1);
      }, 5000);
    }

    thumbs.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        stopAuto();
        selectSlide(idx);
      });
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        stopAuto();
        selectSlide(activeIndex - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        stopAuto();
        selectSlide(activeIndex + 1);
      });
    }

    wrapper.addEventListener('mouseenter', stopAuto);
    wrapper.addEventListener('mouseleave', startAuto);

    startAuto();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initEvGallery);
  } else {
    initEvGallery();
  }
})();


// ============================================
// SOLAR PANEL CLEANING — FULL-BLEED COMPARISON
// ============================================
(() => {
  function initPanelCleaning() {
    const section = document.getElementById('panel-cleaning');
    const handle = document.getElementById('panelCleaningHandle');
    if (!section || !handle) return;

    const percentEl = document.getElementById('panelCleaningPercent');
    let divider = 55;
    let dragging = false;

    function clamp(value) {
      return Math.max(0, Math.min(100, value));
    }

    function render(value) {
      divider = clamp(value);
      const clean = 100 - divider;
      const roundedClean = Math.round(clean);
      const roundedDivider = Math.round(divider);

      section.style.setProperty('--divider', divider + '%');
      if (percentEl) percentEl.textContent = roundedClean;
      handle.setAttribute('aria-valuenow', roundedDivider);
      handle.setAttribute('aria-valuetext', roundedClean + '% cleaned');
    }

    function dividerFromPointer(event) {
      const rect = section.getBoundingClientRect();
      if (!rect.width) return divider;
      return ((event.clientX - rect.left) / rect.width) * 100;
    }

    section.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.target.closest('a, button, input, textarea, select, [role="button"]')) return;

      dragging = true;
      section.classList.add('is-dragging');
      if (section.setPointerCapture) {
        try {
          section.setPointerCapture(event.pointerId);
        } catch (error) {
          /* Pointer capture can fail if the pointer is already released. */
        }
      }

      render(dividerFromPointer(event));
      if (event.pointerType === 'mouse') event.preventDefault();
      if (event.pointerType !== 'touch') {
        try {
          handle.focus({ preventScroll: true });
        } catch (error) {
          /* Older browsers may not support focus options. */
        }
      }
    });

    section.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      render(dividerFromPointer(event));
    });

    function stopDragging(event) {
      if (!dragging) return;

      dragging = false;
      section.classList.remove('is-dragging');
      if (section.hasPointerCapture && section.hasPointerCapture(event.pointerId)) {
        section.releasePointerCapture(event.pointerId);
      }
    }

    section.addEventListener('pointerup', stopDragging);
    section.addEventListener('pointercancel', stopDragging);

    handle.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 10 : 2;

      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowUp':
          render(divider + step);
          break;
        case 'ArrowLeft':
        case 'ArrowDown':
          render(divider - step);
          break;
        case 'Home':
          render(0);
          break;
        case 'End':
          render(100);
          break;
        default:
          return;
      }

      event.preventDefault();
    });

    render(divider);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPanelCleaning);
  } else {
    initPanelCleaning();
  }
})();

// ============================================
// SOLINTEG — SCROLL-DRIVEN EXPLODED VIEW
// 240 frames (24 fps) extracted from
// public/images/gemini_generated_video_01d401fc.mp4
// ============================================
(function () {
  const section = document.getElementById('solinteg');
  const track = document.getElementById('inverterTrack');
  const stage = document.getElementById('inverterStage');
  const canvas = document.getElementById('inverterCanvas');
  if (!section || !track || !stage || !canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const FRAME_COUNT = 240;
  const LAST = FRAME_COUNT - 1;
  const frames = new Array(FRAME_COUNT).fill(null);
  const framePath = (i) => `images/solinteg-sequence/frame-${String(i + 1).padStart(4, '0')}.webp`;

  const chapterEls = {
    intro: section.querySelector('[data-chapter="intro"]'),
    exploded: section.querySelector('[data-chapter="exploded"]'),
    engineering: section.querySelector('[data-chapter="engineering"]'),
    ready: section.querySelector('[data-chapter="ready"]')
  };
  const partEls = Array.from(section.querySelectorAll('.inverter-parts li'));
  const metricEls = Array.from(section.querySelectorAll('.inverter-metric'));
  const railEls = Array.from(section.querySelectorAll('[data-rail]'));

  const hudBar = document.getElementById('inverterBar');
  const hudPercent = document.getElementById('inverterPercent');
  const hudPhase = document.getElementById('inverterPhase');
  const navbar = document.getElementById('navbar');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motionQuery.matches) {
    section.classList.add('is-static');
    if (navbar) {
      const syncStaticNav = () => {
        const r = section.getBoundingClientRect();
        navbar.classList.toggle('on-dark', r.top <= 96 && r.bottom > 96);
      };
      syncStaticNav();
      window.addEventListener('scroll', syncStaticNav, { passive: true });
    }
    return;
  }

  let stageW = 0;
  let stageH = 0;
  let trackHeight = 0;
  let pinnedHeight = 0;
  let splitLayout = true;
  let displayProgress = 0;
  let targetProgress = 0;
  let initialized = false;
  let lastFrame = -1;
  let lastPhase = '';
  let lastPercent = -1;
  let lastRail = -1;
  let pointerX = 0;
  let pointerY = 0;
  let smoothX = 0;
  let smoothY = 0;
  let dirty = true;
  let lastTime = performance.now();
  let lastUIProgress = -1;
  let wasOnDark = false;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const seg = (p, a, b) => clamp01((p - a) / (b - a));
  const smooth = (t) => t * t * (3 - 2 * t);

  function resize() {
    const w = canvas.clientWidth || section.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    stageW = w;
    stageH = h;
    trackHeight = track.offsetHeight;
    pinnedHeight = stage.clientHeight || h;
    splitLayout = window.matchMedia('(min-width: 1024px)').matches;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  }

  function frameForProgress(p) {
    if (p <= 0.15) return LAST;
    if (p < 0.45) {
      const t = smooth(seg(p, 0.15, 0.45));
      return LAST * (1 - t);
    }
    if (p < 0.62) return 0;
    if (p < 0.9) {
      const t = smooth(seg(p, 0.62, 0.9));
      return LAST * t;
    }
    return LAST;
  }

  function nearestLoaded(index) {
    for (let d = 0; d < FRAME_COUNT; d++) {
      const a = index - d;
      if (a >= 0 && frames[a] && frames[a].complete && frames[a].naturalWidth) return frames[a];
      const b = index + d;
      if (b < FRAME_COUNT && frames[b] && frames[b].complete && frames[b].naturalWidth) return frames[b];
    }
    return null;
  }

  function draw() {
    const img = nearestLoaded(Math.round(frameForProgress(displayProgress)));
    if (!img) return;

    const w = stageW;
    const h = stageH;
    const f = Math.max(0, Math.min(LAST, frameForProgress(displayProgress)));
    const assembled = f / LAST;

    let zoom;
    let cx;
    let cy;

    if (splitLayout) {
      zoom = 1 + assembled * 0.06;
      cx = w * 0.665 + smoothX;
      cy = h * 0.475 + smoothY;
    } else {
      zoom = 1.45 + 0.75 * Math.pow(assembled, 3);
      const maxHeightZoom = (h * 0.58) / (w * 9 / 16);
      zoom = Math.min(zoom, Math.max(0.5, maxHeightZoom));
      cx = w / 2 + smoothX * 0.4;
      cy = h * 0.34 + smoothY * 0.4;
    }

    // Scroll-linked camera life: a slow push-in on the intro and a drift
    // across the fully exploded hold. Never runs on its own.
    const introPush = 1 + 0.055 * smooth(seg(displayProgress, 0, 0.15));
    const holdDrift = 1 + 0.025 * smooth(seg(displayProgress, 0.45, 0.62));
    zoom *= introPush * holdDrift;

    let scale = Math.min((h * 0.88) / 720, (w * 0.76) / 1280) * zoom;
    if (!splitLayout) scale = (w / 1280) * zoom;

    const drawW = 1280 * scale;
    const drawH = 720 * scale;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);

    if (!canvas.classList.contains('is-ready')) canvas.classList.add('is-ready');
    lastFrame = Math.round(f);
  }

  function setChapter(el, opacity) {
    if (!el) return;
    el.style.opacity = opacity.toFixed(3);
    el.style.setProperty('--chapter-y', `${((1 - opacity) * 18).toFixed(1)}px`);
    const active = opacity > 0.5;
    el.classList.toggle('is-active', active);
    el.setAttribute('aria-hidden', active ? 'false' : 'true');
  }

  function renderUI(p) {
    const introOp = 1 - seg(p, 0.1, 0.16);
    const explodedOp = Math.min(seg(p, 0.17, 0.23), 1 - seg(p, 0.42, 0.47));
    const engineeringOp = Math.min(seg(p, 0.47, 0.52), 1 - seg(p, 0.6, 0.65));
    const readyOp = seg(p, 0.76, 0.82);

    setChapter(chapterEls.intro, introOp);
    setChapter(chapterEls.exploded, explodedOp);
    setChapter(chapterEls.engineering, engineeringOp);
    setChapter(chapterEls.ready, readyOp);

    partEls.forEach((el, i) => {
      const op = seg(p, 0.2 + i * 0.028, 0.25 + i * 0.028);
      el.style.opacity = op.toFixed(3);
      el.style.transform = `translate3d(0, ${(8 * (1 - op)).toFixed(1)}px, 0)`;
    });

    metricEls.forEach((el, i) => {
      const op = seg(p, 0.47 + i * 0.01, 0.5 + i * 0.01);
      el.style.opacity = op.toFixed(3);
      el.style.transform = `translate3d(0, ${(10 * (1 - op)).toFixed(1)}px, 0)`;
    });

    let railIndex = 0;
    if (p >= 0.72) railIndex = 3;
    else if (p >= 0.46) railIndex = 2;
    else if (p >= 0.17) railIndex = 1;
    if (railIndex !== lastRail) {
      railEls.forEach((el, i) => el.classList.toggle('is-active', i === railIndex));
      lastRail = railIndex;
    }

    const percent = Math.round(p * 100);
    if (percent !== lastPercent && hudPercent) {
      hudPercent.textContent = String(percent).padStart(3, '0');
      lastPercent = percent;
    }

    if (hudBar) hudBar.style.transform = `scaleX(${p.toFixed(4)})`;

    let phase = 'Assembled';
    if (p >= 0.9) phase = 'System ready';
    else if (p >= 0.62) phase = 'Reassembling';
    else if (p >= 0.45) phase = 'Exploded view';
    else if (p >= 0.15) phase = 'Disassembling';
    if (phase !== lastPhase && hudPhase) {
      hudPhase.textContent = phase;
      lastPhase = phase;
    }
  }

  function tick(now) {
    const dt = Math.min(64, now - lastTime) || 16;
    lastTime = now;

    const rect = track.getBoundingClientRect();
    const distance = Math.max(1, trackHeight - pinnedHeight);
    targetProgress = clamp01(-rect.top / distance);

    // Keep the fixed nav readable while this dark section sits beneath it.
    const onDark = rect.top <= 96 && rect.bottom > 96;
    if (onDark !== wasOnDark) {
      wasOnDark = onDark;
      if (navbar) navbar.classList.toggle('on-dark', onDark);
    }

    const nearViewport = rect.bottom > -160 && rect.top < window.innerHeight + 160;
    if (!nearViewport) {
      if (!initialized || displayProgress !== targetProgress) {
        initialized = true;
        displayProgress = targetProgress;
        if (Math.abs(displayProgress - lastUIProgress) > 0.0001) {
          draw();
          renderUI(displayProgress);
          lastUIProgress = displayProgress;
          dirty = false;
        }
      }
      requestAnimationFrame(tick);
      return;
    }

    if (!initialized) {
      displayProgress = targetProgress;
      initialized = true;
    }

    const factor = 1 - Math.exp((-dt / 1000) * 9);
    displayProgress += (targetProgress - displayProgress) * factor;
    if (Math.abs(targetProgress - displayProgress) < 0.0004) displayProgress = targetProgress;

    smoothX += (pointerX - smoothX) * 0.06;
    smoothY += (pointerY - smoothY) * 0.06;

    if (Math.abs(pointerX - smoothX) > 0.05 || Math.abs(pointerY - smoothY) > 0.05) {
      dirty = true;
    }

    const frameNow = Math.round(frameForProgress(displayProgress));
    if (frameNow !== lastFrame || dirty) {
      draw();
      dirty = false;
    }

    if (Math.abs(displayProgress - lastUIProgress) > 0.0002) {
      renderUI(displayProgress);
      lastUIProgress = displayProgress;
    }
    requestAnimationFrame(tick);
  }

  // --- Progressive frame preloading ---
  const order = [];
  const seen = new Set();
  const push = (i) => {
    if (i >= 0 && i < FRAME_COUNT && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  };
  push(LAST);
  push(0);
  [16, 8, 4, 2, 1].forEach((step) => {
    for (let i = LAST; i >= 0; i -= step) push(i);
  });

  let cursor = 0;
  let loading = false;

  function scheduleNext(fn) {
    if (document.hidden) {
      setTimeout(fn, 500);
    } else if ('requestIdleCallback' in window) {
      window.requestIdleCallback(fn, { timeout: 250 });
    } else {
      setTimeout(fn, 48);
    }
  }

  function loadBatch() {
    if (cursor >= order.length) return;
    loading = true;
    const batch = order.slice(cursor, cursor + 6);
    cursor += 6;
    let pending = batch.length;
    const done = () => {
      pending -= 1;
      dirty = true;
      if (pending === 0) scheduleNext(loadBatch);
    };
    batch.forEach((i) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = done;
      img.onerror = done;
      img.src = framePath(i);
      frames[i] = img;
    });
  }

  function startLoading() {
    if (loading) return;
    loadBatch();
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        startLoading();
      }
    }, { rootMargin: '2400px 0px' });
    observer.observe(section);
  } else {
    startLoading();
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', (e) => {
    if (!splitLayout) return;
    pointerX = ((e.clientX / window.innerWidth) - 0.5) * 18;
    pointerY = ((e.clientY / window.innerHeight) - 0.5) * 12;
  }, { passive: true });

  resize();
  window.requestAnimationFrame(tick);
})();
