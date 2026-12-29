/**
 * Midnight Event — Customer frontend
 */

(function () {
  let settings = null;
  let idempotencyKey = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  async function loadSettings() {
    const res = await fetch('/api/settings');
    settings = await res.json();
    applySettings();
  }

  function applySettings() {
    if (!settings) return;
    if (settings.demoMode) {
      document.body.classList.add('has-demo');
      const banner = $('#demo-banner');
      if (banner) banner.classList.remove('hidden');
    }
    const set = (id, val) => {
      const el = $(id);
      if (el && val) el.textContent = val;
    };
    set('#hero-title', settings.eventName);
    set('#hero-date', settings.eventDateDisplay);
    set('#hero-tagline', settings.eventTagline);
    set('#event-description', settings.eventDescription);
    set('#venue-text', settings.venue);
    set('#footer-contact', 'Contact: ' + (settings.contactEmail || ''));
    if (settings.upiId) {
      const u = $('#upi-id-display');
      if (u) u.textContent = settings.upiId;
    }
    if (settings.upiPayeeName) {
      const p = $('#upi-payee');
      if (p) p.textContent = settings.upiPayeeName;
    }
    if (settings.paymentQrUrl) {
      const img = $('#upi-qr');
      if (img) img.src = settings.paymentQrUrl;
    }
    renderPasses();
    updateSummary();
  }

  function formatINR(n) {
    return '₹' + Number(n).toLocaleString('en-IN');
  }

  function renderPasses() {
    const grid = $('#pass-grid');
    if (!grid || !settings) return;
    const labels = settings.passLabels || {};
    const prices = settings.passPrices || {};
    const people = settings.passPeople || {};
    const order = [
      { key: 'single', featured: false },
      { key: 'couple', featured: true },
      { key: 'family', featured: false },
    ];
    grid.innerHTML = order
      .map(({ key, featured }) => {
        const price = prices[key] ?? 0;
        const label = labels[key] || key;
        const ppl = people[key] || 1;
        return `
        <div class="pass-card ${featured ? 'featured' : ''}">
          <h3>${label}</h3>
          <div class="price">${formatINR(price)}<small> / pass</small></div>
          <p class="meta">Up to ${ppl} guest${ppl > 1 ? 's' : ''} per pass</p>
          <ul>
            <li>Official digital entry pass</li>
            <li>QR code for gate entry</li>
            <li>WhatsApp delivery</li>
          </ul>
          <a href="#book" class="btn ${featured ? 'btn-gold' : 'btn-outline'}" data-pass="${key}">Select</a>
        </div>`;
      })
      .join('');
    grid.querySelectorAll('[data-pass]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const sel = $('#passType');
        if (sel) {
          sel.value = btn.dataset.pass;
          updateSummary();
        }
        document.getElementById('book')?.scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function updateSummary() {
    if (!settings) return;
    const pass = $('#passType')?.value || '';
    const qty = Number($('#quantity')?.value || 1);
    const labels = settings.passLabels || {};
    const prices = settings.passPrices || {};
    const unit = pass ? prices[pass] ?? 0 : 0;
    const total = unit * qty;
    const set = (id, v) => {
      const el = $(id);
      if (el) el.textContent = v;
    };
    set('#sum-pass', pass ? labels[pass] || pass : '—');
    set('#sum-unit', pass ? formatINR(unit) : '—');
    set('#sum-qty', pass ? String(qty) : '—');
    set('#sum-total', formatINR(total));
  }

  function validateForm() {
    let ok = true;
    const name = $('#customerName').value.trim();
    const phone = $('#whatsappNumber').value.trim();
    const pass = $('#passType').value;

    const showErr = (id, msg) => {
      const el = $(id);
      if (!el) return;
      if (msg) {
        el.textContent = msg;
        el.classList.add('show');
        ok = false;
      } else {
        el.textContent = '';
        el.classList.remove('show');
      }
    };

    if (name.length < 2) showErr('#err-name', 'Enter your full name');
    else showErr('#err-name', '');

    const digits = phone.replace(/\D/g, '').replace(/^91/, '').replace(/^0/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      showErr('#err-phone', 'Enter a valid 10-digit Indian mobile (starts with 6–9)');
    } else showErr('#err-phone', '');

    if (!pass) showErr('#err-pass', 'Select a pass category');
    else showErr('#err-pass', '');

    return ok;
  }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  async function submitBooking() {
    if (!validateForm()) return;
    if (!idempotencyKey) idempotencyKey = uuid();

    const btn = $('#btn-submit-booking');
    const alertBox = $('#booking-alert');
    btn.disabled = true;
    btn.textContent = 'Submitting…';
    alertBox.innerHTML = '';

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: $('#customerName').value.trim(),
          whatsappNumber: $('#whatsappNumber').value.trim(),
          passType: $('#passType').value,
          quantity: Number($('#quantity').value),
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alertBox.innerHTML = `<div class="alert alert-error">${data.error || 'Submission failed'}</div>`;
        btn.disabled = false;
        btn.textContent = 'I HAVE PAID — SUBMIT BOOKING';
        return;
      }
      // Success → success page
      sessionStorage.setItem(
        'lastBooking',
        JSON.stringify({
          bookingReference: data.bookingReference,
          totalAmount: data.totalAmount,
        })
      );
      window.location.href = '/booking/success?ref=' + encodeURIComponent(data.bookingReference);
    } catch (err) {
      alertBox.innerHTML = `<div class="alert alert-error">Network error. Please try again.</div>`;
      btn.disabled = false;
      btn.textContent = 'I HAVE PAID — SUBMIT BOOKING';
    }
  }

  // Events
  function init() {
    // Nav
    $('#nav-toggle')?.addEventListener('click', () => {
      $('#nav-links')?.classList.toggle('open');
    });
    window.addEventListener('scroll', () => {
      $('#nav')?.classList.toggle('scrolled', window.scrollY > 40);
    });

    // Form
    $('#passType')?.addEventListener('change', updateSummary);
    $('#quantity')?.addEventListener('change', updateSummary);

    $('#btn-show-payment')?.addEventListener('click', () => {
      if (!validateForm()) return;
      $('#payment-panel')?.classList.add('active');
      updateSummary();
      $('#payment-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    $('#btn-submit-booking')?.addEventListener('click', submitBooking);

    // FAQ
    $$('.faq-item button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = btn.parentElement;
        const open = item.classList.contains('open');
        $$('.faq-item').forEach((i) => i.classList.remove('open'));
        if (!open) item.classList.add('open');
        btn.querySelector('span').textContent = open ? '+' : '−';
      });
    });

    loadSettings().catch(console.error);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
