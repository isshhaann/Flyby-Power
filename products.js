/* =============================================
   FLYBY POWER — products.js
   Category filter · Sort · Mobile nav · Lucide
   ============================================= */

(function () {
  'use strict';

  // Init Lucide icons
  if (window.lucide) lucide.createIcons();

  /* -------- Homepage Navbar behavior (sticky frosted glass + mobile menu) -------- */
  const navbar       = document.getElementById('navbar');
  const navLinks     = document.getElementById('navLinks');
  const navHamburger = document.getElementById('navHamburger');
  const navOverlay   = document.getElementById('navOverlay');

  if (navbar) {
    let navTick = false;
    const handleScroll = () => {
      if (navTick) return;
      navTick = true;
      requestAnimationFrame(() => {
        navbar.classList.toggle('scrolled', window.scrollY > 50);
        navTick = false;
      });
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
  }

  if (navHamburger && navLinks) {
    navHamburger.addEventListener('click', () => {
      navHamburger.classList.toggle('active');
      navLinks.classList.toggle('active');
      if (navOverlay) navOverlay.classList.toggle('active');
      document.body.style.overflow = navLinks.classList.contains('active') ? 'hidden' : '';
    });
  }

  if (navOverlay) {
    navOverlay.addEventListener('click', () => {
      if (navHamburger) navHamburger.classList.remove('active');
      if (navLinks) navLinks.classList.remove('active');
      navOverlay.classList.remove('active');
      document.body.style.overflow = '';
    });
  }

  /* -------- Category & Sort Filter Engine -------- */
  let activeCat  = 'all';
  let activeSort = 'new';

  const cards             = Array.from(document.querySelectorAll('.shop-card'));
  const modalCatChips     = document.querySelectorAll('.shop-modal-chip');
  const modalSortChips    = document.querySelectorAll('.shop-modal-sort-chip');
  const activeFilterBadge = document.getElementById('activeFilterBadge');
  const resultsCount      = document.getElementById('resultsCount');

  const catNames = {
    all: 'All',
    panel: 'Panels',
    inverter: 'Inverters',
    battery: 'Batteries',
    ev: 'EV Chargers',
    mounting: 'Mounting',
    accessory: 'Accessories'
  };

  function applyFilter() {
    let visibleCount = 0;
    cards.forEach(card => {
      const cat  = card.dataset.cat;
      const sort = card.dataset.sort;

      const catMatch  = activeCat  === 'all' || cat  === activeCat;
      const sortMatch = activeSort === 'new'  || sort === activeSort;

      const visible = catMatch && sortMatch;
      card.classList.toggle('hidden', !visible);
      if (visible) visibleCount++;
    });

    if (resultsCount) {
      resultsCount.textContent = `Showing ${visibleCount} Product${visibleCount !== 1 ? 's' : ''}`;
    }
  }

  function syncAllUI() {
    modalCatChips.forEach(chip => chip.classList.toggle('active', chip.dataset.cat === activeCat));
    modalSortChips.forEach(chip => chip.classList.toggle('active', chip.dataset.sort === activeSort));

    if (activeFilterBadge) {
      activeFilterBadge.textContent = catNames[activeCat] || 'All';
    }
  }

  // Modal Category Chips
  modalCatChips.forEach(chip => {
    chip.addEventListener('click', () => {
      activeCat = chip.dataset.cat;
      syncAllUI();
      applyFilter();
    });
  });

  // Modal Sort Chips
  modalSortChips.forEach(chip => {
    chip.addEventListener('click', () => {
      activeSort = chip.dataset.sort;
      syncAllUI();
      applyFilter();
    });
  });

  /* -------- Filter Modal / Drawer Handlers -------- */
  const filterModal     = document.getElementById('shopFilterModal');
  const openFilterModal = document.getElementById('openFilterModal');
  const closeFilterBtn  = document.getElementById('closeFilterModal');
  const closeBackdrop   = document.getElementById('closeFilterModalBackdrop');
  const applyModalBtn   = document.getElementById('applyModalFilters');
  const resetModalBtn   = document.getElementById('resetModalFilters');

  function openModal() {
    if (filterModal) filterModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    if (filterModal) filterModal.classList.remove('open');
    document.body.style.overflow = '';
  }

  if (openFilterModal) openFilterModal.addEventListener('click', openModal);
  if (closeFilterBtn) closeFilterBtn.addEventListener('click', closeModal);
  if (closeBackdrop) closeBackdrop.addEventListener('click', closeModal);
  if (applyModalBtn) applyModalBtn.addEventListener('click', closeModal);

  if (resetModalBtn) {
    resetModalBtn.addEventListener('click', () => {
      activeCat  = 'all';
      activeSort = 'new';
      syncAllUI();
      applyFilter();
      closeModal();
    });
  }

  /* -------- Pagination (visual only, no routing) -------- */
  const pageNums  = document.querySelectorAll('.shop-page-num');
  const prevBtn   = document.getElementById('prevPage');
  const nextBtn   = document.getElementById('nextPage');
  let currentPage = 1;

  pageNums.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      pageNums.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentPage = i + 1;
      if (prevBtn) prevBtn.disabled = currentPage === 1;
    });
  });

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (currentPage < pageNums.length) {
        currentPage++;
        pageNums.forEach(b => b.classList.remove('active'));
        pageNums[currentPage - 1].classList.add('active');
        if (prevBtn) prevBtn.disabled = false;
      }
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        pageNums.forEach(b => b.classList.remove('active'));
        pageNums[currentPage - 1].classList.add('active');
        prevBtn.disabled = currentPage === 1;
      }
    });
  }

  /* -------- Hero search → scroll to grid -------- */
  const heroSearchBtn = document.getElementById('heroSearchBtn');
  const heroInput     = document.getElementById('heroSearch');
  const shopMain      = document.getElementById('shopMain');

  if (heroSearchBtn && shopMain) {
    heroSearchBtn.addEventListener('click', () => {
      shopMain.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (heroInput) {
    heroInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && shopMain) {
        shopMain.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  /* -------- CTA form (basic validation) -------- */
  const ctaSubmit = document.getElementById('ctaSubmit');
  const ctaEmail  = document.getElementById('ctaEmail');

  if (ctaSubmit && ctaEmail) {
    ctaSubmit.addEventListener('click', () => {
      const val = ctaEmail.value.trim();
      if (!val || !val.includes('@')) {
        ctaEmail.style.borderColor = '#e53e3e';
        ctaEmail.focus();
        return;
      }
      ctaEmail.style.borderColor = '';
      ctaSubmit.textContent = '✓ Request Sent!';
      ctaSubmit.disabled = true;
      setTimeout(() => {
        ctaSubmit.textContent = 'Get a Quote';
        ctaSubmit.disabled = false;
        ctaEmail.value = '';
      }, 3000);
    });
  }

})();
