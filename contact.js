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
    // Replace with your deployed Google Apps Script Web App URL (ending in /exec)
    var CONTACT_ENDPOINT =
      'https://script.google.com/macros/s/AKfycbzBBG_AXpVWpST29QGGLGdCGklYQ3FIy-rjlgGAdoffBwswaULacRkqei_vT2_SeWA/exec';
    var CONTACT_ENDPOINT_PLACEHOLDER = 'REPLACE_WITH_YOUR_CONTACT_DEPLOYMENT_ID';

    var contactForm = document.getElementById('contactForm');
    if (contactForm) {
      var isSubmitting = false;
      var requestId = '';

      function makeRequestId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
          return window.crypto.randomUUID();
        }
        return 'inq-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
      }

      var statusEl = document.createElement('p');
      statusEl.className = 'contact-form-status';
      statusEl.setAttribute('aria-live', 'polite');
      statusEl.style.marginTop = '12px';
      statusEl.style.fontSize = '0.92rem';
      statusEl.style.display = 'none';
      contactForm.appendChild(statusEl);

      function showStatus(msg, isError) {
        statusEl.textContent = msg;
        statusEl.style.color = isError ? '#c62828' : '#2e7d32';
        statusEl.style.display = msg ? 'block' : 'none';
      }

      contactForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (isSubmitting) return;

        var submitBtn = contactForm.querySelector('.form-submit');
        if (!submitBtn || submitBtn.disabled) return;

        var name = (document.getElementById('contactName').value || '').trim();
        var phone = (document.getElementById('contactPhone').value || '').trim();
        var email = (document.getElementById('contactEmail').value || '').trim();
        var service = (document.getElementById('contactService').value || '').trim();
        var message = (document.getElementById('contactMessage').value || '').trim();

        if (!name || !phone || !email || !service || !message) {
          showStatus('Please fill in all required fields.', true);
          return;
        }

        var phoneDigits = phone.replace(/\D/g, '');
        if (phoneDigits.length < 7 || phoneDigits.length > 15) {
          showStatus('Please enter a valid phone number.', true);
          return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
          showStatus('Please enter a valid email address.', true);
          return;
        }

        if (CONTACT_ENDPOINT.indexOf(CONTACT_ENDPOINT_PLACEHOLDER) !== -1) {
          showStatus('Contact form endpoint is not configured yet.', true);
          return;
        }

        if (!requestId) requestId = makeRequestId();

        var originalText = submitBtn.textContent;
        isSubmitting = true;
        showStatus('', false);
        submitBtn.textContent = 'Sending...';
        submitBtn.style.opacity = '0.7';
        submitBtn.disabled = true;

        var params = new URLSearchParams({
          name: name,
          phone: phone,
          email: email,
          service: service,
          message: message,
          requestId: requestId,
          source: 'flyby-website-contact'
        });

        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timeoutId = controller
          ? window.setTimeout(function () { controller.abort(); }, 30000)
          : null;

        fetch(CONTACT_ENDPOINT, {
          method: 'POST',
          body: params,
          redirect: 'follow',
          signal: controller ? controller.signal : undefined
        })
          .then(function (response) {
            return response.json().catch(function () { return null; }).then(function (data) {
              if (!response.ok || !data || data.ok !== true || !data.inquiry || !data.inquiry.inquiryId) {
                var errMsg = (data && data.error) ? data.error : 'Unable to send your message right now. Please try again.';
                throw new Error(errMsg);
              }
              return data.inquiry;
            });
          })
          .then(function (inquiry) {
            submitBtn.textContent = '✓ Message Sent!';
            submitBtn.style.background = '#2e7d32';
            submitBtn.style.opacity = '1';
            showStatus('Thank you! Your inquiry ID is ' + inquiry.inquiryId + '.', false);
            requestId = '';

            window.setTimeout(function () {
              contactForm.reset();
              submitBtn.textContent = originalText;
              submitBtn.style.background = '';
              submitBtn.disabled = false;
              isSubmitting = false;
            }, 3000);
          })
          .catch(function (err) {
            var msg = err && err.name === 'AbortError'
              ? 'Request timed out. Please try again.'
              : (err && err.message) || 'Unable to send your message right now.';
            showStatus(msg, true);
            submitBtn.textContent = originalText;
            submitBtn.style.opacity = '1';
            submitBtn.disabled = false;
            isSubmitting = false;
          })
          .finally(function () {
            if (timeoutId) window.clearTimeout(timeoutId);
          });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContactPage);
  } else {
    initContactPage();
  }
})();
