/**
 * Admin dashboard client — with CSRF on mutating requests
 */

(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  let currentBooking = null;
  let csrfToken = '';

  async function api(path, opts = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    const method = (opts.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
    const res = await fetch('/api/admin' + path, {
      credentials: 'same-origin',
      headers,
      ...opts,
    });
    if (res.status === 401) {
      window.location.href = '/admin/login';
      throw new Error('Unauthorized');
    }
    const data = await res.json().catch(() => ({}));
    if (data.csrfToken) csrfToken = data.csrfToken;
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function formatINR(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
  }

  function badge(status) {
    const c =
      status === 'pending' ? 'pending' : status === 'approved' ? 'approved' : 'rejected';
    return `<span class="badge badge-${c}">${status}</span>`;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function rowHtml(b, compact) {
    return `<tr>
      <td><code>${b.bookingReference}</code></td>
      <td>${escapeHtml(b.customerName)}</td>
      ${compact ? '' : `<td>${escapeHtml(b.whatsappNumber)}</td>`}
      <td>${escapeHtml(b.passLabel || b.passType)}</td>
      ${compact ? '' : `<td>${b.quantity}</td>`}
      <td>${formatINR(b.totalAmount)}</td>
      <td>${badge(b.bookingStatus)}</td>
      <td><button class="btn btn-outline btn-sm" data-id="${b._id}">View</button></td>
    </tr>`;
  }

  async function loadMe() {
    const me = await api('/me');
    if (me.csrfToken) csrfToken = me.csrfToken;
    $('#admin-email').textContent = me.email + (me.demoMode ? ' · DEMO' : '');
    if (me.demoMode) {
      document.body.classList.add('has-demo');
      $('#demo-banner')?.classList.remove('hidden');
    }
  }

  async function loadStats() {
    const s = await api('/stats');
    $('#st-total').textContent = s.total;
    $('#st-pending').textContent = s.pending;
    $('#st-approved').textContent = s.approved;
    $('#st-rejected').textContent = s.rejected;
    $('#st-amount').textContent = formatINR(s.totalApprovedAmount);
  }

  async function loadRecent() {
    const { bookings } = await api('/bookings?limit=8');
    const tbody = $('#recent-table tbody');
    tbody.innerHTML = bookings.length
      ? bookings.map((b) => rowHtml(b, true)).join('')
      : '<tr><td colspan="6" style="text-align:center;color:var(--text-dim)">No bookings yet</td></tr>';
    bindViewButtons(tbody);
  }

  async function loadBookings() {
    const status = $('#filter-status').value;
    const search = $('#search-q').value.trim();
    const q = new URLSearchParams({ status, search, limit: 100 });
    const { bookings } = await api('/bookings?' + q);
    const tbody = $('#bookings-table tbody');
    tbody.innerHTML = bookings.length
      ? bookings.map((b) => rowHtml(b, false)).join('')
      : '<tr><td colspan="8" style="text-align:center;color:var(--text-dim)">No matching bookings</td></tr>';
    bindViewButtons(tbody);
  }

  function bindViewButtons(scope) {
    scope.querySelectorAll('[data-id]').forEach((btn) => {
      btn.addEventListener('click', () => openBooking(btn.dataset.id));
    });
  }

  async function openBooking(id) {
    const b = await api('/bookings/' + id);
    currentBooking = b;
    const body = $('#modal-body');
    body.innerHTML = `
      <div class="summary-row"><span>Reference</span><span><code>${b.bookingReference}</code></span></div>
      <div class="summary-row"><span>Name</span><span>${escapeHtml(b.customerName)}</span></div>
      <div class="summary-row"><span>WhatsApp</span><span>${escapeHtml(b.whatsappNumber)}</span></div>
      <div class="summary-row"><span>Pass</span><span>${escapeHtml(b.passLabel || b.passType)} × ${b.quantity}</span></div>
      <div class="summary-row"><span>Amount</span><span><strong>${formatINR(b.totalAmount)}</strong></span></div>
      <div class="summary-row"><span>Status</span><span>${badge(b.bookingStatus)}</span></div>
      <div class="summary-row"><span>Submitted</span><span>${new Date(b.createdAt).toLocaleString('en-IN')}</span></div>
      ${b.ticketId ? `<div class="summary-row"><span>Ticket ID</span><span><code>${b.ticketId}</code></span></div>` : ''}
      ${
        b.ticketImagePath
          ? `<div class="mt-2"><img src="${b.ticketImagePath}?t=${Date.now()}" alt="Ticket PNG" style="max-width:100%;border-radius:8px;border:1px solid var(--border)" /></div>`
          : ''
      }
      <p style="font-size:13px;color:var(--text-dim);margin-top:16px">Verify payment in your UPI/bank app before approving. Approval generates the ticket PNG with QR code.</p>
    `;
    const actions = $('#modal-actions');
    actions.innerHTML = '';
    if (b.bookingStatus === 'pending') {
      actions.innerHTML = `
        <button class="btn btn-primary" id="act-approve">Approve & Generate Ticket PNG</button>
        <button class="btn btn-danger" id="act-reject">Reject</button>
        <button class="btn btn-outline" id="act-close">Close</button>
      `;
      $('#act-approve').onclick = () => approveBooking(b._id);
      $('#act-reject').onclick = () => rejectBooking(b._id);
    } else if (b.bookingStatus === 'approved') {
      actions.innerHTML = `
        <a class="btn btn-primary" href="${b.ticketImagePath}" download="${b.ticketId || 'ticket'}.png">Download Ticket PNG</a>
        <button class="btn btn-gold" id="act-wa">Send Ticket on WhatsApp</button>
        <button class="btn btn-outline" id="act-close">Close</button>
      `;
      $('#act-wa').onclick = () => sendWhatsApp(b._id);
    } else {
      actions.innerHTML = `<button class="btn btn-outline" id="act-close">Close</button>`;
    }
    $('#act-close')?.addEventListener('click', closeModal);
    $('#modal').classList.add('open');
  }

  function closeModal() {
    $('#modal').classList.remove('open');
    currentBooking = null;
  }

  async function approveBooking(id) {
    if (
      !confirm(
        'Confirm that you have verified the UPI payment in your bank/UPI app.\n\nApprove this booking and generate the ticket PNG?'
      )
    )
      return;
    try {
      const data = await api('/bookings/' + id + '/approve', { method: 'POST', body: '{}' });
      alert('Approved. Ticket: ' + data.ticketId);
      closeModal();
      await refresh();
      openBooking(id);
    } catch (e) {
      alert(e.message);
    }
  }

  async function rejectBooking(id) {
    const reason = prompt('Rejection reason (optional):', 'Payment not verified');
    if (reason === null) return;
    try {
      await api('/bookings/' + id + '/reject', {
        method: 'POST',
        body: JSON.stringify({ reason: reason || 'Payment not verified' }),
      });
      closeModal();
      refresh();
    } catch (e) {
      alert(e.message);
    }
  }

  async function sendWhatsApp(id) {
    try {
      const data = await api('/bookings/' + id + '/whatsapp');
      // Download PNG first for easy attach
      const a = document.createElement('a');
      a.href = data.ticketImagePath;
      a.download = (currentBooking && currentBooking.ticketId ? currentBooking.ticketId : 'ticket') + '.png';
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        window.open(data.whatsappUrl, '_blank');
      }, 500);
      alert(
        'Ticket PNG download started.\n\n1. Save the PNG file.\n2. WhatsApp opens with a prefilled message.\n3. Attach the PNG in the chat, then press Send.\n\n(WhatsApp Click-to-Chat cannot auto-attach images.)'
      );
    } catch (e) {
      alert(e.message);
    }
  }

  async function loadSettings() {
    const s = await api('/settings');
    $('#s-eventName').value = s.eventName || '';
    $('#s-eventDateDisplay').value = s.eventDateDisplay || '';
    $('#s-eventTagline').value = s.eventTagline || '';
    $('#s-eventDescription').value = s.eventDescription || '';
    $('#s-venue').value = s.venue || '';
    $('#s-price-single').value = s.passPrices?.single ?? '';
    $('#s-price-couple').value = s.passPrices?.couple ?? '';
    $('#s-price-family').value = s.passPrices?.family ?? '';
    $('#s-upiId').value = s.upiId || '';
    $('#s-upiPayeeName').value = s.upiPayeeName || '';
    $('#s-paymentQrUrl').value = s.paymentQrUrl || '';
    $('#s-contactEmail').value = s.contactEmail || '';
    $('#s-contactWhatsApp').value = s.contactWhatsApp || '';
  }

  async function saveSettings(e) {
    e.preventDefault();
    const msg = $('#settings-msg');
    try {
      await api('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          eventName: $('#s-eventName').value,
          eventDateDisplay: $('#s-eventDateDisplay').value,
          eventTagline: $('#s-eventTagline').value,
          eventDescription: $('#s-eventDescription').value,
          venue: $('#s-venue').value,
          passPrices: {
            single: Number($('#s-price-single').value),
            couple: Number($('#s-price-couple').value),
            family: Number($('#s-price-family').value),
          },
          upiId: $('#s-upiId').value,
          upiPayeeName: $('#s-upiPayeeName').value,
          paymentQrUrl: $('#s-paymentQrUrl').value,
          contactEmail: $('#s-contactEmail').value,
          contactWhatsApp: $('#s-contactWhatsApp').value,
        }),
      });
      msg.innerHTML =
        '<div class="alert alert-success">Settings saved. Customer site will reflect changes.</div>';
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-error">${err.message}</div>`;
    }
  }

  async function doCheckin() {
    const id = $('#checkin-id').value.trim();
    const box = $('#checkin-result');
    if (!id) {
      box.innerHTML = '<div class="alert alert-error">Enter a ticket ID</div>';
      return;
    }
    try {
      const data = await api('/checkin/' + encodeURIComponent(id), {
        method: 'POST',
        body: '{}',
      });
      box.innerHTML = `<div class="alert alert-success">Checked in: ${escapeHtml(
        data.customerName
      )} · ${data.ticketId}</div>`;
    } catch (e) {
      box.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
    }
  }

  function showView(name) {
    ['dashboard', 'bookings', 'settings', 'checkin'].forEach((v) => {
      $(`#view-${v}`)?.classList.toggle('hidden', v !== name);
    });
    $$('.admin-nav a[data-view]').forEach((a) => {
      a.classList.toggle('active', a.dataset.view === name);
    });
    const titles = {
      dashboard: 'Dashboard',
      bookings: 'Bookings',
      settings: 'Settings',
      checkin: 'Check-in',
    };
    $('#view-title').textContent = titles[name] || name;
    if (name === 'bookings') loadBookings();
    if (name === 'settings') loadSettings();
  }

  async function refresh() {
    await loadStats();
    await loadRecent();
    if (!$('#view-bookings').classList.contains('hidden')) await loadBookings();
  }

  async function handleReviewToken() {
    const m = location.pathname.match(/\/admin\/review\/([^/]+)/);
    if (!m) return;
    try {
      const b = await api('/review/' + m[1]);
      showView('bookings');
      openBooking(b._id);
    } catch (e) {
      alert(e.message);
    }
  }

  function init() {
    $$('.admin-nav a[data-view]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        showView(a.dataset.view);
      });
    });
    $('#btn-logout')?.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await api('/logout', { method: 'POST', body: '{}' });
      } catch (_) {}
      location.href = '/admin/login';
    });
    $('#btn-refresh')?.addEventListener('click', refresh);
    $('#btn-search')?.addEventListener('click', loadBookings);
    $('#search-q')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadBookings();
    });
    $('#settings-form')?.addEventListener('submit', saveSettings);
    $('#btn-checkin')?.addEventListener('click', doCheckin);
    $('#modal')?.addEventListener('click', (e) => {
      if (e.target === $('#modal')) closeModal();
    });

    loadMe()
      .then(() => refresh())
      .then(() => handleReviewToken())
      .catch(() => {});
  }

  init();
})();
