/* RideFlow - ride booking system (plain JavaScript, data kept in LocalStorage) */
(function () {
  'use strict';

  /* ---------- Settings ---------- */
  var KEY = 'rideflow_data_v1';
  var SESSION = 'rideflow_session_v1';
  var ADMIN = 'rideflow_admin_v1';
  var ADMIN_PASSWORD = 'admin123'; // demo only

  var RATES = {
    Bike: { base: 20, perKm: 8, seats: '1 rider' },
    Auto: { base: 30, perKm: 12, seats: 'Up to 3' },
    Car: { base: 50, perKm: 18, seats: 'Up to 4' }
  };

  var STATUS = { assigned: 'Driver assigned', ongoing: 'On trip', completed: 'Completed', cancelled: 'Cancelled' };
  var NEXT = { assigned: ['ongoing', 'completed', 'cancelled'], ongoing: ['completed', 'cancelled'], completed: [], cancelled: [] };

  var SAMPLE_DRIVERS = [
    ['Ravi Kumar', 'Bike', 'TS09EA1234'],
    ['Imran Khan', 'Bike', 'TS10FB5678'],
    ['Suresh Yadav', 'Auto', 'TS08UC2468'],
    ['Lakshmi Devi', 'Auto', 'TS07UD1357'],
    ['Anil Reddy', 'Car', 'TS09GH4321'],
    ['Priya Sharma', 'Car', 'TS11JK8765']
  ];

  /* ---------- Icons (inline SVG, work offline) ---------- */
  var PATHS = {
    home: '<path d="M3 11 12 3l9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.600 8 7"/>',
    shield: '<path d="M12 3 4 6v5c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6z"/><path d="m8.500 12 2.500 2.500 4.500-5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="m4 12.500 5 5L20 6.500"/>',
    Bike: '<circle cx="5.500" cy="16.500" r="3.500"/><circle cx="18.500" cy="16.500" r="3.500"/><path d="M5.500 16.500 9 10h5l4.500 6.500M9 10l3.500 6.500H5.500M13 6h3l1.500 4"/>',
    Auto: '<path d="M3 17v-6c0-4 3-6 7-6h4c4 0 7 4 7 9v3h-2M9 17h6M3 17h2M9 5v7H3M14 5v12"/><circle cx="7" cy="17.500" r="2"/><circle cx="17" cy="17.500" r="2"/>',
    Car: '<path d="M5 17H3v-5l2-1 2.500-5h9l2.500 5 2 1v5h-2M9 17h6M5 11h14"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>'
  };
  function icon(name, size) {
    size = size || 24;
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>';
  }

  /* ---------- Storage ---------- */
  var memory = {}; // used only if the browser blocks LocalStorage
  var storageOk = true;
  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { storageOk = false; return memory[key] || null; }
  }
  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    } catch (e) { storageOk = false; memory[key] = value; }
  }

  function freshData() {
    return {
      passengers: [],
      drivers: SAMPLE_DRIVERS.map(function (d, i) {
        return { id: 'D' + (i + 1), name: d[0], type: d[1], reg: d[2], available: true };
      }),
      rides: [],
      nextDriver: SAMPLE_DRIVERS.length + 1
    };
  }
  function load() {
    try {
      var data = JSON.parse(read(KEY));
      if (data && Array.isArray(data.passengers) && Array.isArray(data.drivers) && Array.isArray(data.rides)) return data;
    } catch (e) { /* damaged data: start again */ }
    var fresh = freshData();
    write(KEY, JSON.stringify(fresh));
    return fresh;
  }
  var db = load();
  function save() { write(KEY, JSON.stringify(db)); }

  /* ---------- Helpers ---------- */
  var view = document.getElementById('view');
  var modal = document.getElementById('modal');
  var draft = { pickup: '', drop: '', km: '', type: 'Bike' };
  var adminTab = 'overview';
  var rideFilter = 'all';
  var bookingFilter = 'all';
  var authTab = 'login';
  var searching = null; // timer while a driver is being allocated

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function fareFor(type, km) { return Math.round((RATES[type].base + RATES[type].perKm * km) * 100) / 100; }
  function when(ts) { return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function hash(text) { // simple scramble so passwords are not stored as plain text (not real security)
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  function me() {
    var id = read(SESSION);
    return db.passengers.filter(function (p) { return p.id === id; })[0] || null;
  }
  function isAdmin() { return read(ADMIN) === 'yes'; }
  function isActive(r) { return r.status === 'assigned' || r.status === 'ongoing'; }
  function activeRideOf(driverId) { return db.rides.filter(function (r) { return r.driverId === driverId && isActive(r); })[0] || null; }
  function findById(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function initials(name) { return esc(name.trim().split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase()); }

  function toast(message, isError) {
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error-toast' : '');
    el.textContent = message;
    var box = document.getElementById('toasts');
    box.appendChild(el);
    while (box.children.length > 1) box.removeChild(box.firstChild);
    setTimeout(function () { el.remove(); }, 3600);
  }

  function openModal(html) {
    modal.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    modal.hidden = false;
    var first = modal.querySelector('button');
    if (first) first.focus();
  }
  function closeModal() { modal.hidden = true; modal.innerHTML = ''; modal.onConfirm = null; }
  function ask(title, message, yes, action) {
    openModal('<h2>' + esc(title) + '</h2><p class="sub">' + esc(message) + '</p><div class="row">' +
      '<button class="btn ghost" data-action="close">Go back</button><button class="btn" data-action="confirm">' + esc(yes) + '</button></div>');
    modal.onConfirm = action;
  }

  function go(route) {
    if (location.hash === '#' + route) render(); else location.hash = route;
  }

  /* ---------- Ride logic ---------- */
  // Driver allocation: the first available driver (in list order) of the chosen vehicle type.
  function allocateDriver(type) {
    return db.drivers.filter(function (d) { return d.type === type && d.available && !activeRideOf(d.id); })[0] || null;
  }
  function newBookingId() {
    var id;
    do { id = 'RF-' + Date.now().toString(36).toUpperCase().slice(-5) + Math.floor(100 + Math.random() * 900); }
    while (findById(db.rides, id));
    return id;
  }
  function createRide(trip, passengerId) {
    db = load();
    var passenger = findById(db.passengers, passengerId);
    if (!passenger) return null;
    var driver = allocateDriver(trip.type);
    if (!driver) return null;
    var ride = {
      id: newBookingId(), passengerId: passenger.id, passengerName: passenger.name,
      pickup: trip.pickup, drop: trip.drop, km: trip.km, type: trip.type, fare: fareFor(trip.type, trip.km),
      driverId: driver.id, driverName: driver.name, driverReg: driver.reg,
      status: 'assigned', createdAt: Date.now()
    };
    driver.available = false;
    db.rides.unshift(ride);
    save();
    return ride;
  }
  function setStatus(rideId, status) {
    db = load();
    var ride = findById(db.rides, rideId);
    if (!ride || NEXT[ride.status].indexOf(status) === -1) return false;
    ride.status = status;
    if (status === 'completed' || status === 'cancelled') {
      var driver = findById(db.drivers, ride.driverId);
      if (driver) driver.available = true; // release the driver
    }
    save();
    return true;
  }

  /* ---------- Shared pieces ---------- */
  function badge(status) { return '<span class="badge ' + status + '">' + STATUS[status] + '</span>'; }
  function driverStrip(r) {
    return '<div class="driver"><div class="avatar">' + initials(r.driverName) + '</div><div><strong>' + esc(r.driverName) +
      '</strong><div class="muted">' + r.type + ' driver</div></div><span class="plate">' + esc(r.driverReg) + '</span></div>';
  }
  function routeBlock(r) { return '<div class="route"><div>' + esc(r.pickup) + '</div><div>' + esc(r.drop) + '</div></div>'; }
  function rideCard(r, asAdmin) {
    var actions = '';
    if (asAdmin) {
      if (NEXT[r.status].length) {
        var names = { ongoing: 'Start trip', completed: 'Complete', cancelled: 'Cancel' };
        var styles = { ongoing: '', completed: 'mint', cancelled: 'danger' };
        actions = '<div class="row">' + NEXT[r.status].map(function (s) {
          return '<button class="btn sm ' + styles[s] + '" data-action="status" data-id="' + r.id + '" data-status="' + s + '">' + names[s] + '</button>';
        }).join('') + '</div>';
      }
    } else if (r.status === 'assigned') {
      actions = '<button class="btn danger block sm" data-action="cancel" data-id="' + r.id + '">Cancel ride</button>';
    }
    return '<article class="card" data-ride="' + r.id + '"><div class="between"><span class="bookid">' + r.id + '</span>' + badge(r.status) + '</div>' +
      routeBlock(r) + (asAdmin ? '<p class="muted" style="margin-bottom:10px">Passenger: <b>' + esc(r.passengerName) + '</b></p>' : '') +
      driverStrip(r) + '<div class="between" style="margin-bottom:' + (actions ? '12px' : '0') + '"><span class="muted">' + when(r.createdAt) + ' · ' + r.km +
      ' km</span><strong>' + money(r.fare) + '</strong></div>' + actions + '</article>';
  }
  function emptyState(iconName, title, text, link, label) {
    return '<div class="card empty"><div class="ico">' + icon(iconName) + '</div><strong>' + title + '</strong><p class="muted">' + text + '</p>' +
      (link ? '<a class="btn mint" href="#' + link + '">' + label + '</a>' : '') + '</div>';
  }
  function field(id, label, type, value, extra) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" name="' + id + '" type="' + type + '" value="' +
      esc(value || '') + '" ' + (extra || '') + '><span class="error" id="' + id + '-error"></span></div>';
  }
  // Show validation messages under fields; returns true when there are none.
  function validate(form, errors) {
    Array.prototype.forEach.call(form.querySelectorAll('input, select'), function (input) {
      var slot = form.querySelector('#' + input.id + '-error');
      if (!slot) return;
      var msg = errors[input.name] || '';
      slot.textContent = msg;
      input.classList.toggle('invalid', !!msg);
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    });
    var bad = Object.keys(errors).filter(function (k) { return errors[k]; });
    if (bad.length) {
      var el = form.querySelector('[name="' + bad[0] + '"]');
      if (el) el.focus();
      toast('Please correct the highlighted fields.', true);
    }
    return !bad.length;
  }

  /* ---------- Pages ---------- */
  var pages = {};

  pages.home = function () {
    var user = me();
    var current = user ? db.rides.filter(function (r) { return r.passengerId === user.id && isActive(r); })[0] : null;
    var tiles = Object.keys(RATES).map(function (t) {
      return '<a class="tile" href="#book" data-action="pick" data-type="' + t + '"><div class="ico">' + icon(t, 26) + '</div><strong>' + t +
        '</strong><small>' + money(RATES[t].base) + ' + ' + money(RATES[t].perKm) + '/km</small></a>';
    }).join('');
    return '<section class="hero"><h1>' + (user ? 'Hi ' + esc(user.name.split(' ')[0]) + ', where <em>to?</em>' : 'Your city, in <em>one flow.</em>') +
      '</h1><p>Book a bike, auto or car. A driver is assigned to you automatically.</p>' +
      '<svg class="road" viewBox="0 0 400 90" aria-hidden="true"><path d="M0 70 C90 70 110 25 200 30 S320 75 400 45" fill="none" stroke="#34457f" stroke-width="14" stroke-linecap="round"/>' +
      '<path class="dash" d="M0 70 C90 70 110 25 200 30 S320 75 400 45" fill="none" stroke="#2ee6a6" stroke-width="2"/>' +
      '<g class="car"><rect x="176" y="10" width="48" height="18" rx="7" fill="#fff"/><path d="M187 11l5-8h17l7 8z" fill="#2ee6a6"/><circle cx="187" cy="29" r="5" fill="#2ee6a6"/><circle cx="213" cy="29" r="5" fill="#2ee6a6"/></g></svg></section>' +
      '<a class="card where" href="#book">' + icon('pin') + '<span>Where are you going?</span><span class="go">' + icon('arrow', 20) + '</span></a>' +
      (current ? '<h2>Current ride</h2>' + rideCard(current, false) : '') +
      '<h2>Choose your ride</h2><div class="tiles">' + tiles + '</div>' +
      '<h2>How it works</h2><div class="card"><ol class="steps"><li>Enter your pickup, destination and trip distance.</li><li>Pick a vehicle and check the estimated fare.</li><li>Confirm. The first available matching driver is assigned.</li></ol></div>' +
      (user ? '' : '<a class="btn mint block" href="#profile">Create account or log in</a>');
  };

  pages.book = function () {
    var user = me();
    if (!user) return '<h1>Book a ride</h1><p class="sub">You need an account to book.</p>' + emptyState('user', 'Log in to continue', 'It takes less than a minute.', 'profile', 'Log in or register');
    var cards = Object.keys(RATES).map(function (t) {
      return '<label class="vehicle"><input type="radio" name="type" value="' + t + '"' + (draft.type === t ? ' checked' : '') + '><span class="box"><span class="ico">' + icon(t, 26) +
        '</span><span><span class="name">' + t + '</span><br><span class="muted">' + RATES[t].seats + ' · ' + money(RATES[t].base) + ' + ' + money(RATES[t].perKm) +
        '/km</span></span><span class="price" data-price="' + t + '">—</span></span></label>';
    }).join('');
    return '<h1>Book a ride</h1><p class="sub">Fare updates as you type the distance.</p><form id="bookForm" novalidate><div class="card">' +
      field('pickup', 'Pickup location', 'text', draft.pickup, 'placeholder="e.g. Ameerpet Metro Station" maxlength="80" autocomplete="off"') +
      field('drop', 'Destination', 'text', draft.drop, 'placeholder="e.g. Charminar" maxlength="80" autocomplete="off"') +
      field('km', 'Trip distance (km)', 'number', draft.km, 'placeholder="e.g. 7.5" min="0.5" max="200" step="0.1" inputmode="decimal"') +
      '</div><h2>Select vehicle</h2><div class="vehicles">' + cards + '</div>' +
      '<h2>Fare estimate</h2><div class="card summary"><div class="between"><div><div class="muted">Estimated fare</div><div class="fare" id="fare">—</div></div>' +
      '<div class="muted" id="breakup">Enter a distance</div></div></div>' +
      '<button class="btn mint block" type="submit">Review booking ' + icon('arrow', 18) + '</button></form>';
  };

  pages.searching = function () {
    return '<div class="center"><div class="radar">' + icon(draft.type, 56) + '</div><h1>Allocating your driver</h1><p class="sub">Checking for an available ' +
      esc(draft.type.toLowerCase()) + ' driver…</p><button class="btn ghost" data-action="abort">Stop request</button></div>';
  };

  pages.confirmed = function (id) {
    var user = me();
    var r = findById(db.rides, id);
    if (!user || !r || r.passengerId !== user.id) return emptyState('clock', 'Booking not found', 'Check your ride history.', 'rides', 'My rides');
    var title = { assigned: 'Booking confirmed', ongoing: 'Trip in progress', completed: 'Trip completed', cancelled: 'Booking cancelled' }[r.status];
    return '<div class="center">' + (r.status === 'cancelled' ? '' : '<div class="tick">' + icon('check', 44) + '</div>') + '<h1>' + title + '</h1>' +
      '<p class="sub">Booking ID <span class="bookid" id="bookingId">' + r.id + '</span></p></div>' +
      '<div class="card"><div class="between" style="margin-bottom:12px"><strong>Your driver</strong>' + badge(r.status) + '</div>' + driverStrip(r) + routeBlock(r) +
      '<div class="between"><span class="muted">' + r.type + ' · ' + r.km + ' km</span><strong>' + money(r.fare) + '</strong></div></div>' +
      (r.status === 'assigned' ? '<button class="btn danger block" data-action="cancel" data-id="' + r.id + '" style="margin-bottom:10px">Cancel ride</button>' : '') +
      '<div class="row"><a class="btn ghost" href="#home">Home</a><a class="btn" href="#rides">Ride history</a></div>';
  };

  pages.rides = function () {
    var user = me();
    if (!user) return '<h1>My rides</h1><p class="sub">Your trips appear here.</p>' + emptyState('clock', 'Log in to see history', 'Rides are saved to your account.', 'profile', 'Log in or register');
    var mine = db.rides.filter(function (r) { return r.passengerId === user.id; });
    var shown = mine.filter(function (r) {
      return rideFilter === 'all' || (rideFilter === 'active' ? isActive(r) : r.status === rideFilter);
    });
    var tabs = [['all', 'All'], ['active', 'Active'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(function (t) {
      return '<button class="' + (rideFilter === t[0] ? 'on' : '') + '" data-action="ridefilter" data-value="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    return '<h1>My rides</h1><p class="sub">' + mine.length + ' booking' + (mine.length === 1 ? '' : 's') + ' in total</p><div class="tabs">' + tabs + '</div>' +
      (shown.length ? shown.map(function (r) { return rideCard(r, false); }).join('') : emptyState('clock', 'No rides here', 'Book a ride and it will show up.', 'book', 'Book a ride'));
  };

  pages.profile = function () {
    var user = me();
    if (!user) {
      var reg = authTab === 'register';
      return '<h1>' + (reg ? 'Create your account' : 'Welcome back') + '</h1><p class="sub">Passenger ' + (reg ? 'registration' : 'login') + '</p>' +
        '<div class="tabs"><button class="' + (reg ? '' : 'on') + '" data-action="authtab" data-value="login">Log in</button><button class="' + (reg ? 'on' : '') + '" data-action="authtab" data-value="register">Register</button></div>' +
        '<form class="card" id="' + (reg ? 'registerForm' : 'loginForm') + '" novalidate>' +
        (reg ? field('name', 'Full name', 'text', '', 'maxlength="50" autocomplete="name"') : '') +
        field('phone', 'Mobile number', 'tel', '', 'maxlength="10" inputmode="numeric" placeholder="10-digit number" autocomplete="tel-national"') +
        (reg ? field('email', 'Email', 'email', '', 'maxlength="80" autocomplete="email"') : '') +
        field('password', 'Password', 'password', '', 'maxlength="40" autocomplete="' + (reg ? 'new-password' : 'current-password') + '"') +
        (reg ? field('confirm', 'Confirm password', 'password', '', 'maxlength="40" autocomplete="new-password"') : '') +
        '<button class="btn mint block" type="submit">' + (reg ? 'Create account' : 'Log in') + '</button></form>' +
        '<p class="muted center">Demo project: your data stays in this browser only.</p>';
    }
    var mine = db.rides.filter(function (r) { return r.passengerId === user.id; });
    var spent = mine.filter(function (r) { return r.status === 'completed'; }).reduce(function (s, r) { return s + r.fare; }, 0);
    return '<div class="center"><div class="avatar" style="width:84px;height:84px;font-size:1.6rem;margin:0 auto 10px">' + initials(user.name) + '</div><h1>' + esc(user.name) +
      '</h1><p class="sub">Member since ' + when(user.createdAt) + '</p></div>' +
      '<div class="stats"><div class="stat"><b>' + mine.length + '</b><span>Total bookings</span></div><div class="stat"><b>' + money(spent) + '</b><span>Spent on completed rides</span></div></div>' +
      '<h2>Profile details</h2><form class="card" id="profileForm" novalidate>' +
      field('name', 'Full name', 'text', user.name, 'maxlength="50"') +
      field('phone', 'Mobile number', 'tel', user.phone, 'maxlength="10" inputmode="numeric"') +
      field('email', 'Email', 'email', user.email, 'maxlength="80"') +
      '<button class="btn block" type="submit">Save changes</button></form>' +
      '<button class="btn danger block" data-action="logout">Log out</button>';
  };

  pages.admin = function () {
    if (!isAdmin()) {
      return '<h1>Admin</h1><p class="sub">Manage drivers and bookings.</p><form class="card" id="adminForm" novalidate>' +
        field('adminpass', 'Admin password', 'password', '', 'autocomplete="off"') +
        '<button class="btn block" type="submit">' + icon('shield', 18) + ' Open dashboard</button><p class="muted center" style="margin-top:10px">Demo password: admin123</p></form>';
    }
    var tabs = [['overview', 'Overview'], ['drivers', 'Drivers'], ['bookings', 'Bookings']].map(function (t) {
      return '<button class="' + (adminTab === t[0] ? 'on' : '') + '" data-action="admintab" data-value="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    return '<div class="between" style="margin-bottom:14px"><h1>Dashboard</h1><button class="btn ghost sm" data-action="adminlogout">Lock</button></div><div class="tabs">' + tabs + '</div>' +
      adminViews[adminTab]();
  };

  var adminViews = {
    overview: function () {
      function count(fn) { return db.rides.filter(fn).length; }
      var stats = [
        ['Total passengers', db.passengers.length], ['Total drivers', db.drivers.length],
        ['Available drivers', db.drivers.filter(function (d) { return d.available; }).length],
        ['Active rides', count(isActive)],
        ['Completed rides', count(function (r) { return r.status === 'completed'; })],
        ['Cancelled rides', count(function (r) { return r.status === 'cancelled'; })]
      ].map(function (s) { return '<div class="stat"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>'; }).join('');
      var recent = db.rides.slice(0, 3).map(function (r) { return rideCard(r, true); }).join('');
      return '<div class="stats">' + stats + '</div><h2>Recent bookings</h2>' + (recent || emptyState('clock', 'No bookings yet', 'New bookings appear here.')) +
        '<button class="btn danger block" data-action="reset">Reset demo data</button>';
    },
    drivers: function () {
      var list = db.drivers.map(function (d) {
        var busy = activeRideOf(d.id);
        var state = busy ? ['onride', 'On ride'] : d.available ? ['available', 'Available'] : ['offline', 'Unavailable'];
        return '<article class="card" data-driver="' + d.id + '"><div class="driver"><div class="avatar">' + initials(d.name) + '</div><div><strong>' + esc(d.name) + '</strong><div class="muted">' + d.type +
          '</div></div><span class="plate">' + esc(d.reg) + '</span></div><div class="between" style="margin-bottom:12px"><span class="badge ' + state[0] + '">' + state[1] + '</span>' +
          (busy ? '<span class="muted">Booking ' + busy.id + '</span>' : '') + '</div><div class="row">' +
          '<button class="btn sm ghost" data-action="toggle" data-id="' + d.id + '"' + (busy ? ' disabled title="Finish or cancel the ride first"' : '') + '>Set ' + (d.available ? 'unavailable' : 'available') + '</button>' +
          '<button class="btn sm" data-action="driverrides" data-id="' + d.id + '">View rides</button>' +
          '<button class="btn sm danger" data-action="remove" data-id="' + d.id + '"' + (busy ? ' disabled title="Finish or cancel the ride first"' : '') + '>Remove</button></div></article>';
      }).join('');
      return '<form class="card" id="driverForm" novalidate><h2 style="margin-top:0">Add driver</h2>' +
        field('dname', 'Driver name', 'text', '', 'maxlength="50" autocomplete="off"') +
        '<div class="field"><label for="dtype">Vehicle type</label><select id="dtype" name="dtype"><option>Bike</option><option>Auto</option><option>Car</option></select></div>' +
        field('dreg', 'Registration number', 'text', '', 'maxlength="14" placeholder="e.g. TS09AB1234" autocomplete="off"') +
        '<button class="btn mint block" type="submit">Add driver</button></form>' +
        '<h2>Drivers (' + db.drivers.length + ')</h2>' + (list || emptyState('user', 'No drivers', 'Add a driver to accept bookings.'));
    },
    bookings: function () {
      var shown = db.rides.filter(function (r) { return bookingFilter === 'all' || (bookingFilter === 'active' ? isActive(r) : r.status === bookingFilter); });
      var tabs = [['all', 'All'], ['active', 'Active'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(function (t) {
        return '<button class="' + (bookingFilter === t[0] ? 'on' : '') + '" data-action="bookingfilter" data-value="' + t[0] + '">' + t[1] + '</button>';
      }).join('');
      return '<div class="tabs">' + tabs + '</div>' + (shown.length ? shown.map(function (r) { return rideCard(r, true); }).join('') : emptyState('clock', 'No bookings', 'Nothing to show for this filter.'));
    }
  };

  /* ---------- Router ---------- */
  function currentRoute() {
    var parts = location.hash.replace('#', '').split('/');
    return { name: pages[parts[0]] ? parts[0] : 'home', param: parts[1] };
  }
  function renderChrome(name) {
    var active = name === 'searching' ? 'book' : name === 'confirmed' ? 'rides' : name;
    document.getElementById('nav').innerHTML = [['home', 'Home', 'home'], ['book', 'Book', 'pin'], ['rides', 'Rides', 'clock'], ['profile', 'Profile', 'user'], ['admin', 'Admin', 'shield']].map(function (n) {
      return '<a href="#' + n[0] + '"' + (active === n[0] ? ' class="on" aria-current="page"' : '') + '>' + icon(n[2], 22) + '<span>' + n[1] + '</span></a>';
    }).join('');
    var user = me();
    document.getElementById('topAction').innerHTML = '<a class="chip" href="#profile">' + icon('user', 16) + (user ? esc(user.name.split(' ')[0].slice(0, 12)) : 'Log in') + '</a>';
  }
  function render() {
    db = load();
    var route = currentRoute();
    if (route.name === 'searching' && !searching) { history.replaceState(null, '', '#book'); route = { name: 'book' }; }
    renderChrome(route.name);
    view.innerHTML = '<div class="page">' + pages[route.name](route.param) + '</div>';
    if (route.name === 'book') updateFare();
  }
  function stopSearching() { if (searching) { clearTimeout(searching); searching = null; } }

  window.addEventListener('hashchange', function () {
    if (currentRoute().name !== 'searching') stopSearching();
    closeModal();
    render();
    window.scrollTo(0, 0);
  });
  window.addEventListener('storage', function () { if (!searching) { closeModal(); render(); } });

  /* ---------- Booking ---------- */
  function readDraft() {
    var f = document.getElementById('bookForm');
    if (!f) return;
    draft.pickup = f.elements.pickup.value.trim();
    draft.drop = f.elements.drop.value.trim();
    draft.km = f.elements.km.value;
    draft.type = f.elements.type.value;
  }
  function validKm(value) { var n = Number(value); return value !== '' && isFinite(n) && n >= 0.5 && n <= 200; }
  function updateFare() {
    readDraft();
    var ok = validKm(draft.km);
    Object.keys(RATES).forEach(function (t) {
      var el = view.querySelector('[data-price="' + t + '"]');
      if (el) el.textContent = ok ? money(fareFor(t, Number(draft.km))) : '—';
    });
    var fare = document.getElementById('fare');
    if (!fare) return;
    fare.textContent = ok ? money(fareFor(draft.type, Number(draft.km))) : '—';
    document.getElementById('breakup').textContent = ok ? money(RATES[draft.type].base) + ' base + ' + Number(draft.km) + ' km × ' + money(RATES[draft.type].perKm) : 'Enter a distance';
  }
  function confirmBooking(trip) {
    var passengerId = me().id;
    closeModal();
    searching = setTimeout(function () {
      searching = null;
      var ride = createRide(trip, passengerId);
      if (ride) {
        draft = { pickup: '', drop: '', km: '', type: trip.type };
        history.replaceState(null, '', '#confirmed/' + ride.id);
        render();
        toast('Ride booked. ' + ride.driverName + ' is assigned to you.');
      } else {
        history.replaceState(null, '', '#book');
        render();
        openModal('<div class="center"><h2>No ' + trip.type.toLowerCase() + ' driver available</h2><p class="sub">All ' + trip.type.toLowerCase() +
          ' drivers are busy or unavailable. Choose another vehicle or try again later. No booking was made.</p><button class="btn block" data-action="close">OK</button></div>');
      }
    }, 1800);
    go('searching');
  }

  /* ---------- Forms ---------- */
  var phoneOk = function (p) { return /^[6-9]\d{9}$/.test(p); };
  var emailOk = function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); };

  var submitters = {
    registerForm: function (f, v) {
      db = load();
      var ok = validate(f, {
        name: /^[\p{L}][\p{L}\p{M} .'-]{1,}$/u.test(v.name) ? '' : 'Enter your name (letters only, at least 2).',
        phone: !phoneOk(v.phone) ? 'Enter a 10-digit mobile number starting with 6-9.' : db.passengers.some(function (p) { return p.phone === v.phone; }) ? 'This number is already registered.' : '',
        email: emailOk(v.email) ? '' : 'Enter a valid email address.',
        password: v.password.length >= 6 ? '' : 'Use at least 6 characters.',
        confirm: v.confirm && v.confirm === v.password ? '' : 'Passwords do not match.'
      });
      if (!ok) return;
      var user = { id: 'P' + Date.now() + Math.floor(Math.random() * 1000), name: v.name, phone: v.phone, email: v.email, pass: hash(v.password), createdAt: Date.now() };
      db.passengers.push(user);
      save();
      write(SESSION, user.id);
      toast('Account created. Welcome to RideFlow!');
      go('book');
    },
    loginForm: function (f, v) {
      db = load();
      if (!validate(f, { phone: phoneOk(v.phone) ? '' : 'Enter your 10-digit mobile number.', password: v.password ? '' : 'Enter your password.' })) return;
      var user = db.passengers.filter(function (p) { return p.phone === v.phone && p.pass === hash(v.password); })[0];
      if (!user) return void toast('Wrong mobile number or password.', true);
      write(SESSION, user.id);
      toast('Logged in successfully.');
      go('home');
    },
    profileForm: function (f, v) {
      db = load();
      var user = me();
      if (!user) return render();
      var ok = validate(f, {
        name: /^[\p{L}][\p{L}\p{M} .'-]{1,}$/u.test(v.name) ? '' : 'Enter your name (letters only, at least 2).',
        phone: !phoneOk(v.phone) ? 'Enter a valid 10-digit mobile number.' : db.passengers.some(function (p) { return p.phone === v.phone && p.id !== user.id; }) ? 'This number belongs to another account.' : '',
        email: emailOk(v.email) ? '' : 'Enter a valid email address.'
      });
      if (!ok) return;
      user.name = v.name; user.phone = v.phone; user.email = v.email;
      db.rides.forEach(function (r) { if (r.passengerId === user.id) r.passengerName = v.name; });
      save(); render();
      toast('Profile updated.');
    },
    bookForm: function (f) {
      readDraft();
      var ok = validate(f, {
        pickup: draft.pickup.length >= 3 ? '' : 'Enter a pickup location (at least 3 characters).',
        drop: draft.drop.length < 3 ? 'Enter a destination (at least 3 characters).' : draft.drop.toLowerCase() === draft.pickup.toLowerCase() ? 'Destination must differ from pickup.' : '',
        km: validKm(draft.km) ? '' : 'Enter a distance from 0.5 to 200 km.'
      });
      if (!ok) return;
      var trip = { pickup: draft.pickup, drop: draft.drop, km: Number(draft.km), type: draft.type };
      openModal('<h2>Confirm your ride</h2>' + routeBlock(trip) + '<div class="driver"><div class="ico">' + icon(trip.type) + '</div><div><strong>' + trip.type +
        '</strong><div class="muted">' + trip.km + ' km</div></div><strong style="margin-left:auto;font-size:1.3rem">' + money(fareFor(trip.type, trip.km)) +
        '</strong></div><div class="row"><button class="btn ghost" data-action="close">Edit</button><button class="btn mint" data-action="confirm">Confirm booking</button></div>');
      modal.onConfirm = function () { confirmBooking(trip); };
    },
    adminForm: function (f, v) {
      if (!validate(f, { adminpass: v.adminpass === ADMIN_PASSWORD ? '' : 'Incorrect admin password.' })) return;
      write(ADMIN, 'yes');
      adminTab = 'overview';
      render();
      toast('Admin dashboard unlocked.');
    },
    driverForm: function (f, v) {
      db = load();
      var reg = v.dreg.toUpperCase().replace(/[\s-]/g, '');
      var ok = validate(f, {
        dname: /^[\p{L}][\p{L}\p{M} .'-]{1,}$/u.test(v.dname) ? '' : 'Enter the driver name (letters only).',
        dreg: !/^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(reg) ? 'Use a format like TS09AB1234.' : db.drivers.some(function (d) { return d.reg === reg; }) ? 'This vehicle is already registered.' : ''
      });
      if (!ok) return;
      db.drivers.push({ id: 'D' + (db.nextDriver++), name: v.dname, type: v.dtype, reg: reg, available: true });
      save(); render();
      toast('Driver ' + v.dname + ' added.');
    }
  };

  /* ---------- Buttons ---------- */
  var actions = {
    close: closeModal,
    confirm: function () { var fn = modal.onConfirm; closeModal(); if (fn) fn(); },
    pick: function (el) { draft.type = el.dataset.type; },
    abort: function () { stopSearching(); go('book'); toast('Request stopped. No booking was made.'); },
    authtab: function (el) { authTab = el.dataset.value; render(); },
    ridefilter: function (el) { rideFilter = el.dataset.value; render(); },
    bookingfilter: function (el) { bookingFilter = el.dataset.value; render(); },
    admintab: function (el) { adminTab = el.dataset.value; render(); },
    logout: function () { write(SESSION, null); authTab = 'login'; draft = { pickup: '', drop: '', km: '', type: 'Bike' }; render(); toast('You have logged out.'); },
    adminlogout: function () { write(ADMIN, null); render(); toast('Dashboard locked.'); },
    cancel: function (el) {
      var id = el.dataset.id;
      ask('Cancel this ride?', 'Your driver will be released for other passengers.', 'Yes, cancel', function () {
        var ok = setStatus(id, 'cancelled');
        render();
        toast(ok ? 'Ride cancelled. The driver is available again.' : 'This ride can no longer be cancelled.', !ok);
      });
    },
    status: function (el) {
      var id = el.dataset.id, status = el.dataset.status;
      var apply = function () {
        var ok = setStatus(id, status);
        render();
        toast(ok ? 'Booking ' + id + ': ' + STATUS[status] + '.' : 'That status change is no longer possible.', !ok);
      };
      if (status === 'cancelled') ask('Cancel booking ' + id + '?', 'The driver will be released.', 'Cancel booking', apply); else apply();
    },
    toggle: function (el) {
      db = load();
      var d = findById(db.drivers, el.dataset.id);
      if (!d || activeRideOf(d.id)) { render(); return void toast('This driver is on a ride.', true); }
      d.available = !d.available;
      save(); render();
      toast(d.name + ' is now ' + (d.available ? 'available.' : 'unavailable.'));
    },
    remove: function (el) {
      var d = findById(db.drivers, el.dataset.id);
      if (!d) return render();
      ask('Remove ' + d.name + '?', 'Past bookings stay in the history.', 'Remove driver', function () {
        db = load();
        if (activeRideOf(d.id)) { render(); return void toast('This driver is on a ride and cannot be removed.', true); }
        db.drivers = db.drivers.filter(function (x) { return x.id !== d.id; });
        save(); render();
        toast('Driver removed.');
      });
    },
    driverrides: function (el) {
      var d = findById(db.drivers, el.dataset.id);
      if (!d) return render();
      var list = db.rides.filter(function (r) { return r.driverId === d.id; });
      openModal('<h2>Rides of ' + esc(d.name) + ' (' + list.length + ')</h2>' + (list.length ? list.map(function (r) {
        return '<div class="card"><div class="between"><span class="bookid">' + r.id + '</span>' + badge(r.status) + '</div>' + routeBlock(r) +
          '<div class="between"><span class="muted">' + esc(r.passengerName) + '</span><strong>' + money(r.fare) + '</strong></div></div>';
      }).join('') : '<p class="sub">No rides assigned yet.</p>') + '<button class="btn block" data-action="close">Close</button>');
    },
    reset: function () {
      ask('Reset all demo data?', 'This deletes every passenger and booking and restores the sample drivers.', 'Reset', function () {
        db = freshData(); save();
        write(SESSION, null);
        adminTab = 'overview';
        render();
        toast('Demo data has been reset.');
      });
    }
  };

  document.addEventListener('click', function (e) {
    if (e.target === modal) return closeModal();
    var el = e.target.closest('[data-action]');
    if (el && !el.disabled) actions[el.dataset.action](el);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, values = {};
    Array.prototype.forEach.call(f.elements, function (input) {
      if (input.name) values[input.name] = /pass|confirm/.test(input.name) ? input.value : input.value.trim();
    });
    if (submitters[f.id]) submitters[f.id](f, values);
  });
  document.addEventListener('input', function (e) { if (e.target.closest('#bookForm')) updateFare(); });
  document.addEventListener('change', function (e) { if (e.target.closest('#bookForm')) updateFare(); });

  render();
  if (!storageOk) toast('Browser storage is blocked, so data will not survive a refresh.', true);
})();
