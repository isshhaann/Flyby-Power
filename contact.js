/* ============================================
   FLYBY POWER — Contact Page
   Navbar · mobile menu · smooth scroll (Lenis) ·
   scroll reveals · contact form · back to top
   ============================================ */

(function () {
  'use strict';

  function initContactPage() {
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // Lucide icons
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }

    // Decode images off the main thread
    Array.prototype.forEach.call(document.querySelectorAll('img'), function (img) {
      if (!img.decoding) img.decoding = 'async';
    });

    // ============================================
    // SMOOTH SCROLL (Lenis, skipped for reduced motion)
    // ============================================
    var lenis = null;
    if (typeof Lenis !== 'undefined' && !reduceMotion) {
      lenis = new Lenis({
        duration: 1.15,
        easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
        orientation: 'vertical',
        gestureOrientation: 'vertical',
        smoothWheel: true,
        wheelMultiplier: 1,
        touchMultiplier: 1.6
      });

      function raf(time) {
        lenis.raf(time);
        window.requestAnimationFrame(raf);
      }
      window.requestAnimationFrame(raf);
    }

    // ============================================
    // NAVBAR + BACK TO TOP
    // ============================================
    var navbar = document.getElementById('navbar');
    var navLinks = document.getElementById('navLinks');
    var navHamburger = document.getElementById('navHamburger');
    var navOverlay = document.getElementById('navOverlay');
    var backToTop = document.getElementById('backToTop');

    var scrollTicking = false;
    function updateOnScroll() {
      scrollTicking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      if (navbar) navbar.classList.toggle('scrolled', y > 50);
      if (backToTop) backToTop.classList.toggle('visible', y > 600);
    }
    window.addEventListener('scroll', function () {
      if (scrollTicking) return;
      scrollTicking = true;
      window.requestAnimationFrame(updateOnScroll);
    }, { passive: true });
    updateOnScroll();

    // Mobile menu
    function closeMenu() {
      if (!navLinks) return;
      if (navHamburger) navHamburger.classList.remove('active');
      navLinks.classList.remove('active');
      if (navOverlay) navOverlay.classList.remove('active');
      document.body.style.overflow = '';
    }

    if (navHamburger && navLinks) {
      navHamburger.addEventListener('click', function () {
        var willOpen = !navLinks.classList.contains('active');
        navHamburger.classList.toggle('active', willOpen);
        navLinks.classList.toggle('active', willOpen);
        if (navOverlay) navOverlay.classList.toggle('active', willOpen);
        document.body.style.overflow = willOpen ? 'hidden' : '';
      });
    }

    if (navOverlay) {
      navOverlay.addEventListener('click', closeMenu);
    }

    if (navLinks) {
      Array.prototype.forEach.call(navLinks.querySelectorAll('a'), function (link) {
        link.addEventListener('click', closeMenu);
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeMenu();
    });

    if (backToTop) {
      backToTop.addEventListener('click', function () {
        if (lenis) {
          lenis.scrollTo(0, { duration: 1.1 });
        } else {
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
      });
    }

    // In-page anchor links (placeholder "#" links are simply kept inert)
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="#"]'), function (anchor) {
      anchor.addEventListener('click', function (event) {
        var href = anchor.getAttribute('href');
        event.preventDefault();
        if (!href || href === '#') return;

        var target = null;
        try {
          target = document.querySelector(href);
        } catch (error) {
          target = null;
        }
        if (!target) return;

        closeMenu();
        if (lenis) {
          lenis.scrollTo(target, { offset: -96, duration: 1.1 });
        } else {
          var top = target.getBoundingClientRect().top + (window.scrollY || window.pageYOffset) - 96;
          window.scrollTo({ top: top, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
      });
    });

    // ============================================
    // SCROLL REVEAL ANIMATIONS
    // ============================================
    var revealElements = document.querySelectorAll('.reveal, .reveal-left, .reveal-right, .reveal-scale');
    if (!('IntersectionObserver' in window) || reduceMotion) {
      Array.prototype.forEach.call(revealElements, function (el) {
        el.classList.add('visible');
      });
    } else {
      var revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            revealObserver.unobserve(entry.target);
          }
        });
      }, {
        threshold: 0.05,
        rootMargin: '0px 0px -30px 0px'
      });

      Array.prototype.forEach.call(revealElements, function (el) {
        revealObserver.observe(el);
      });
    }

    // ============================================
    // CONTACT FORM
    // ============================================
    var contactForm = document.getElementById('contactForm');
    if (contactForm) {
      contactForm.addEventListener('submit', function (event) {
        event.preventDefault();

        var submitBtn = contactForm.querySelector('.form-submit');
        if (!submitBtn || submitBtn.disabled) return;

        var originalText = submitBtn.textContent;

        submitBtn.textContent = 'Sending...';
        submitBtn.style.opacity = '0.7';
        submitBtn.disabled = true;

        window.setTimeout(function () {
          submitBtn.textContent = '✓ Message Sent!';
          submitBtn.style.background = '#2e7d32';
          submitBtn.style.opacity = '1';

          window.setTimeout(function () {
            contactForm.reset();
            submitBtn.textContent = originalText;
            submitBtn.style.background = '';
            submitBtn.disabled = false;
          }, 3000);
        }, 1500);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContactPage);
  } else {
    initContactPage();
  }
})();
