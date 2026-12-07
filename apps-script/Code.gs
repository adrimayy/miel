/**
 * Sourdough ordering site — TEST backend.
 * A Google Apps Script bound to the Google Sheet that acts as the database.
 * See SETUP.md. Script properties it needs:
 *   STRIPE_SECRET_KEY       sk_live_... for real payments, or sk_test_... for testing (restricted rk_ keys work too)
 *   STRIPE_PUBLISHABLE_KEY  pk_live_... / pk_test_... (must be the same mode as the secret key; sent to the order page)
 *   FIREBASE_API_KEY   the apiKey from your Firebase web config
 *   ADMIN_EMAILS       comma-separated admin emails (must be a verified email, e.g. Google sign-in)
 *   RELAY_SECRET       optional: any long random string, used by the Mac text relay
 *   GITHUB_TOKEN       fine-grained GitHub token with Contents: read and write on the site repo, so the
 *                      backend can publish menu.json (what makes the pages load instantly)
 *   SPREADSHEET_ID     only if this script was NOT opened from the Sheet's Extensions menu:
 *                      the long ID in the Sheet's URL (between /d/ and /edit)
 *
 * Order statuses: pending_payment -> paid -> delivered, or cancelled / expired / refunded.
 */

const SHEETS = {
  Products:  ['id', 'name', 'description', 'price_cents', 'sort', 'active', 'ingredients', 'size', 'storage', 'photos',
              'name_es', 'description_es', 'ingredients_es', 'storage_es', 'size_es'],
  Slots:     ['id', 'date', 'start', 'end', 'capacity', 'booked', 'active'],
  Discounts: ['code', 'type', 'amount', 'max_uses', 'uses', 'active'],
  Orders:    ['id', 'created_at', 'status', 'account_type', 'uid', 'name', 'phone', 'email', 'address', 'zip',
              'product_id', 'product_name', 'quantity', 'slot_id', 'slot_label', 'discount_code',
              'subtotal_cents', 'discount_cents', 'total_cents', 'notes', 'stripe_payment_id', 'paid_at',
              'email_sent', 'text_queued', 'reminder_sent', 'items', 'address_check', 'notified', 'lang', 'delivered_at',
              'standing_id', 'remind', 'paid_by', 'tip_cents'],
  Users:     ['uid', 'email', 'name', 'phone', 'address', 'zip', 'updated_at', 'address2', 'contact_email', 'stripe_customer'], // new columns go at the end
  Requests:  ['id', 'created_at', 'status', 'uid', 'name', 'phone', 'email', 'zip', 'product_id', 'preferred', 'notes', 'lang', 'address'],
  TextQueue: ['id', 'created_at', 'order_id', 'phone', 'message', 'status', 'sent_at'],
  Settings:  ['key', 'value'],
  // Weekly orders: the same breads every week, charged to the saved card on the night of the cutoff.
  Standing:  ['id', 'created_at', 'status', 'uid', 'name', 'phone', 'email', 'address', 'zip', 'lang', 'items',
              'weekday', 'slot_start', 'slot_end', 'notes', 'customer', 'payment_method', 'first_order',
              'last_date', 'skip_date', 'noticed_date', 'failed_date'],
  // People who asked for a Friday "order by Saturday night" email.
  Reminders: ['email', 'created_at', 'status', 'name', 'lang', 'items', 'last_sent', 'uid'],
};

const DEFAULT_SETTINGS = {
  business_name: 'Miel',
  // Hamptons-area ZIP codes. Edit this row in the Settings tab to change where you deliver.
  // East Hampton, Amagansett, Montauk, Sag Harbor, Wainscott, Sagaponack, Bridgehampton, Water Mill, Southampton, Hampton Bays
  allowed_zips: '11937, 11930, 11954, 11963, 11975, 11962, 11932, 11976, 11968, 11946',
  min_days_ahead: '1',  // 1 = earliest delivery is tomorrow
  // Weekly delivery times (the bread takes Sunday and Monday). Format: "Day HH:MM-HH:MM", separated by commas.
  delivery_times: 'Tuesday 07:00-10:00, Tuesday 17:00-21:00',
  preferred_day: 'Tuesday',  // picked by default on the site
  delivery_capacity: '15',   // orders per delivery time; change it here or on the admin page's Slots table
  order_cutoff_day: 'Saturday',
  order_cutoff_time: '23:59',
  weeks_ahead: '4',          // how many weeks ahead are open for ordering
  delivery_note: 'Delivered Tuesday, 7–10am or 5–9pm · Order by Saturday night',
  // Customer emails come from this address once RESEND_API_KEY is set (see SETUP.md); until then, from the
  // Google account running this script. Replies go to reply_to (blank = the first ADMIN_EMAILS address).
  email_from: 'Miel <hello@mielhamptons.com>',
  reply_to: '',        // where customer replies go (blank = the first ADMIN_EMAILS address)
  contact_phone: '6316446390', // shown to customers ("Questions? Text or call Lucy at …"); blank hides it
  contact_name: 'Lucy',       // used in "Text Lucy at …" and in the reminder texts she sends
  contact_email: '',           // optional address shown to customers on the site (e.g. hello@mielhamptons.com)
  auto_texts: 'FALSE',         // TRUE only if the Mac text relay is running; otherwise customers get emails
  max_quantity: '10',
  nightly_hour: '18', // 24-hour clock: when buyers get their night-before reminder and you get tomorrow's list
  admin_lang: 'es',   // language of the emails to you (es or en). Customers always get their own language.
  admin_maps: 'apple', // apple or google: which maps app your delivery routes open in
};

const SITE_URL = 'https://mielhamptons.com';
const ADMIN_PAGE = SITE_URL + '/admin.html';

// Where the static menu file is published (GitHub Pages serves it next to the pages).
const MENU_REPO = 'adrimayy/miel';
const MENU_BRANCH = 'main';
const MENU_PATH = 'menu.json';
const MENU_SHEETS = { Products: true, Slots: true, Settings: true }; // edits here may change the menu

const ACTIONS = {
  // anyone
  getCatalog: getCatalog, getSlots: getSlots, quote: quote, checkAddress: checkAddress,
  ping: function () { return true; }, notifyOrder: notifyOrder, viewOrder: viewOrder,
  createOrder: createOrder, confirmOrder: confirmOrder, cancelOrder: cancelOrder,
  requestException: requestException,
  customerCancel: customerCancel, customerChangeTime: customerChangeTime,
  standingView: standingView, standingUpdate: standingUpdate, reminderGet: reminderGet, reminderSet: reminderSet,
  // signed-in buyers
  getProfile: getProfile, saveProfile: saveProfile, myOrders: myOrders, paySession: paySession,
  // admins
  adminData: adminData, adminSaveProduct: adminSaveProduct, adminRemoveProduct: adminRemoveProduct,
  adminSaveSlot: adminSaveSlot, adminRemoveSlot: adminRemoveSlot,
  adminSaveDiscount: adminSaveDiscount, adminRemoveDiscount: adminRemoveDiscount,
  adminSetOrderStatus: adminSetOrderStatus, adminRefund: adminRefund,
  adminSetRequestStatus: adminSetRequestStatus, adminSaveSetting: adminSaveSetting, adminCreateOrder: adminCreateOrder,
  // Mac text relay
  relayPull: relayPull, relayDone: relayDone,
};

/* ===================== HTTP entry points ===================== */

function doGet() {
  return ContentService.createTextOutput('Miel API is running.');
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = ACTIONS[req.action];
    if (!fn) throw new Error('Unknown action.');
    const user = req.idToken ? verifyUser_(req.idToken) : null;
    const data = fn(req, user);
    if (data && data.__text !== undefined) return ContentService.createTextOutput(data.__text);
    out = { ok: true, data: data };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ===================== One-time setup ===================== */

/** Run once from the Apps Script editor. Safe to run again. */
function setup() {
  const ss = ss_();
  Object.keys(SHEETS).forEach(function (name) {
    const s = ss.getSheetByName(name) || ss.insertSheet(name);
    s.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
    s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns()).setNumberFormat('@'); // keep everything as plain text (no auto dates), in every column
    s.setFrozenRows(1);
  });

  const have = {};
  readAll_('Settings').forEach(function (r) {
    have[r.key] = true;
    // The old placeholder names become Miel (a name you've set yourself is left alone).
    if (r.key === 'business_name' && /^(Sourdough|Miel) \(demo\)$/.test(r.value)) update_('Settings', r._row, { value: 'Miel' });
    if (r.key === 'contact_name' && (r.value === 'Edna' || r.value === 'Lucia')) update_('Settings', r._row, { value: 'Lucy' }); // she goes by Lucy
    // A ZIP list Sheets turned into one big number (119,301,193,…) is replaced with the current delivery towns.
    if (r.key === 'allowed_zips' && !/\b\d{5}\b/.test(String(r.value).replace(/,\d{3}(?=,|$)/g, ' '))) update_('Settings', r._row, { value: DEFAULT_SETTINGS.allowed_zips });
  });
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
    if (!have[k]) append_('Settings', { key: k, value: DEFAULT_SETTINGS[k] });
  });

  if (!readAll_('Products').length) {
    append_('Products', { id: 'country-loaf', name: 'Country Loaf', description: 'Classic white sourdough.', price_cents: 1400, sort: 1, active: 'TRUE' });
    append_('Products', { id: 'whole-wheat', name: 'Whole Wheat', description: 'Whole wheat sourdough.', price_cents: 1400, sort: 2, active: 'TRUE' });
  }
  // Earlier placeholder wording becomes the current one (wording you've written yourself is left alone).
  readAll_('Settings').forEach(function (r) {
    const old = { delivery_note: ['Delivered Tuesday mornings · Order by Saturday night', 'Delivered Tuesday morning or Monday night · Order by Saturday night'],
                  delivery_times: ['Tuesday 08:00-12:00, Monday 18:00-21:00'] };
    if (old[r.key] && old[r.key].indexOf(r.value) >= 0) { update_('Settings', r._row, { value: DEFAULT_SETTINGS[r.key] }); SETTINGS_CACHE = null; }
  });
  ensureWeeklySlots_(); // also clears out old times that aren't one of the weekly delivery times
  // The old sample "Seeded Rye" is really whole wheat: rename it once.
  readAll_('Products').forEach(function (p) {
    if (p.id === 'seeded-rye') update_('Products', p._row, { id: 'whole-wheat', name: 'Whole Wheat', description: 'Whole wheat sourdough.', photos: 'img/wheat-slices.jpg' });
  });
  // The "Raisin" loaf is really cranberry and walnut; it and Pepper Jack are $16 (a price you've changed yourself is left alone).
  readAll_('Products').forEach(function (p) {
    if (p.id === 'raisin') update_('Products', p._row, { id: 'cranberry-walnut', name: 'Cranberry Walnut',
      description: 'Sourdough with dried cranberries and walnuts.', price_cents: Number(p.price_cents) === 1400 ? 1600 : p.price_cents,
      photos: /raisin/.test(p.photos || '') ? 'img/cranberry.jpg|img/cranberry-loaf.jpg' : p.photos });
    if (p.id === 'pepper-jack' && Number(p.price_cents) === 1400) update_('Products', p._row, { price_cents: 1600 });
  });
  // Add the Pepper Jack and Cranberry Walnut loaves if they aren't there yet.
  const ids = readAll_('Products').map(function (p) { return p.id; });
  if (ids.indexOf('pepper-jack') < 0) append_('Products', { id: 'pepper-jack', name: 'Pepper Jack', description: 'Sourdough with pepper jack cheese.', price_cents: 1600, sort: 3, active: 'TRUE' });
  if (ids.indexOf('cranberry-walnut') < 0) append_('Products', { id: 'cranberry-walnut', name: 'Cranberry Walnut', description: 'Sourdough with dried cranberries and walnuts.', price_cents: 1600, sort: 4, active: 'TRUE' });
  // Spanish names for the breads, if none set yet (edit them on the admin page).
  const esNames = { 'country-loaf': ['Pan de Campo', 'Masa madre blanca clásica.'], 'whole-wheat': ['Integral', 'Masa madre de trigo integral.'],
    'pepper-jack': ['Pepper Jack', 'Masa madre con queso pepper jack.'], 'cranberry-walnut': ['Arándano y Nuez', 'Masa madre con arándanos secos y nueces.'] };
  readAll_('Products').forEach(function (p) {
    if (!p.name_es && esNames[p.id]) update_('Products', p._row, { name_es: esNames[p.id][0], description_es: esNames[p.id][1] });
  });
  // Sample photos (files live in the site's img folder) for the sample breads, if none set yet.
  const samplePhotos = { 'country-loaf': 'img/country-1.jpg|img/country-2.jpg|img/country-video.mp4|img/country-video-2.mp4', 'whole-wheat': 'img/wheat-slices.jpg',
                         'pepper-jack': 'img/pepperjack.jpg|img/pepperjack-2.jpg', 'cranberry-walnut': 'img/cranberry.jpg|img/cranberry-loaf.jpg' };
  readAll_('Products').forEach(function (p) {
    if (!p.photos && samplePhotos[p.id]) update_('Products', p._row, { photos: samplePhotos[p.id] });
  });
  if (!readAll_('Discounts').length) {
    append_('Discounts', { code: 'TEST10', type: 'percent', amount: 10, max_uses: '', uses: 0, active: 'TRUE' });
  }

  const handlers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  if (handlers.indexOf('reconcile') < 0) ScriptApp.newTrigger('reconcile').timeBased().everyMinutes(10).create();
  if (handlers.indexOf('publishMenu') < 0) ScriptApp.newTrigger('publishMenu').timeBased().everyMinutes(1).create();
  if (handlers.indexOf('nightly') < 0) ScriptApp.newTrigger('nightly').timeBased().everyHours(1).create();
  markMenuDirty_();
  console.log('publishMenu: ' + publishMenu());
}

/* ===================== Public actions ===================== */

function getCatalog() {
  const s = settings_();
  const products = readAll_('Products')
    .filter(function (p) { return isOn_(p.active); })
    .sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); })
    .map(function (p) {
      return { id: p.id, name: p.name, description: p.description, price_cents: Number(p.price_cents),
               ingredients: p.ingredients, size: p.size, storage: p.storage, name_es: p.name_es || '', description_es: p.description_es || '', ingredients_es: p.ingredients_es || '', storage_es: p.storage_es || '', size_es: p.size_es || '',
               photos: String(p.photos || '').split(/[|\n]+/).map(function (x) { return x.trim(); }).filter(Boolean) };
    });
  return { business_name: s.business_name, delivery_note: s.delivery_note || '', products: products,
           contact: contactInfo_(), allowed_zips: zips_(), max_quantity: Number(s.max_quantity) || 10,
           stripe_publishable_key: publishableKey_() };
}

function getSlots() {
  return availableSlots_();
}

function quote(req) {
  const q = price_(req, req.discount_code);
  return { subtotal_cents: q.subtotal, discount_cents: q.discount, total_cents: q.total, discount_code: q.code };
}

function createOrder(req, user) {
  const q = price_(req, req.discount_code);
  let zip = zip_(req.zip);
  if (zips_().indexOf(zip) < 0) throw new Error('Sorry, we only deliver in the Hamptons right now.');
  const name = clean_(req.name, 80);
  let address = clean_(req.address, 200);
  if (!name) throw new Error('Please add your name.');
  if (!address) throw new Error('Please add your street address.');
  // Make sure it's a real street address in our area; save it the way the map writes it.
  const place = checkAddress({ address: address, zip: zip });
  if (!place.ok) throw new Error(place.error);
  if (place.verified) { address = place.street; zip = place.zip; }
  // Apartment/unit from its own field is kept even when the map tidies the street ("5 Pantigo Rd, East Hampton, Apt 2").
  const unit = clean_(req.address2, 60);
  if (unit && address.toLowerCase().indexOf(unit.toLowerCase()) < 0) address = address + ', ' + unit;
  const phone = phone_(req.phone);
  const email = email_(req.email || (user ? user.email : ''));
  if (!email) throw new Error('Please add your email so we can send your confirmation.');

  const id = newId_();
  let slotLabel;
  withLock_(function () {
    const avail = availableSlots_().filter(function (x) { return x.id === req.slot_id; })[0];
    const slot = findRow_('Slots', 'id', req.slot_id);
    if (!avail || !slot) throw new Error('That delivery time just filled up. Please pick another.');
    update_('Slots', slot._row, { booked: Number(slot.booked || 0) + 1 });
    slotLabel = avail.label;
    append_('Orders', {
      id: id, created_at: now_(), status: 'pending_payment',
      account_type: user ? (user.isAdmin ? 'admin' : 'buyer') : 'guest', uid: user ? user.uid : '',
      name: name, phone: phone, email: email, address: address, zip: zip, address_check: place.verified ? 'verified' : 'not checked',
      lang: req.lang === 'es' ? 'es' : 'en',
      product_id: q.lines.map(function (l) { return l.id; }).join(','), product_name: q.summary, quantity: q.qty,
      items: JSON.stringify(q.lines.map(function (l) { return { id: l.id, name: l.name, qty: l.qty, unit_cents: l.unit_cents }; })),
      slot_id: req.slot_id, slot_label: slotLabel, discount_code: q.code,
      subtotal_cents: q.subtotal, discount_cents: q.discount, total_cents: q.total,
      notes: clean_(req.notes, 300), email_sent: 'FALSE', text_queued: 'FALSE',
      standing_id: req.weekly && q.total > 0 ? 'NEW' : '', remind: req.remind && !req.weekly ? 'TRUE' : '',
    });
  });

  // 100%-off orders skip Stripe entirely.
  if (q.total === 0) {
    finalize_(id);
    return { order_id: id, free: true };
  }

  try {
    if (q.total < 50) throw new Error('Card payments must be at least $0.50.');
    const params = {
      'amount': String(q.total),
      'currency': 'usd',
      'automatic_payment_methods[enabled]': 'true', // cards, Apple Pay, Google Pay, Link: whatever is on in Stripe
      'description': q.summary + ' (order #' + id + '), delivery ' + slotLabel,
      'metadata[order_id]': id,
    };
    if (email) params['receipt_email'] = email;
    // A weekly order saves the card (with Stripe, never here) so next week's bread can be charged automatically.
    // save_card says the payment form was set up for that; the two must match or Stripe refuses the payment.
    // saved_cards: a signed-in customer whose payment form is showing their saved cards. The payment must then
    // belong to that same Stripe customer. keep_card: they ticked "Save this card for next time".
    const mine = user && req.saved_cards ? stripeCustomer_(user, false) : '';
    if (mine) params['customer'] = mine;
    if (req.save_card) {
      if (!mine) params['customer'] = stripe_('post', 'customers', { email: email, name: name, phone: phone || '', 'metadata[source]': 'miel weekly order' }).id;
      params['setup_future_usage'] = 'off_session';
    } else if (mine && req.keep_card) {
      params['setup_future_usage'] = 'on_session';
    }
    const pi = stripe_('post', 'payment_intents', params);
    const o = findRow_('Orders', 'id', id);
    update_('Orders', o._row, { stripe_payment_id: pi.id });
    return { order_id: id, client_secret: pi.client_secret, total_cents: q.total };
  } catch (err) {
    releaseOrder_(id, 'cancelled');
    throw err;
  }
}

/** Called by success.html. Checks with Stripe that the order really is paid. */
function confirmOrder(req) {
  if (req.payment_intent) {
    const pi = stripe_('get', 'payment_intents/' + encodeURIComponent(req.payment_intent));
    const id = pi.metadata && pi.metadata.order_id;
    const o = findRow_('Orders', 'id', id);
    if (!o || o.stripe_payment_id !== pi.id) throw new Error('Order not found.');
    if (pi.status === 'succeeded') finalize_(id);
    const out = publicOrder_(findRow_('Orders', 'id', id));
    out.payment_status = pi.status;
    out.key = orderKey_(id); // they just paid: give the page its private order link
    return out;
  }
  const o = findRow_('Orders', 'id', String(req.order_id || ''));
  if (!o || o.status === 'pending_payment') throw new Error('Order not found.');
  return publicOrder_(o);
}

/** Called when the buyer goes back to edit their order before paying: frees their delivery time. */
function cancelOrder(req) {
  const o = findRow_('Orders', 'id', String(req.order_id || ''));
  if (!o || o.status !== 'pending_payment') return { status: o ? o.status : 'unknown' };
  if (o.stripe_payment_id) {
    const pi = stripe_('get', 'payment_intents/' + o.stripe_payment_id);
    if (pi.status === 'succeeded') { finalize_(o.id); return { status: 'paid' }; }
    if (pi.status === 'processing') return { status: 'pending_payment' };
    if (pi.status !== 'canceled') stripe_('post', 'payment_intents/' + o.stripe_payment_id + '/cancel', {});
  }
  releaseOrder_(o.id, 'cancelled');
  return { status: 'cancelled' };
}

/** "None of these times work" button. */
function requestException(req, user) {
  const zip = zip_(req.zip);
  if (zips_().indexOf(zip) < 0) throw new Error('Sorry, we only deliver in the Hamptons right now.');
  const name = clean_(req.name, 80);
  const preferred = clean_(req.preferred, 200);
  if (!name) throw new Error('Please add your name.');
  if (!preferred) throw new Error('Tell us what day and time would work.');
  const email = email_(req.email || (user ? user.email : ''));
  const phone = req.phone ? phone_(req.phone) : '';
  if (!email && !phone) throw new Error('Add a phone number or email so we can reply.');
  const id = newId_();
  const r = {
    id: id, created_at: now_(), status: 'open', uid: user ? user.uid : '', name: name, phone: phone, email: email,
    zip: zip, product_id: clean_(req.product_id, 120), preferred: preferred, notes: clean_(req.notes, 300),
    lang: req.lang === 'es' ? 'es' : 'en', address: clean_(req.address, 200),
  };
  append_('Requests', r);
  const admins = adminEmails_();
  if (admins.length) {
    tryMail_(admins.join(','), A_('Wants another time: ', 'Quiere otro horario: ') + name + ', ' + preferred,
      name + A_(' asked for: ', ' pidió: ') + preferred + '\n' + A_('Breads: ', 'Panes: ') + (requestBreads_(r) || '-') + '\n' + (r.address ? r.address + ', ' : 'ZIP ') + zip +
      '\n' + A_('Phone: ', 'Teléfono: ') + (phone ? prettyPhone_(phone) : '-') + '\n' + A_('Email: ', 'Correo: ') + (email || '-') + (r.notes ? '\n' + A_('Notes: ', 'Notas: ') + r.notes : '') +
      (email ? '\n\n' + A_('Reply to this email to write to ' + name + ' directly.', 'Responde a este correo para escribirle a ' + name + ' directamente.') : '') + '\n\n' + A_('All requests: ', 'Todas las solicitudes: ') + adminPage_(),
      email || '', // hitting Reply writes to the customer
      htmlWrap_(A_('Wants another time', 'Quiere otro horario'), requestCardHtml_(r)));
  }
  return { id: id };
}

/* ===================== Signed-in buyers ===================== */

function getProfile(req, user) {
  requireUser_(user);
  let u = findRow_('Users', 'uid', user.uid) || {};
  // First visit after signing in with Google: keep the name from the Google account, so it's already filled in.
  if (!u.name && user.name) {
    withLock_(function () {
      const cur = findRow_('Users', 'uid', user.uid);
      if (cur && cur.name) { u = cur; return; }
      upsert_('Users', 'uid', { uid: user.uid, email: user.email, name: clean_(user.name, 80), updated_at: now_() });
      u = findRow_('Users', 'uid', user.uid) || {};
    });
  }
  return { email: user.email, isAdmin: user.isAdmin, name: u.name || '', phone: u.phone || '', address: u.address || '',
           address2: u.address2 || '', zip: u.zip || '', contact_email: u.contact_email || user.email }; // confirmations go to the sign-in email unless changed
}

/* ---------- Saved cards for signed-in customers ----------
   The card itself lives with Stripe, attached to a Stripe "customer" for this account; the Sheet only keeps
   that customer's id. At checkout the payment form gets a short-lived pass (a customer session) that lets it
   show this person's saved cards, and nobody else's. */
function stripeCustomer_(user, create) {
  const u = findRow_('Users', 'uid', user.uid);
  if (u && u.stripe_customer) return u.stripe_customer;
  if (!create) return '';
  const cus = stripe_('post', 'customers', { email: user.email || '', name: (u && u.name) || user.name || '', 'metadata[uid]': user.uid, 'metadata[source]': 'miel account' });
  withLock_(function () { upsert_('Users', 'uid', { uid: user.uid, email: user.email, stripe_customer: cus.id, updated_at: now_() }); });
  return cus.id;
}
/** Checkout asks for this when someone is signed in. */
function paySession(req, user) {
  requireUser_(user);
  const cus = stripeCustomer_(user, true);
  // A card that a weekly order charges must not be removable from the payment form, or that weekly order breaks.
  const weekly = readAll_('Standing').some(function (s) { return s.customer === cus && s.status !== 'cancelled'; });
  const P = 'components[payment_element]';
  const params = { customer: cus };
  params[P + '[enabled]'] = 'true';
  params[P + '[features][payment_method_redisplay]'] = 'enabled';
  params[P + '[features][payment_method_remove]'] = weekly ? 'disabled' : 'enabled';
  // Cards saved by a payment (not by a tick box inside Stripe's form) count as "unspecified" or "limited": show those too.
  ['always', 'limited', 'unspecified'].forEach(function (v, i) { params[P + '[features][payment_method_allow_redisplay_filters][' + i + ']'] = v; });
  const s = stripe_('post', 'customer_sessions', params);
  return { client_secret: s.client_secret };
}

function saveProfile(req, user) {
  requireUser_(user);
  // Same checks as checkout, so a saved address is one we can actually deliver to.
  const address = clean_(req.address, 200);
  let zip = zip_(req.zip);
  if (address || zip) {
    if (!address) throw new Error('Please add your street address.');
    if (!/^\d{5}$/.test(zip)) throw new Error('Please add your 5-digit ZIP code.');
    if (zips_().indexOf(zip) < 0) throw new Error('Sorry, we only deliver in the Hamptons for now.');
    const a = checkAddress({ address: address, zip: zip });
    if (!a.ok) throw new Error(a.error);
    if (a.verified && a.zip) zip = a.zip;
  }
  const phone = req.phone ? phone_(req.phone) : '';
  const contact = email_(req.contact_email != null ? req.contact_email : req.email);
  withLock_(function () {
    upsert_('Users', 'uid', {
      uid: user.uid, email: user.email, name: clean_(req.name, 80), phone: phone,
      address: address, address2: clean_(req.address2, 60), zip: zip, updated_at: now_(),
      contact_email: contact && contact !== String(user.email || '').toLowerCase() ? contact : '',
    });
  });
  return getProfile(req, user);
}

function myOrders(req, user) {
  requireUser_(user);
  // Also orders placed under their email without signing in (guest checkout, or paid by Zelle and made by your mom),
  // but only once the sign-in has proven they own that email, so nobody can see someone else's orders.
  const mine = user.emailVerified && user.email ? String(user.email).toLowerCase() : '';
  return readAll_('Orders').filter(function (o) {
    return o.status !== 'pending_payment' && (o.uid === user.uid || (!!mine && String(o.email || '').toLowerCase() === mine));
  })
    .reverse().map(function (o) { const out = publicOrder_(o); out.key = orderKey_(o.id); return out; });
}

/* ===================== Admin ===================== */

function adminData(req, user) {
  requireAdmin_(user);
  try { withLock_(ensureWeeklySlots_); } catch (e) { console.error('weekly times: ' + e); } // keeps the Times tab tidy
  const strip = function (rows) { return rows.map(function (r) { delete r._row; return r; }); };
  const settings = {};
  readAll_('Settings').forEach(function (r) { settings[r.key] = r.value; });
  settings.allowed_zips = zips_().join(', ');
  return {
    products: strip(readAll_('Products')),
    slots: strip(readAll_('Slots')).sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); }),
    discounts: strip(readAll_('Discounts')),
    orders: strip(readAll_('Orders')).reverse().slice(0, 300),
    requests: strip(readAll_('Requests')).reverse().slice(0, 200),
    standing: strip(readAll_('Standing')).filter(function (x) { return x.status !== 'cancelled'; })
      .map(function (x) { delete x.customer; delete x.payment_method; return x; }),
    settings: settings,
  };
}

function adminSaveProduct(req, user) {
  requireAdmin_(user);
  const p = req.item || {};
  const name = clean_(p.name, 80);
  if (!name) throw new Error('A product needs a name.');
  const price = Math.round(Number(p.price_cents));
  if (!(price >= 0)) throw new Error('Price must be a number.');
  withLock_(function () {
    let id = clean_(p.id, 60);
    if (!id) {
      id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bread';
      if (findRow_('Products', 'id', id)) id += '-' + newId_().toLowerCase().slice(0, 4);
    }
    upsert_('Products', 'id', {
      id: id, name: name, description: clean_(p.description, 300), price_cents: price,
      sort: Number(p.sort) || 0, active: isOn_(p.active) ? 'TRUE' : 'FALSE',
      ingredients: clean_(p.ingredients, 300), size: clean_(p.size, 80), storage: clean_(p.storage, 200),
      name_es: clean_(p.name_es, 80), description_es: clean_(p.description_es, 300), ingredients_es: clean_(p.ingredients_es, 300), storage_es: clean_(p.storage_es, 200), size_es: clean_(p.size_es, 80),
      photos: clean_(p.photos, 1000),
    });
  });
  return adminData(req, user);
}

function adminRemoveProduct(req, user) {
  requireAdmin_(user);
  withLock_(function () {
    const p = findRow_('Products', 'id', req.id);
    if (p) deleteRow_('Products', p._row); // past orders keep the product name, so this is safe
  });
  return adminData(req, user);
}

function adminSaveSlot(req, user) {
  requireAdmin_(user);
  const s = req.item || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) throw new Error('Date must look like 2026-12-05.');
  if (!/^\d{2}:\d{2}$/.test(s.start || '') || !/^\d{2}:\d{2}$/.test(s.end || '')) throw new Error('Times must look like 09:00.');
  if (s.end <= s.start) throw new Error('End time must be after start time.');
  const cap = Math.floor(Number(s.capacity));
  if (!(cap >= 0)) throw new Error('Capacity must be a number.');
  withLock_(function () {
    const existing = s.id ? findRow_('Slots', 'id', s.id) : null;
    upsert_('Slots', 'id', {
      id: existing ? existing.id : 'X' + newId_(), date: s.date, start: s.start, end: s.end, capacity: cap, // X = added by hand
      booked: existing ? existing.booked : 0, active: isOn_(s.active) ? 'TRUE' : 'FALSE',
    });
  });
  return adminData(req, user);
}

function adminRemoveSlot(req, user) {
  requireAdmin_(user);
  withLock_(function () {
    const s = findRow_('Slots', 'id', req.id);
    if (!s) return;
    if (Number(s.booked) > 0) throw new Error('This time has orders. Turn it off instead to stop new bookings.');
    deleteRow_('Slots', s._row);
  });
  return adminData(req, user);
}

function adminSaveDiscount(req, user) {
  requireAdmin_(user);
  const d = req.item || {};
  const code = String(d.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,30}$/.test(code)) throw new Error('Codes use letters and numbers only.');
  if (['percent', 'dollars'].indexOf(d.type) < 0) throw new Error('Type must be percent or dollars.');
  const amount = Number(d.amount);
  if (!(amount > 0) || (d.type === 'percent' && amount > 100)) throw new Error('Amount looks wrong.');
  const maxUses = String(d.max_uses || '').trim();
  if (maxUses && !(Number(maxUses) >= 1)) throw new Error('Max uses must be blank or a number.');
  withLock_(function () {
    const existing = findRow_('Discounts', 'code', code);
    upsert_('Discounts', 'code', {
      code: code, type: d.type, amount: amount, max_uses: maxUses, uses: existing ? existing.uses : 0,
      active: isOn_(d.active) ? 'TRUE' : 'FALSE',
    });
  });
  return adminData(req, user);
}

function adminRemoveDiscount(req, user) {
  requireAdmin_(user);
  withLock_(function () {
    const d = findRow_('Discounts', 'code', req.code);
    if (d) deleteRow_('Discounts', d._row);
  });
  return adminData(req, user);
}

function adminSetOrderStatus(req, user) {
  requireAdmin_(user);
  const o = findRow_('Orders', 'id', req.id);
  if (!o) throw new Error('Order not found.');
  if (req.status === 'delivered') {
    if (o.status !== 'paid') throw new Error('Only paid orders can be marked delivered.');
    const first = !o.delivered_at; // undo + redo doesn't email twice
    update_('Orders', o._row, { status: 'delivered', delivered_at: o.delivered_at || now_() });
    if (first) sendDelivered_(findRow_('Orders', 'id', o.id));
  } else if (req.status === 'paid') { // undo a tap on "Mark delivered"
    if (o.status !== 'delivered') throw new Error('Only delivered orders can be moved back.');
    update_('Orders', o._row, { status: 'paid' });
  } else if (req.status === 'cancelled') {
    releaseOrder_(o.id, 'cancelled'); // note: does NOT refund — use Refund for paid orders
    if (o.status === 'paid') cancelledMail_(o, false);
  } else {
    throw new Error('Unknown status.');
  }
  return adminData(req, user);
}

function adminRefund(req, user) {
  requireAdmin_(user);
  const o = findRow_('Orders', 'id', req.id);
  if (!o || (o.status !== 'paid' && o.status !== 'delivered')) throw new Error('Only paid orders can be refunded.');
  if (paidOutside_(o)) throw new Error(A_('This order was paid with ' + paidByName_(o) + '. Send the money back there, then use Cancel order.', 'Este pedido se pagó con ' + paidByName_(o, true) + '. Devuelve el dinero por ahí y luego usa Cancelar pedido.'));
  if (!o.stripe_payment_id) throw new Error('This order was free, so there is nothing to refund.');
  stripe_('post', 'refunds', { payment_intent: o.stripe_payment_id });
  releaseOrder_(o.id, 'refunded');
  if (o.status === 'paid') cancelledMail_(o, true);
  return adminData(req, user);
}

/** An order your mom makes herself after a customer paid her another way (Zelle or cash), usually agreed by text.
 *  Any date and time works, even one that isn't on the site. The customer gets the usual confirmation email
 *  (if she adds their email) and the order shows up in To deliver like any other. */
function adminCreateOrder(req, user) {
  requireAdmin_(user);
  const q = price_(req, '', true);
  const name = clean_(req.name, 80);
  let address = clean_(req.address, 200), zip = String(req.zip || '').replace(/\D/g, '').slice(0, 5);
  if (!name) throw new Error(A_('Add their name.', 'Falta el nombre.'));
  if (!address) throw new Error(A_('Add the street address.', 'Falta la dirección.'));
  if (zip.length !== 5) throw new Error(A_('Add the 5-digit ZIP code.', 'Falta el código postal de 5 números.'));
  const phone = req.phone ? phone_(req.phone) : '';
  const email = email_(req.email);
  if (!email) throw new Error(A_('Add their email so we can send the confirmation.', 'Falta el correo para mandarle la confirmación.'));
  let checked = 'not checked';
  try { const place = checkAddress({ address: address, zip: zip }); if (place.ok && place.verified) { address = place.street; zip = place.zip; checked = 'verified'; } } catch (e) {}
  const by = ['zelle', 'cash'].indexOf(req.paid_by) >= 0 ? req.paid_by : 'zelle';
  const paid = req.paid_cents === '' || req.paid_cents == null ? q.total : Math.round(Number(req.paid_cents));
  if (!(paid >= 0)) throw new Error(A_('The amount paid looks wrong.', 'La cantidad pagada no se ve bien.'));
  const date = String(req.date || ''), start = hhmm_(req.start || ''), end = hhmm_(req.end || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(A_('Pick the delivery date.', 'Elige la fecha de entrega.'));
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) throw new Error(A_('Pick the delivery time (from and to).', 'Elige el horario de entrega (desde y hasta).'));
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  if (date < today) throw new Error(A_('That date already passed.', 'Esa fecha ya pasó.'));
  const tomorrow = Utilities.formatDate(new Date(Date.now() + 864e5), tz_(), 'yyyy-MM-dd');
  // Tonight's emails already went out (or it's for today): this order won't be in them.
  const late = date === today || (date === tomorrow && PropertiesService.getScriptProperties().getProperty('NIGHTLY_DAY') === today);
  const id = newId_();
  withLock_(function () {
    // Same time as one on the site: book it there (even if it's full). Otherwise make a private one-off time
    // that stays off, so nobody else can book it.
    let slot = readAll_('Slots').filter(function (x) { return x.date === date && hhmm_(x.start) === start && hhmm_(x.end) === end; })[0];
    if (slot) update_('Slots', slot._row, { booked: Number(slot.booked || 0) + 1 });
    else { slot = { id: 'X' + newId_(), date: date, start: start, end: end, capacity: 1, booked: 1, active: 'FALSE' }; append_('Slots', slot); }
    append_('Orders', {
      id: id, created_at: now_(), status: 'paid', paid_at: now_(), paid_by: by,
      account_type: 'manual', uid: '', name: name, phone: phone, email: email, address: address, zip: zip, address_check: checked,
      lang: req.lang === 'es' ? 'es' : 'en',
      product_id: q.lines.map(function (l) { return l.id; }).join(','), product_name: q.summary, quantity: q.qty,
      items: JSON.stringify(q.lines.map(function (l) { return { id: l.id, name: l.name, qty: l.qty, unit_cents: l.unit_cents }; })),
      slot_id: slot.id, slot_label: dateLabel_(date) + ', ' + time12_(start) + '–' + time12_(end), discount_code: '',
      // Paid less than the breads cost: shown as a discount. Paid more: the extra is a tip.
      subtotal_cents: q.subtotal, discount_cents: Math.max(0, q.subtotal - paid), tip_cents: Math.max(0, paid - q.subtotal), total_cents: paid,
      notes: clean_(req.notes, 300), email_sent: 'FALSE', text_queued: 'FALSE', standing_id: '', remind: '',
      reminder_sent: late ? 'TRUE' : '', // the confirmation they just got already says when it arrives
    });
    if (req.request_id) { const r = findRow_('Requests', 'id', String(req.request_id)); if (r) update_('Requests', r._row, { status: 'handled' }); }
  });
  try { sendNotifications_(id); } catch (e) { console.error('manual order ' + id + ': ' + e); } // the 10-minute check retries
  let note = '';
  if (late && date === tomorrow) {
    try { sendTomorrow_(date); } catch (e) { console.error('late list ' + id + ': ' + e); } // a fresh list for tomorrow, with this order in it
    note = A_('It\'s for tomorrow, so we just emailed you an updated list for tomorrow with it in it.', 'Es para mañana: te mandamos por correo la lista de mañana actualizada, ya con este pedido.');
  } else if (date === today) {
    note = A_('It\'s for today, so it isn\'t in any of the nightly emails. It\'s under To deliver.', 'Es para hoy, así que no sale en los correos de la noche. Está en Por entregar.');
  }
  const out = adminData(req, user);
  out.created = id; out.note = note;
  return out;
}
/** Paid with Zelle or cash instead of on the site (so refunds are done by hand). */
function paidOutside_(o) { return o.paid_by === 'zelle' || o.paid_by === 'cash'; }
function paidByName_(o, es) { return o.paid_by === 'cash' ? (es ? 'efectivo' : 'cash') : 'Zelle'; }

/** Tells the customer their order was cancelled from the admin page (refunded to the card, or, if they paid
 *  with Zelle, that it's coming back that way). */
function cancelledMail_(o, refunded) {
  if (!o.email) return;
  const biz = settings_().business_name || 'Miel', es = o.lang === 'es', who = contactInfo_().name || 'Lucy';
  const T = function (en, sp) { return es ? sp : en; }, amt = money_(o.total_cents), paid = Number(o.total_cents) > 0;
  customerMail_(o.email, biz + T(': order #' + o.id + ' cancelled', ': pedido #' + o.id + ' cancelado'),
    T('Your order #' + o.id + ' (' + orderText_(o) + ', ' + o.slot_label + ') is cancelled.' +
        (refunded ? ' We refunded ' + amt + ' to your card. It usually shows up in 5 to 10 business days.' : paidOutside_(o) && paid ? ' ' + who + ' will send your ' + amt + ' back by ' + paidByName_(o) + '.' : '') +
        ' Questions? Just reply to this email.',
      'Tu pedido #' + o.id + ' (' + localText_(o) + ', ' + esLabel_(o.slot_label) + ') quedó cancelado.' +
        (refunded ? ' Te reembolsamos ' + amt + ' a tu tarjeta. Normalmente aparece en 5 a 10 días hábiles.' : paidOutside_(o) && paid ? ' ' + who + ' te devolverá tus ' + amt + (o.paid_by === 'cash' ? ' en efectivo.' : ' por Zelle.') : '') +
        ' ¿Preguntas? Solo responde a este correo.'),
    receiptHtml_(o, 'cancelled', { refunded: refunded }), o.lang);
}

function adminSetRequestStatus(req, user) {
  requireAdmin_(user);
  const r = findRow_('Requests', 'id', req.id);
  if (!r) throw new Error('Request not found.');
  update_('Requests', r._row, { status: req.status === 'open' ? 'open' : 'handled' });
  return adminData(req, user);
}

function adminSaveSetting(req, user) {
  requireAdmin_(user);
  if (!(req.key in DEFAULT_SETTINGS)) throw new Error('Unknown setting.');
  withLock_(function () { upsert_('Settings', 'key', { key: req.key, value: clean_(req.value, 2000) }); });
  return adminData(req, user);
}

/* ===================== Mac text relay ===================== */

function relayPull(req) {
  relayAuth_(req);
  let lines = [];
  withLock_(function () {
    readAll_('TextQueue').filter(function (t) { return t.status === 'queued'; }).slice(0, 20).forEach(function (t) {
      update_('TextQueue', t._row, { status: 'sending' });
      lines.push([t.id, t.phone, t.message.replace(/[\t\r\n]+/g, ' ')].join('\t'));
    });
  });
  return { __text: lines.join('\n') };
}

function relayDone(req) {
  relayAuth_(req);
  const t = findRow_('TextQueue', 'id', req.id);
  if (t) update_('TextQueue', t._row, { status: req.status === 'sent' ? 'sent' : 'failed', sent_at: now_() });
  return { __text: 'ok' };
}

function relayAuth_(req) {
  const secret = prop_('RELAY_SECRET');
  if (String(req.secret || '') !== secret) throw new Error('Not allowed.');
}

/* ===================== Payment bookkeeping ===================== */

/** Time-driven (every 10 min, installed by setup): catches payments whose buyer closed the tab,
 *  and frees delivery times held by checkouts abandoned for 30+ minutes. */
function reconcile() {
  readAll_('Orders').filter(function (o) { return o.status === 'pending_payment'; }).forEach(function (o) {
    try {
      const age = ageMinutes_(o.created_at);
      if (!o.stripe_payment_id) {
        if (age > 10) releaseOrder_(o.id, 'cancelled');
        return;
      }
      const pi = stripe_('get', 'payment_intents/' + o.stripe_payment_id);
      if (pi.status === 'succeeded') {
        finalize_(o.id);
      } else if (pi.status === 'canceled') {
        releaseOrder_(o.id, 'expired');
      } else if (pi.status !== 'processing' && age > 30) {
        stripe_('post', 'payment_intents/' + o.stripe_payment_id + '/cancel', {});
        releaseOrder_(o.id, 'expired');
      }
    } catch (err) {
      console.error('reconcile ' + o.id + ': ' + err);
    }
  });
  readAll_('Orders').filter(needsNotify_).forEach(function (o) {
    try { sendNotifications_(o.id); } catch (err) { console.error('notify ' + o.id + ': ' + err); }
  });
}

/** Marks an order paid exactly once. The emails and text go out right after, from notifyOrder
 *  (the confirmation page calls it) or the 10-minute check, so paying isn't slowed down by email. */
function finalize_(orderId) {
  let o = null;
  withLock_(function () {
    const cur = findRow_('Orders', 'id', orderId);
    if (!cur || cur.status !== 'pending_payment') return;
    update_('Orders', cur._row, { status: 'paid', paid_at: now_() });
    if (cur.discount_code) {
      const d = findRow_('Discounts', 'code', cur.discount_code);
      if (d) update_('Discounts', d._row, { uses: Number(d.uses || 0) + 1 });
    }
    o = cur;
  });
  return o;
}

/** Sends the confirmation email, text and your alert for a paid order, exactly once. */
function notifyOrder(req) {
  const o = req.order_id ? findRow_('Orders', 'id', String(req.order_id))
                         : findRow_('Orders', 'stripe_payment_id', String(req.payment_intent || ''));
  if (!o) throw new Error('Order not found.');
  return { sent: sendNotifications_(o.id) };
}
function sendNotifications_(orderId) {
  let o = null;
  withLock_(function () {
    const cur = findRow_('Orders', 'id', orderId);
    if (!cur || cur.status !== 'paid' || cur.notified) return;
    update_('Orders', cur._row, { notified: 'sending' }); // claim it so two callers can't both send
    o = cur;
  });
  if (!o) return false;
  let done = false;
  try { notify_(o); done = true; }
  finally {
    // If sending crashed, clear the claim so the 10-minute check tries again (instead of never sending).
    const row = findRow_('Orders', 'id', orderId);
    if (row) update_('Orders', row._row, { notified: done ? 'TRUE' : '' });
  }
  return true;
}
/** Paid in the last two days and nothing sent yet (older orders were notified the old way). */
function needsNotify_(o) {
  return o.status === 'paid' && !o.notified && o.email_sent !== 'TRUE' && o.text_queued !== 'TRUE' && ageMinutes_(o.paid_at || o.created_at) < 2880;
}

function notify_(o) {
  followups_(o); // sets up a weekly order / Friday reminders the customer asked for
  const biz = settings_().business_name;
  const osl = slotOf_(o), until = osl ? cutoffLabel_(osl.date) : '';
  const summary = orderText_(o) + ', delivered ' + o.slot_label + '. Total ' + money_(o.total_cents) + '.';
  const patch = {};
  if (o.email) {
    const es = o.lang === 'es';
    const ok = es
      ? customerMail_(o.email, biz + ': pedido #' + o.id + ' confirmado',
          '¡Gracias, ' + o.name + '!\n\nPedido #' + o.id + '\n' + localText_(o) + ', entrega ' + esLabel_(o.slot_label) + '. Total ' + money_(o.total_cents) + '.' +
          '\nEntrega en: ' + o.address + ', ' + o.zip + (o.discount_code ? '\nDescuento: ' + o.discount_code + ' (−' + money_(o.discount_cents) + ')' : '') +
          '\n\nVer, cambiar o cancelar tu pedido' + (until ? ' (hasta el ' + cutoffText_(until, true) + ')' : '') + ': ' + orderLink_(o),
          receiptHtml_(o, 'confirmed'), 'es')
      : customerMail_(o.email, biz + ': order #' + o.id + ' confirmed',
          'Thanks, ' + o.name + '!\n\nOrder #' + o.id + '\n' + summary + '\nDelivering to: ' + o.address + ', ' + o.zip +
          (o.discount_code ? '\nDiscount: ' + o.discount_code + ' (−' + money_(o.discount_cents) + ')' : '') +
          '\n\nView, change or cancel your order' + (until ? ' (until ' + cutoffText_(until) + ')' : '') + ': ' + orderLink_(o),
          receiptHtml_(o, 'confirmed'));
    patch.email_sent = ok ? 'TRUE' : 'FAILED';
  }
  if (o.phone && isOn_(settings_().auto_texts)) { // only when the Mac text relay is running
    append_('TextQueue', {
      id: 'T' + newId_(), created_at: now_(), order_id: o.id, phone: o.phone, status: 'queued', sent_at: '',
      message: biz + ': order #' + o.id + ' confirmed! ' + summary,
    });
    patch.text_queued = 'TRUE';
  }
  const row = findRow_('Orders', 'id', o.id);
  if (row) update_('Orders', row._row, patch);

  // Alert you (every address in ADMIN_EMAILS).
  const admins = o.account_type === 'manual' ? [] : adminEmails_(); // she made it herself, no need to tell her
  if (admins.length) {
    const paid = A_('Paid: ', 'Pagado: ') + money_(o.total_cents) + (o.discount_code ? A_(' (code ', ' (código ') + o.discount_code + ')' : '');
    o.weekly_tag = weeklyTag_(o);
    const firstName = String(o.name || '').split(' ')[0];
    const kind = o.account_type === 'weekly' ? A_('Weekly order #', 'Pedido semanal #')
      : o.standing_id && /^W/.test(o.standing_id) ? A_('New weekly customer! Order #', '¡Nuevo cliente semanal! Pedido #') : A_('New order #', 'Nuevo pedido #');
    tryMail_(admins.join(','), kind + o.id + ': ' + aText_(o) + ', ' + aWhen_(o.slot_label),
      aLines_(o) + aWhen_(o.slot_label) + '\n' + paid +
      (o.email ? '\n\n' + A_('Reply to this email to write to ' + o.name + ' directly.', 'Responde a este correo para escribirle a ' + o.name + ' directamente.') : '') + '\n\n' + A_('All orders: ', 'Todos los pedidos: ') + adminPage_(),
      o.email || '', // hitting Reply writes to the customer
      htmlWrap_(kind + o.id, orderCardHtml_(o, false, o.account_type === 'weekly' ? { label: A_('Text ', 'Escribir a ') + firstName, text: '' } : null) +
        '<p style="margin:14px 0 0;color:#5A625C">' + htmlEsc_(paid) + (o.email ? ' · ' + A_('Hit Reply to write to ' + htmlEsc_(firstName) + ' directly.', 'Responde a este correo para escribirle a ' + htmlEsc_(firstName) + ' directamente.') : '') + '</p>'));
  }
}

/** The details you need to deliver an order, as plain-text lines. */
function orderLines_(o) {
  return '#' + o.id + '  ' + orderText_(o) + '\n' +
    o.name + ' · ' + (o.phone || 'no phone') + (o.email ? ' · ' + o.email : '') + '\n' +
    o.address + ', ' + o.zip + (o.notes ? '\nNotes: ' + o.notes : '') + '\n';
}

/* ---------- One-tap contact buttons in your emails ---------- */
const BTN_ = 'display:inline-block;margin:4px 6px 0 0;padding:10px 14px;border-radius:999px;text-decoration:none;font:600 13px/1 Mulish,Helvetica,Arial,sans-serif;letter-spacing:.01em;border:1px solid #1D6B73;color:#1D6B73;';
function htmlEsc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function prettyPhone_(p) { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(p || ''); }
/** How customers reach you: Settings contact_phone / contact_name, and where email replies go. */
function contactInfo_() {
  const st = settings_(), d = String(st.contact_phone || '').replace(/\D/g, '').slice(-10);
  return { name: String(st.contact_name || '').trim(), phone: d.length === 10 ? '+1' + d : '', phone_pretty: d.length === 10 ? prettyPhone_(d) : '',
           email: String(st.contact_email || '').trim() };
}
/** Opens the address in the phone's own maps app (Apple Maps on iPhone/Mac, the default app on Android, else Google Maps). */
function mapsUrl_(o, pin) { return SITE_URL + '/map.html?' + (pin ? '' : 'go=1&') + 'a=' + encodeURIComponent(o.address + ', NY ' + o.zip); }
/** All of a run's stops in order, as one route from wherever you are: Apple Maps (admin_maps = apple) or Google Maps. */
function routeUrl_(orders) {
  const stops = orders.map(function (o) { return o.address + ', NY ' + o.zip; });
  const last = stops[stops.length - 1], mid = stops.slice(0, -1);
  if (String(settings_().admin_maps || 'apple').toLowerCase() !== 'google') {
    return 'https://maps.apple.com/directions?destination=' + encodeURIComponent(last) +
      mid.slice(0, 14).map(function (x) { return '&waypoint=' + encodeURIComponent(x); }).join('') + '&mode=driving';
  }
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(last) +
    (mid.length ? '&waypoints=' + encodeURIComponent(mid.slice(0, 9).join('|')) : '');
}
function mapsName_() { return String(settings_().admin_maps || 'apple').toLowerCase() === 'google' ? 'Google Maps' : 'Apple Maps'; }
/* Texts your mom sends with one tap (they open in Messages, already written). */
function sender_() { const st = settings_(), n = String(st.contact_name || '').trim(), b = st.business_name || 'Miel'; return n ? n + ' from ' + b : b; }
/** Gmail blocks sms: links, so email buttons open our text page, which opens Messages with the text written.
 *  (Normal ?parameters: Gmail's link redirect drops anything after # on iPhone.) */
function smsLink_(phone, text) { return SITE_URL + '/text.html?to=' + encodeURIComponent(phone) + (text ? '&body=' + encodeURIComponent(text) : ''); }
function senderEs_() { const st = settings_(), n = String(st.contact_name || '').trim(), b = st.business_name || 'Miel'; return n ? n + ' de ' + b : b; }
function reminderText_(o) {
  const f = String(o.name || '').split(' ')[0];
  return o.lang === 'es'
    ? '¡Hola ' + f + '! Soy ' + senderEs_() + '. Tu pan llega mañana, ' + esLabel_(o.slot_label) + ', a ' + o.address + '. ¡Responde aquí si no vas a estar!'
    : 'Hi ' + f + '! This is ' + sender_() + '. Your bread arrives tomorrow, ' + o.slot_label + ', at ' + o.address + '. Reply here if you won\'t be home!';
}
function thanksText_(o) {
  const f = String(o.name || '').split(' ')[0];
  return o.lang === 'es'
    ? '¡Hola ' + f + '! Soy ' + senderEs_() + '. ¡Gracias por tu pedido (' + localText_(o) + ')! Lo llevamos el ' + esLabel_(o.slot_label) + '.'
    : 'Hi ' + f + '! This is ' + sender_() + '. Thank you for your order (' + orderText_(o) + ')! We\'ll bring it ' + o.slot_label + '.';
}
function onWayText_(o) {
  const f = String(o.name || '').split(' ')[0];
  return o.lang === 'es'
    ? '¡Hola ' + f + '! Soy ' + senderEs_() + '. Tu pan va en camino y llega en unos 15 minutos.'
    : 'Hi ' + f + '! This is ' + sender_() + '. Your bread is on its way and will be there in about 15 minutes.';
}
/** An order as a little card with one-tap buttons. On the night-before list: "Text reminder" and "On my way" first. */
function orderCardHtml_(o, deliveryDay, primary) {
  const biz = settings_().business_name || 'Miel';
  const btns = [];
  const solid = BTN_ + 'background:#1D6B73;color:#fff';
  if (o.phone) {
    if (primary) {
      btns.push('<a href="' + smsLink_(o.phone, primary.text) + '" style="' + solid + '">' + htmlEsc_(primary.label) + '</a>');
    } else if (deliveryDay) {
      btns.push('<a href="' + smsLink_(o.phone, reminderText_(o)) + '" style="' + solid + '">' + A_('Text reminder', 'Mandar recordatorio') + '</a>');
      btns.push('<a href="' + smsLink_(o.phone, onWayText_(o)) + '" style="' + BTN_ + '">' + A_('Text "On my way"', 'Mandar "Voy en camino"') + '</a>');
    } else {
      btns.push('<a href="' + smsLink_(o.phone, thanksText_(o)) + '" style="' + solid + '">' + A_('Text a thank-you', 'Mandar un gracias') + '</a>');
    }
    btns.push('<a href="' + smsLink_(o.phone, '') + '" style="' + BTN_ + '">' + A_('Text', 'Mensaje') + '</a>');
    btns.push('<a href="tel:' + o.phone + '" style="' + BTN_ + '">' + A_('Call', 'Llamar') + '</a>');
  }
  // The email to the customer is in their language.
  if (o.email) btns.push('<a href="mailto:' + htmlEsc_(o.email) + '?subject=' + encodeURIComponent(o.lang === 'es' ? 'Tu pedido de ' + biz + (o.id ? ' #' + o.id : '') : 'Your ' + biz + ' order' + (o.id ? ' #' + o.id : '')) + '" style="' + BTN_ + '">' + A_('Email', 'Correo') + '</a>');
  btns.push('<a href="' + mapsUrl_(o) + '" style="' + BTN_ + '">' + A_('Map', 'Mapa') + '</a>');
  return '<div style="border:1px solid #E2D9C8;border-radius:10px;padding:12px 14px;margin:0 0 10px;background:#FBF8F2">' +
    '<div style="font-size:16px;font-weight:600">' + htmlEsc_(o.name) + ' · ' + htmlEsc_(aText_(o)) + '</div>' +
    '<div style="color:#24302E;margin-top:2px">' + htmlEsc_(o.address) + ', ' + htmlEsc_(o.zip) + (deliveryDay ? '' : ' · ' + htmlEsc_(aWhen_(o.slot_label))) + '</div>' +
    '<div style="color:#5A625C;font-size:14px;margin-top:2px">' + htmlEsc_(prettyPhone_(o.phone)) + (o.email ? ' · ' + htmlEsc_(o.email) : '') + (o.id ? ' · #' + htmlEsc_(o.id) : '') +
      (aes_() ? (o.lang === 'es' ? '' : ' · <b style="color:#1D6B73">Speaks English</b>') : (o.lang === 'es' ? ' · <b style="color:#1D6B73">Habla español</b>' : '')) + '</div>' +
    (o.weekly_tag ? '<div style="margin-top:4px;font-size:14px;color:#1D6B73;font-weight:600">' + htmlEsc_(o.weekly_tag) + '</div>' : '') +
    (o.notes ? '<div style="margin-top:6px;padding:6px 10px;background:#F5EFE4;border-radius:6px">' + A_('Note: ', 'Nota: ') + htmlEsc_(o.notes) + '</div>' : '') +
    '<div style="margin-top:8px">' + btns.join('') + '</div></div>';
}
/** "2x country-loaf, 1x whole-wheat" → "2 × Country Loaf, 1 × Whole Wheat" */
function requestBreads_(r) {
  const names = {};
  readAll_('Products').forEach(function (p) { names[p.id] = aes_() && p.name_es ? p.name_es : p.name; });
  return String(r.product_id || '').split(/,\s*/).filter(Boolean).map(function (x) {
    const m = x.match(/^(\d+)x (.+)$/); return m ? m[1] + ' × ' + (names[m[2]] || m[2]) : (names[x] || x);
  }).join(', ');
}
/** A delivery-time request as a card with one-tap Text / Call / Email, like the order emails. */
function requestCardHtml_(r) {
  const biz = settings_().business_name || 'Miel', c = contactInfo_(), first = String(r.name || '').split(' ')[0];
  const es = r.lang === 'es', me = c.name || biz;
  const reply = es ? 'Hola ' + first + ', soy ' + me + ' de ' + biz + '. Sobre tu pedido para ' + r.preferred + ': '
                   : 'Hi ' + first + ', this is ' + me + ' from ' + biz + '. About your bread for ' + r.preferred + ': ';
  const solid = BTN_ + 'background:#1D6B73;color:#fff', btns = [];
  if (r.phone) {
    btns.push('<a href="' + smsLink_(r.phone, reply) + '" style="' + solid + '">' + A_('Text ', 'Escribir a ') + htmlEsc_(first) + '</a>');
    btns.push('<a href="tel:' + r.phone + '" style="' + BTN_ + '">' + A_('Call', 'Llamar') + '</a>');
  }
  if (r.email) btns.push('<a href="mailto:' + htmlEsc_(r.email) + '?subject=' + encodeURIComponent((es ? 'Tu pan de ' : 'Your bread from ') + biz) +
    '&body=' + encodeURIComponent(reply) + '" style="' + (r.phone ? BTN_ : solid) + '">' + A_('Email', 'Correo') + '</a>');
  if (r.address) btns.push('<a href="' + mapsUrl_({ address: r.address, zip: r.zip }) + '" style="' + BTN_ + '">' + A_('Map', 'Mapa') + '</a>');
  btns.push('<a href="' + adminPage_() + '" style="' + BTN_ + '">' + A_('Open admin page', 'Abrir el panel') + '</a>');
  const breads = requestBreads_(r);
  return '<p style="margin:0 0 12px;color:#5A625C">' + A_('Someone wants bread but none of the open delivery times work for them. Get in touch to sort out a time, then mark it Done on the admin page.',
      'Alguien quiere pan pero ninguno de los horarios le funciona. Comunícate para acordar un horario y luego márcalo como Listo en el panel.') + '</p>' +
    '<div style="border:1px solid #E2D9C8;border-left:3px solid #51A8B1;border-radius:10px;padding:12px 14px;margin:0 0 10px;background:#FBF8F2">' +
    '<div style="font-size:16px;font-weight:600">' + htmlEsc_(r.name) + A_(' wants ', ' quiere ') + '<span style="color:#1D6B73">' + htmlEsc_(r.preferred) + '</span></div>' +
    (breads ? '<div style="margin-top:2px">' + htmlEsc_(breads) + '</div>' : '') +
    '<div style="color:#24302E;margin-top:2px">' + (r.address ? htmlEsc_(r.address) + ', ' : 'ZIP ') + htmlEsc_(r.zip) + '</div>' +
    '<div style="color:#5A625C;font-size:14px;margin-top:2px">' + [r.phone ? htmlEsc_(prettyPhone_(r.phone)) : '', r.email ? htmlEsc_(r.email) : ''].filter(Boolean).join(' · ') +
      (aes_() ? (es ? '' : ' · <b style="color:#1D6B73">Speaks English</b>') : (es ? ' · <b style="color:#1D6B73">Habla español</b>' : '')) + '</div>' +
    (r.notes ? '<div style="margin-top:6px;padding:6px 10px;background:#F5EFE4;border-radius:6px">' + A_('Note: ', 'Nota: ') + htmlEsc_(r.notes) + '</div>' : '') +
    '<div style="margin-top:8px">' + btns.join('') + '</div></div>';
}
/** "Weekly customer · every Tuesday" for the cards in your emails. */
function weeklyTag_(o) {
  const st = o.standing_id && /^W/.test(o.standing_id) ? findRow_('Standing', 'id', o.standing_id) : null;
  if (!st) return '';
  const day = WEEKDAYS_[Number(st.weekday)] || '';
  const win = time12_(st.slot_start) + '–' + time12_(st.slot_end);
  const every = A_('every ' + day.charAt(0).toUpperCase() + day.slice(1) + ', ' + win,
    'cada ' + ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][Number(st.weekday)] + ', ' + esLabel_(win));
  if (o.account_type === 'weekly') return A_('Weekly customer · ', 'Cliente semanal · ') + every;
  return A_('New weekly customer · repeats ', 'Nuevo cliente semanal · se repite ') + every;
}
/** One of your alerts, as a card with Text / Call / Email buttons. intro is plain text. */
function adminCardMail_(subject, title, intro, o, primary, extraText) {
  const admins = adminEmails_();
  if (!admins.length) return;
  o.weekly_tag = o.weekly_tag || weeklyTag_(o);
  const first = String(o.name || '').split(' ')[0];
  primary = primary || { label: A_('Text ', 'Escribir a ') + first, text: '' }; // never a "thank-you" text for these
  tryMail_(admins.join(','), subject,
    intro + '\n\n' + aLines_(o) + (o.slot_label ? aWhen_(o.slot_label) + '\n' : '') + (extraText ? '\n' + extraText + '\n' : '') +
    (o.email ? '\n' + A_('Reply to this email to write to ' + first + ' directly.', 'Responde a este correo para escribirle a ' + first + ' directamente.') : '') + '\n' + A_('All orders: ', 'Todos los pedidos: ') + adminPage_(),
    o.email || '',
    htmlWrap_(title, '<p style="margin:0 0 12px;color:#24302E;font-size:15px;line-height:1.5">' + htmlEsc_(intro).replace(/\n/g, '<br>') + '</p>' + orderCardHtml_(o, false, primary) +
      (extraText ? '<p style="margin:10px 0 0;color:#5A625C">' + htmlEsc_(extraText) + '</p>' : '') +
      (o.email ? '<p style="margin:10px 0 0;color:#5A625C">' + A_('Hit Reply to write to ' + htmlEsc_(first) + ' directly.', 'Responde a este correo para escribirle a ' + htmlEsc_(first) + ' directamente.') + '</p>' : '')));
}
/** A text from Lucy, in the customer's language. */
function lucyText_(o, en, es) {
  const c = contactInfo_(), biz = settings_().business_name || 'Miel', first = String(o.name || '').split(' ')[0], me = c.name || biz;
  return o.lang === 'es' ? 'Hola ' + first + ', soy ' + me + ' de ' + biz + '. ' + es : 'Hi ' + first + ', this is ' + me + ' from ' + biz + '. ' + en;
}
/** "Saturday night (Dec 12)" → "Saturday night, Dec 12" / "sábado en la noche, 12 de dic" */
function cutoffText_(label, es) {
  const m = String(label || '').match(/^(\w+) (night|[\d:apm]+) \((\w+) (\d+)\)$/);
  if (!m) return label;
  if (!es) return m[1] + ' ' + m[2] + ', ' + m[3] + ' ' + m[4];
  const d = { Sunday: 'domingo', Monday: 'lunes', Tuesday: 'martes', Wednesday: 'miércoles', Thursday: 'jueves', Friday: 'viernes', Saturday: 'sábado' }[m[1]] || m[1];
  return d + ' ' + (m[2] === 'night' ? 'en la noche' : esLabel_(m[2])) + ', ' + m[4] + ' de ' + (ES_MO_[m[3]] || m[3]);
}
/* ---------- Emails to you: in admin_lang (Spanish by default). Texts to customers stay in their language. ---------- */
function aes_() { return String(settings_().admin_lang || 'es').toLowerCase().indexOf('es') === 0; }
function A_(en, es) { return aes_() ? es : en; }
function adminPage_() { return ADMIN_PAGE + (aes_() ? '?lang=es' : ''); }
/** Dates and times in your language: "Tue, Dec 15, 7am–10am" → "mar 15 de dic, 7–10 a. m." */
function aWhen_(label) { return aes_() ? esLabel_(label) : label; }
/** The breads with names in your language. */
function aText_(o) { return aes_() ? localText_(Object.assign({}, o, { lang: 'es' })) : orderText_(o); }
function aLines_(o) {
  return '#' + (o.id || '') + '  ' + aText_(o) + '\n' + o.name + ' · ' + (o.phone ? prettyPhone_(o.phone) : A_('no phone', 'sin teléfono')) + (o.email ? ' · ' + o.email : '') + '\n' +
    o.address + ', ' + o.zip + (o.notes ? '\n' + A_('Notes: ', 'Notas: ') + o.notes : '') + '\n';
}
function htmlWrap_(title, inner) {
  // Same type as the customer emails and the site: Forum for the title, Mulish for everything else.
  return '<link href="https://fonts.googleapis.com/css2?family=Forum&family=Mulish:wght@400;600;700&display=swap" rel="stylesheet">' +
    '<div style="max-width:560px;font:15px/1.5 Mulish,Helvetica,Arial,sans-serif;color:#24302E">' +
    '<div style="font:31px/1.1 Forum,Georgia,\'Times New Roman\',serif;color:#24302E;margin:0 0 16px">' + htmlEsc_(title) + '</div>' + inner +
    '<p style="margin-top:18px;font-size:13px"><a href="' + adminPage_() + '" style="color:#1D6B73">' + A_('All orders', 'Todos los pedidos') + '</a></p></div>';
}

/* ===================== Night-before reminders + tomorrow's list ===================== */

/** Time-driven every hour (installed by setup); does its work once a day at the Settings "nightly_hour".
 *  Texts/emails each buyer delivering tomorrow, and emails you tomorrow's bake list and route. */
function nightly(force) {
  const props = PropertiesService.getScriptProperties();
  const now = new Date();
  try { standingTick_(now); } catch (e) { console.error('weekly orders: ' + e); } // every hour: charges weekly orders before the cutoff
  const today = Utilities.formatDate(now, tz_(), 'yyyy-MM-dd');
  const hour = Number(Utilities.formatDate(now, tz_(), 'H'));
  if (force !== true) {
    if (hour !== Number(settings_().nightly_hour || 18) || props.getProperty('NIGHTLY_DAY') === today) return 'not now';
  }
  props.setProperty('NIGHTLY_DAY', today);
  try { ensureWeeklySlots_(); } catch (e) { console.error('weekly times: ' + e); }
  try { standingNotices_(now); } catch (e) { console.error('weekly notices: ' + e); }
  try { fridayReminders_(now); } catch (e) { console.error('friday reminders: ' + e); }
  const tomorrow = Utilities.formatDate(new Date(now.getTime() + 864e5), tz_(), 'yyyy-MM-dd');
  return sendTomorrow_(tomorrow);
}

/** Run this by hand from the editor to preview tonight's emails and reminders right now. */
function nightlyNow() { return nightly(true); }

function sendTomorrow_(date) {
  const slots = {};
  readAll_('Slots').forEach(function (s) { slots[s.id] = s; });
  const orders = readAll_('Orders')
    .filter(function (o) { return o.status === 'paid' && slots[o.slot_id] && slots[o.slot_id].date === date; })
    .sort(function (a, b) { return slots[a.slot_id].start.localeCompare(slots[b.slot_id].start) || a.created_at.localeCompare(b.created_at); });

  // 1. Reminders to buyers (once per order).
  const biz = settings_().business_name;
  let reminded = 0;
  orders.forEach(function (o) {
    if (o.reminder_sent === 'TRUE') return;
    const text = biz + ': your bread arrives tomorrow, ' + o.slot_label + ', at ' + o.address +
      '. Won\'t be home? Reply to this message so we can sort it out. (Order #' + o.id + ')';
    if (o.phone && isOn_(settings_().auto_texts)) {
      append_('TextQueue', { id: 'T' + newId_(), created_at: now_(), order_id: o.id, phone: o.phone, message: text, status: 'queued', sent_at: '' });
    }
    if (o.email) {
      if (o.lang === 'es') customerMail_(o.email, biz + ': entrega mañana, ' + esLabel_(o.slot_label),
        biz + ': tu pan llega mañana, ' + esLabel_(o.slot_label) + ', a ' + o.address + '. ¿No vas a estar? Responde a este correo para arreglarlo. (Pedido #' + o.id + ')',
        receiptHtml_(o, 'tomorrow'), 'es');
      else customerMail_(o.email, biz + ': delivery tomorrow, ' + o.slot_label, text, receiptHtml_(o, 'tomorrow'));
    }
    update_('Orders', o._row, { reminder_sent: 'TRUE' });
    reminded++;
  });

  // 2. Tomorrow's list to you.
  const admins = adminEmails_();
  if (admins.length && orders.length) {
    const bake = {};
    orders.forEach(function (o) { (aes_() ? localItems_(Object.assign({}, o, { lang: 'es' })) : orderItems_(o)).forEach(function (l) { bake[l.name] = (bake[l.name] || 0) + l.qty; }); });
    let body = A_('BAKE', 'HORNEAR') + '\n' + Object.keys(bake).map(function (k) { return '  ' + bake[k] + ' × ' + k; }).join('\n') + '\n';
    let lastSlot = '';
    orders.forEach(function (o) {
      const s = slots[o.slot_id];
      const win = time12_(s.start) + '–' + time12_(s.end);
      if (win !== lastSlot) { body += '\n' + win.toUpperCase() + '\n'; lastSlot = win; }
      body += aLines_(o);
    });
    body += '\n' + A_('Reminder emails went to ' + reminded + (reminded === 1 ? ' customer' : ' customers') + ' just now.', 'Se mandó el recordatorio por correo a ' + reminded + (reminded === 1 ? ' cliente' : ' clientes') + '.') + '\n' + A_('All orders: ', 'Todos los pedidos: ') + adminPage_();
    const texting = orders.filter(function (o) { return o.phone; });
    let html = (texting.length ? '<div style="background:#F5EFE4;border-left:3px solid #51A8B1;border-radius:6px;padding:12px 14px;margin:0 0 18px">' +
        '<div style="font-weight:600;margin-bottom:4px">' + A_('Send tomorrow\'s reminder texts (', 'Manda los recordatorios de mañana (') + texting.length + ')</div>' +
        '<div style="color:#5A625C;font-size:14px;margin-bottom:6px">' + A_('Tap each one: Messages opens with the reminder already written. Just press send.',
          'Toca cada uno: Mensajes se abre con el recordatorio ya escrito, en el idioma de cada cliente. Solo dale enviar.') + '</div>' +
        texting.map(function (o) {
          return '<div style="margin:6px 0"><a href="' + smsLink_(o.phone, reminderText_(o)) + '" style="' + BTN_ + 'background:#1D6B73;color:#fff">' + A_('Text ', 'Escribir a ') +
            htmlEsc_(o.name) + '</a> <span style="color:#5A625C;font-size:14px">' + htmlEsc_(time12_(slots[o.slot_id].start) + '–' + time12_(slots[o.slot_id].end)) + '</span></div>';
        }).join('') + '</div>' : '') +
      '<h3 style="margin:0 0 6px;font:600 13px/1.4 Mulish,Helvetica,Arial,sans-serif;letter-spacing:.16em;color:#5A625C">' + A_('BAKE', 'HORNEAR') + '</h3>' +
      Object.keys(bake).map(function (k) { return '<div style="font-size:16px">' + bake[k] + ' × ' + htmlEsc_(k) + '</div>'; }).join('');
    lastSlot = '';
    orders.forEach(function (o) {
      const s = slots[o.slot_id], win = time12_(s.start) + '–' + time12_(s.end);
      if (win !== lastSlot) {
        // Each delivery window gets its own route: all its stops in Google Maps, starting from wherever you are.
        const run = orders.filter(function (x) { return slots[x.slot_id].start === s.start; });
        html += '<h3 style="margin:22px 0 6px;font:600 13px/1.4 Mulish,Helvetica,Arial,sans-serif;letter-spacing:.16em;color:#5A625C">' + win.toUpperCase() +
          ' · ' + run.length + A_(run.length === 1 ? ' STOP' : ' STOPS', run.length === 1 ? ' PARADA' : ' PARADAS') + '</h3>' +
          '<p style="margin:0 0 10px"><a href="' + routeUrl_(run) + '" style="' + BTN_ + 'background:#1D6B73;color:#fff">' + A_('Route for ' + win + ' in ' + mapsName_(), 'Ruta de ' + esLabel_(win) + ' en ' + mapsName_()) + '</a></p>';
        lastSlot = win;
      }
      html += orderCardHtml_(o, true);
    });
    html += '<p style="color:#5A625C;font-size:13px">' + A_('Reminder emails went to ' + reminded + (reminded === 1 ? ' customer' : ' customers') + ' just now.',
      'Se mandó el recordatorio por correo a ' + reminded + (reminded === 1 ? ' cliente' : ' clientes') + '.') + '</p>';
    tryMail_(admins.join(','), A_('Tomorrow (' + dateLabel_(date) + '): ' + orders.length + (orders.length === 1 ? ' delivery' : ' deliveries') +
      (texting.length ? ' · send ' + texting.length + ' reminder text' + (texting.length === 1 ? '' : 's') : ''),
      'Mañana (' + esLabel_(dateLabel_(date)) + '): ' + orders.length + (orders.length === 1 ? ' entrega' : ' entregas') +
      (texting.length ? ' · manda ' + texting.length + (texting.length === 1 ? ' recordatorio' : ' recordatorios') : '')), body, '',
      htmlWrap_(A_('Tomorrow · ' + dateLabel_(date), 'Mañana · ' + esLabel_(dateLabel_(date))), html));
  }
  return { date: date, deliveries: orders.length, reminded: reminded };
}

/** Sets a new status and gives the delivery time back if the order was holding one. */
function releaseOrder_(orderId, newStatus) {
  withLock_(function () {
    const o = findRow_('Orders', 'id', orderId);
    if (!o) return;
    if (o.status === 'pending_payment' || o.status === 'paid') {
      const s = findRow_('Slots', 'id', o.slot_id);
      if (s) update_('Slots', s._row, { booked: Math.max(0, Number(s.booked || 0) - 1) });
    }
    update_('Orders', o._row, { status: newStatus });
  });
}

/* ---------- Viewing an order on the site ---------- */
/** A private key for each order's link, so the link works but order numbers can't be guessed into. */
function orderKey_(id) {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('ORDER_LINK_SECRET');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('ORDER_LINK_SECRET', secret); }
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret + ':' + id, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(d).replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
}
function orderLink_(o) { return SITE_URL + '/view.html?o=' + encodeURIComponent(o.id) + '&k=' + orderKey_(o.id) + (o.lang === 'es' ? '&lang=es' : ''); }

/** Called by view.html: with the link's key, or with the order number plus the email or phone used to order. */
function viewOrder(req) {
  const id = String(req.order_id || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  const notFound = 'We couldn\'t find an order with that number and email or phone. Check your confirmation email.';
  if (!id) throw new Error('Add your order number.');
  const cache = CacheService.getScriptCache(), tries = 'view-tries:' + id;
  if (Number(cache.get(tries) || 0) >= 8) throw new Error('Too many tries. Please wait a few minutes, or text us.');
  const o = findRow_('Orders', 'id', id);
  let ok = false;
  if (o && o.status !== 'pending_payment') {
    if (req.key) ok = String(req.key) === orderKey_(o.id);
    else {
      const who = String(req.contact || '').trim().toLowerCase(), digits = who.replace(/\D/g, '').slice(-10);
      ok = (who.indexOf('@') > 0 && who === String(o.email || '').toLowerCase()) ||
           (digits.length === 10 && digits === String(o.phone || '').replace(/\D/g, '').slice(-10));
    }
  }
  if (!ok) { cache.put(tries, String(Number(cache.get(tries) || 0) + 1), 900); throw new Error(notFound); }
  const out = publicOrder_(o);
  out.first_name = String(o.name || '').split(' ')[0];
  out.address = o.address; out.zip = o.zip; out.notes = o.notes;
  out.subtotal_cents = Number(o.subtotal_cents); out.discount_cents = Number(o.discount_cents); out.tip_cents = Number(o.tip_cents) || 0;
  out.items = orderItems_(o).map(function (l) { return { id: l.id, name: l.name, qty: l.qty, unit_cents: l.unit_cents }; });
  out.key = orderKey_(o.id); // so the page can keep a working link
  Object.assign(out, changeInfo_(o));
  return out;
}

function publicOrder_(o) {
  return {
    id: o.id, created_at: o.created_at, status: o.status, product_name: o.product_name, quantity: Number(o.quantity),
    items: orderItems_(o).map(function (l) { return { name: l.name, qty: l.qty }; }), summary: orderText_(o),
    slot_label: o.slot_label, total_cents: Number(o.total_cents), discount_code: o.discount_code,
    has_email: !!o.email, has_phone: !!o.phone, paid_by: paidOutside_(o) ? paidByName_(o) : '',
    weekly: o.standing_id === 'NEW' || (/^W/.test(o.standing_id || '') && o.account_type !== 'weekly'), // the order that started a weekly order
  };
}

/* ===================== Pricing, slots, validation ===================== */

/** Prices an order of one or more breads. Takes req.items = [{product_id, quantity}, ...]
 *  (or the older single product_id + quantity). Every price comes from the Sheet, never from the browser. */
function price_(req, code, anyQty) {
  let items = req.items;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { items = null; } }
  if (!Array.isArray(items) || !items.length) items = [{ product_id: req.product_id, quantity: req.quantity }];
  if (items.length > 30) throw new Error('Too many breads in one order.');
  const products = readAll_('Products').filter(function (x) { return isOn_(x.active); });
  const merged = {}, order = [];
  items.forEach(function (it) {
    const id = String((it && (it.product_id || it.id)) || '');
    const n = Math.floor(Number(it && (it.quantity || it.qty)));
    const p = products.filter(function (x) { return x.id === id; })[0];
    if (!p) throw new Error('One of those breads is no longer available.');
    if (!(n >= 1)) throw new Error('Each bread needs a quantity of at least 1.');
    if (!merged[id]) { merged[id] = { id: p.id, name: p.name, qty: 0, unit_cents: Math.round(Number(p.price_cents)) }; order.push(id); }
    merged[id].qty += n;
  });
  const lines = order.map(function (id) { const l = merged[id]; l.line_cents = l.unit_cents * l.qty; return l; });
  const qty = lines.reduce(function (t, l) { return t + l.qty; }, 0);
  const max = Number(settings_().max_quantity) || 10;
  if (qty > max && !anyQty) throw new Error('You can order up to ' + max + ' loaves per delivery.');
  const subtotal = lines.reduce(function (t, l) { return t + l.line_cents; }, 0);
  let discount = 0, usedCode = '';
  code = String(code || '').trim().toUpperCase();
  if (code) {
    const d = readAll_('Discounts').filter(function (x) { return x.code.toUpperCase() === code && isOn_(x.active); })[0];
    if (!d) throw new Error('That discount code is not valid.');
    if (d.max_uses && Number(d.uses || 0) >= Number(d.max_uses)) throw new Error('That discount code has been used up.');
    discount = d.type === 'percent' ? Math.round(subtotal * Number(d.amount) / 100) : Math.round(Number(d.amount) * 100);
    discount = Math.min(discount, subtotal);
    usedCode = d.code;
  }
  const summary = lines.map(function (l) { return l.qty + ' × ' + l.name; }).join(', ');
  return { lines: lines, product: lines[0], qty: qty, subtotal: subtotal, discount: discount, total: subtotal - discount, code: usedCode, summary: summary };
}

/** The breads in an order: from the items column, or the older single-bread columns. */
function orderItems_(o) {
  if (o.items) { try { const a = JSON.parse(o.items); if (Array.isArray(a) && a.length) return a.map(function (l) { return { id: l.id, name: l.name, qty: Number(l.qty), unit_cents: Number(l.unit_cents) || 0 }; }); } catch (e) {} }
  const q = Number(o.quantity) || 1;
  return [{ id: String(o.product_id || '').split(',')[0], name: o.product_name, qty: q, unit_cents: Math.round(Number(o.subtotal_cents || o.total_cents) / q) }];
}
function orderText_(o) {
  if (!o.items && /×/.test(o.product_name || '')) return o.product_name; // multi-bread order before the items column existed
  return orderItems_(o).map(function (l) { return l.qty + ' × ' + l.name; }).join(', ');
}

function availableSlots_() {
  const minDays = Number(settings_().min_days_ahead);
  const first = Utilities.formatDate(new Date(Date.now() + (isNaN(minDays) ? 1 : minDays) * 864e5), tz_(), 'yyyy-MM-dd');
  return readAll_('Slots')
    .filter(function (s) { return isOn_(s.active) && s.date >= first && Number(s.capacity) - Number(s.booked || 0) > 0 && !pastCutoff_(s.date); })
    .sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); })
    .map(function (s) {
      const day = dateLabel_(s.date), time = time12_(s.start) + '–' + time12_(s.end);
      return { id: s.id, date: s.date, date_label: day, time_label: time, label: day + ', ' + time,
               order_by: cutoffLabel_(s.date), preferred: weekdayOf_(s.date) === weekday_(settings_().preferred_day || 'Tuesday'),
               remaining: Number(s.capacity) - Number(s.booked || 0) };
    });
}

/* ---------- Wording that follows the schedule in Settings (never a fixed "Tuesday" or "Saturday") ---------- */
const DAY_EN_ = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_ES_ = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function dayName_(i, es) { return (es ? DAY_ES_ : DAY_EN_)[((Number(i) % 7) + 7) % 7]; }
function cutoffWeekday_() { return weekday_(settings_().order_cutoff_day || 'Saturday'); }
/** "Saturday night" / "sábado en la noche" (or "Saturday at 12pm" / "sábado a las 12 p. m." for a daytime cutoff). */
function cutoffWords_(es) {
  const t = hhmm_(settings_().order_cutoff_time || '23:59'), late = Number(t.split(':')[0]) >= 18, d = dayName_(cutoffWeekday_(), es);
  if (late) return d + (es ? ' en la noche' : ' night');
  return d + (es ? ' a las ' + time12_(t).replace(/am$/, ' a. m.').replace(/pm$/, ' p. m.') : ' at ' + time12_(t));
}
/** The weekly-order email goes out two days before orders close; the "time to order" reminder, the day before. */
function noticeDay_(es) { return dayName_(cutoffWeekday_() + 5, es); }
function remindDay_(es) { return dayName_(cutoffWeekday_() + 6, es); }
/** Is this weekday one of the usual delivery days? */
function usualWeekday_(wd) { return weeklyTimes_().some(function (t) { return t.weekday === Number(wd); }); }
/** The days the bread is made for a delivery weekday: the ones between the cutoff and the delivery. */
function bakeDays_(wd) {
  const out = [];
  for (let k = (cutoffWeekday_() + 1) % 7; k !== Number(wd) && out.length < 7; k = (k + 1) % 7) out.push(k);
  return out;
}
/** "We bake on Sunday and Monday, and bring it to your door on Tuesday." */
function bakeLine_(wd, es) {
  const b = bakeDays_(wd), a = dayName_(b[0], es), z = dayName_(b[b.length - 1], es), day = dayName_(wd, es);
  if (es) return (b.length === 0 ? 'Lo horneamos fresco' : 'Horneamos ' + (b.length === 1 ? 'el ' + a : b.length === 2 ? 'el ' + a + ' y el ' + z : 'de ' + a + ' a ' + z)) + ', y lo llevamos a tu puerta el ' + day + '.';
  return (b.length === 0 ? 'We bake it fresh' : 'We bake ' + (b.length === 1 ? 'on ' + a : b.length === 2 ? 'on ' + a + ' and ' + z : 'from ' + a + ' to ' + z)) + ', and bring it to your door on ' + day + '.';
}
/** "Your loaves are made over Sunday and Monday." */
function madeLine_(wd, es) {
  const b = bakeDays_(wd), a = dayName_(b[0], es), z = dayName_(b[b.length - 1], es);
  if (es) return b.length === 0 ? 'Tus panes se hornean frescos para tu entrega.' : 'Tus panes se hacen ' + (b.length === 1 ? 'el ' + a : b.length === 2 ? 'entre ' + a + ' y ' + z : 'de ' + a + ' a ' + z) + '.';
  return b.length === 0 ? 'Your loaves are baked fresh for your delivery.' : 'Your loaves are made ' + (b.length === 1 ? 'on ' + a : b.length === 2 ? 'over ' + a + ' and ' + z : 'from ' + a + ' to ' + z) + '.';
}

/* ---------- Weekly schedule: deliver on one weekday, stop taking orders a few days before ---------- */
const WEEKDAYS_ = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
function weekday_(name) { const i = WEEKDAYS_.indexOf(String(name || '').trim().toLowerCase()); return i < 0 ? 2 : i; }
function weekdayOf_(ymd) { const p = ymd.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).getUTCDay(); }
function addDays_(ymd, n) {
  const p = ymd.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(p[0], p[1] - 1, p[2], 12) + n * 864e5), 'GMT', 'yyyy-MM-dd');
}
/** The last moment to order for a delivery date: the Saturday (order_cutoff_day) before it, at order_cutoff_time. */
function cutoffOf_(ymd) {
  const st = settings_();
  const back = (weekdayOf_(ymd) - weekday_(st.order_cutoff_day || 'Saturday') + 7) % 7 || 7;
  return { date: addDays_(ymd, -back), time: hhmm_(st.order_cutoff_time || '23:59') };
}
function pastCutoff_(ymd, now) {
  const c = cutoffOf_(ymd);
  return Utilities.formatDate(now || new Date(), tz_(), 'yyyy-MM-dd HH:mm') > c.date + ' ' + c.time;
}
function cutoffLabel_(ymd) {
  const c = cutoffOf_(ymd);
  const d = new Date(Date.UTC(+c.date.slice(0, 4), +c.date.slice(5, 7) - 1, +c.date.slice(8, 10), 12));
  const day = Utilities.formatDate(d, 'GMT', 'EEEE'), md = Utilities.formatDate(d, 'GMT', 'MMM d');
  return c.time >= '20:00' ? day + ' night (' + md + ')' : day + ' ' + time12_(c.time) + ' (' + md + ')';
}
/** The weekly delivery times from Settings, e.g. "Tuesday 08:00-12:00, Monday 18:00-21:00". */
function weeklyTimes_() {
  const st = settings_();
  let txt = String(st.delivery_times || '');
  if (!txt.trim() && st.delivery_weekday) txt = st.delivery_weekday + ' ' + (st.delivery_start || '08:00') + '-' + (st.delivery_end || '12:00');
  const out = [];
  txt.split(/[,;\n]+/).forEach(function (part) {
    const m = part.trim().match(/^([A-Za-z]+)\s+(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/);
    if (m && WEEKDAYS_.indexOf(m[1].toLowerCase()) >= 0) out.push({ weekday: weekday_(m[1]), start: hhmm_(m[2]), end: hhmm_(m[3]) });
  });
  return out.length ? out : [{ weekday: 2, start: '08:00', end: '12:00' }];
}
/** Makes sure each weekly delivery time has an open slot for the next few weeks (runs from setup and every night). */
/** Removes upcoming delivery times that aren't one of the weekly times (e.g. the old Monday evenings),
 *  unless someone has booked them (those are just turned off) or you added them yourself as a one-off
 *  (ids starting with X). Past times are left alone as history. */
function tidySlots_() {
  const weekly = weeklyTimes_().map(function (t) { return t.weekday + ' ' + t.start; });
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  let changed = 0;
  readAll_('Slots').filter(function (sl) {
    return sl.date >= today && String(sl.id).charAt(0) !== 'X' && weekly.indexOf(weekdayOf_(sl.date) + ' ' + hhmm_(sl.start)) < 0;
  }).reverse().forEach(function (sl) { // bottom-up, so deleting a row doesn't shift the ones still to do
    if (Number(sl.booked || 0) > 0) { if (isOn_(sl.active)) { update_('Slots', sl._row, { active: 'FALSE' }); changed++; } }
    else { deleteRow_('Slots', sl._row); changed++; }
  });
  if (changed) markMenuDirty_();
  return changed;
}

function ensureWeeklySlots_() {
  tidySlots_();
  const st = settings_(), weeks = Math.max(1, Number(st.weeks_ahead) || 4);
  const have = {};
  readAll_('Slots').forEach(function (sl) { have[sl.date + ' ' + hhmm_(sl.start)] = true; });
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  let added = 0;
  weeklyTimes_().forEach(function (t) {
    let d = addDays_(today, (t.weekday - weekdayOf_(today) + 7) % 7);
    for (let i = 0; i < weeks; i++, d = addDays_(d, 7)) {
      if (have[d + ' ' + t.start]) continue; // already there (even if you turned it off)
      append_('Slots', { id: 'S' + newId_(), date: d, start: t.start, end: t.end,
                         capacity: Number(st.delivery_capacity) || 15, booked: 0, active: 'TRUE' });
      have[d + ' ' + t.start] = true;
      added++;
    }
  });
  if (added) markMenuDirty_();
  return added;
}

/** Checks a street address with Google Maps (built into Apps Script, free up to about 1,000 lookups a day).
 *  Returns { ok, verified, street, zip, formatted } or { ok: false, error }.
 *  If the daily limit is used up, the order still goes through, marked "not checked" in the Orders tab. */
function checkAddress(req) {
  const address = clean_(req.address, 200), zip = zip_(req.zip);
  if (!address) return { ok: false, error: 'Please add your street address.' };
  if (!/\d/.test(address)) return { ok: false, error: 'Please include the house number.' };
  // The answer depends on the delivery ZIPs too, so a change to them isn't hidden by a remembered answer.
  const key = 'addr:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, (address + '|' + zip + '|' + zips_().join(',')).toLowerCase(), Utilities.Charset.UTF_8));
  const cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  let res;
  try {
    // No ZIP typed yet: look the street up around the Hamptons, and the ZIP comes back with the answer.
    const geo = Maps.newGeocoder().setRegion('us');
    if (!/^\d{5}$/.test(zip)) geo.setBounds(40.80, -72.75, 41.20, -71.85); // the South Fork, Sag Harbor to Montauk
    res = geo.geocode(address + (/^\d{5}$/.test(zip) ? ', NY ' + zip : ', NY') + ', USA');
  } catch (e) {
    console.warn('Address check skipped: ' + e.message);
    return { ok: true, verified: false };
  }
  const out = judgeAddress_(res, zip);
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}
function judgeAddress_(res, zip) {
  const r = (res && res.results || [])[0];
  const notFound = { ok: false, error: "We couldn't find that address. Check the house number and street name." };
  if (!r || (res.status && res.status !== 'OK')) return notFound;
  const part = function (type, short) {
    const c = (r.address_components || []).filter(function (x) { return (x.types || []).indexOf(type) >= 0; })[0];
    return c ? (short ? c.short_name : c.long_name) : '';
  };
  const number = part('street_number'), route = part('route', true), unit = part('subpremise');
  if (!number || !route) return notFound; // only a street, town or ZIP matched, not a house
  if (part('country', true) !== 'US') return notFound;
  const foundZip = part('postal_code');
  if (!foundZip && !/^\d{5}$/.test(zip)) return { ok: false, error: 'Add your ZIP code so we can find that address.' };
  if (foundZip && zips_().indexOf(foundZip) < 0) {
    return { ok: false, error: 'That address is in ZIP ' + foundZip + ', outside our delivery area.' };
  }
  const town = part('locality') || part('sublocality') || part('neighborhood') || part('administrative_area_level_3');
  const street = number + ' ' + route + (unit ? ' #' + unit : '') + (town ? ', ' + town : '');
  return { ok: true, verified: true, street: street, zip: foundZip || zip,
           formatted: street + ', NY ' + (foundZip || zip), corrected_zip: !!(foundZip && foundZip !== zip) };
}

function zips_() {
  const list = String(settings_().allowed_zips || '').split(/[\s,]+/).filter(function (z) { return /^\d{5}$/.test(z); });
  // If the saved list got mangled (e.g. Sheets turned it into one big number), use the default Hamptons list.
  return list.length ? list : DEFAULT_SETTINGS.allowed_zips.split(/[\s,]+/);
}
function zip_(z) { const m = String(z || '').match(/\d{5}/); return m ? m[0] : String(z || '').trim().slice(0, 5); } // "11937-1234" → "11937"
function clean_(s, max) { return String(s == null ? '' : s).trim().slice(0, max); }
function phone_(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  if (d.length !== 10) throw new Error('Please enter a 10-digit US phone number.');
  return '+1' + d;
}
function email_(e) {
  e = clean_(e, 120).toLowerCase().replace(/\s+/g, '');
  if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('That email address looks wrong.');
  return e;
}
function isOn_(v) { return String(v).toUpperCase() === 'TRUE'; }
function money_(c) { return '$' + (Number(c) / 100).toFixed(2); }

/* ===================== Auth (Firebase) ===================== */

/** Asks Firebase whether the ID token is real and unexpired; caches the answer for 5 minutes. */
function verifyUser_(idToken) {
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + prop_('FIREBASE_API_KEY'), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Your sign-in expired. Please sign in again.');
  const u = (JSON.parse(res.getContentText()).users || [])[0];
  if (!u) throw new Error('Your sign-in expired. Please sign in again.');
  const email = String(u.email || '').toLowerCase();
  const google = (u.providerUserInfo || []).filter(function (p) { return p.providerId === 'google.com'; })[0] || {};
  const user = { uid: u.localId, email: email, emailVerified: !!u.emailVerified,
                 name: String(u.displayName || google.displayName || '').trim().slice(0, 80), // the name on a Google account
                 isAdmin: !!u.emailVerified && adminEmails_().indexOf(email) >= 0 };
  cache.put(key, JSON.stringify(user), 300);
  return user;
}
function adminEmails_() {
  return prop_('ADMIN_EMAILS', false).toLowerCase().split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}
function requireUser_(user) { if (!user) throw new Error('Please sign in first.'); }
function requireAdmin_(user) { requireUser_(user); if (!user.isAdmin) throw new Error('This page is for admins only.'); }

/* ===================== Static menu (instant page loads) ===================== */

/** The public menu the pages read: breads, prices, ZIPs, open delivery times. No discount codes. */
function menu_() {
  const m = getCatalog();
  m.slots = availableSlots_().map(function (s) {
    return { id: s.id, date: s.date, date_label: s.date_label, time_label: s.time_label, label: s.label, order_by: s.order_by, preferred: s.preferred };
  });
  // The weekly schedule in plain data, so the pages can say "We deliver on Tuesday, 7–10am or 5–9pm" from Settings.
  const days = [], st = settings_();
  weeklyTimes_().forEach(function (t) {
    let g = days.filter(function (x) { return x.weekday === t.weekday; })[0];
    if (!g) days.push(g = { weekday: t.weekday, times: [] });
    g.times.push({ start: t.start, end: t.end });
  });
  m.delivery = { days: days, cutoff_weekday: weekday_(st.order_cutoff_day || 'Saturday'), cutoff_time: hhmm_(st.order_cutoff_time || '23:59') };
  return m;
}

function markMenuDirty_() {
  PropertiesService.getScriptProperties().setProperty('MENU_DIRTY', '1');
}

/** Time-driven every minute (installed by setup). Republishes menu.json only when the menu actually changed:
 *  after admin edits, when a delivery time fills up or reopens, or when a new day starts. */
function publishMenu() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GITHUB_TOKEN')) return 'skipped: no GITHUB_TOKEN';
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  if (props.getProperty('MENU_DIRTY') !== '1' && props.getProperty('MENU_DAY') === today) return 'unchanged';
  props.setProperty('MENU_DIRTY', '0'); // cleared first, so a change made while publishing marks it again
  SETTINGS_CACHE = null;
  const body = JSON.stringify(menu_());
  const hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, body, Utilities.Charset.UTF_8));
  if (hash === props.getProperty('MENU_HASH')) { props.setProperty('MENU_DAY', today); return 'same'; }
  try {
    const out = JSON.parse(body);
    out.published_at = now_();
    githubPut_(MENU_PATH, JSON.stringify(out, null, 1), 'Update menu');
  } catch (err) {
    markMenuDirty_(); // try again next minute
    throw err;
  }
  props.setProperties({ MENU_HASH: hash, MENU_DAY: today });
  // The sitemap (what Google reads to find the pages) lists one page per bread: republish it when the breads change.
  try {
    const ids = JSON.parse(body).products.map(function (p) { return p.id; });
    if (ids.join(',') !== props.getProperty('SITEMAP_IDS')) {
      githubPut_('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n <url><loc>' + SITE_URL + '/</loc></url>\n' +
        ids.map(function (id) { return ' <url><loc>' + SITE_URL + '/product.html?bread=' + encodeURIComponent(id) + '</loc></url>\n'; }).join('') + '</urlset>\n', 'Update sitemap');
      props.setProperty('SITEMAP_IDS', ids.join(','));
    }
  } catch (err) { console.error('sitemap: ' + err); }
  return 'published';
}

function githubPut_(path, text, message) {
  const url = 'https://api.github.com/repos/' + MENU_REPO + '/contents/' + path;
  const headers = { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' };
  const cur = UrlFetchApp.fetch(url + '?ref=' + MENU_BRANCH, { headers: headers, muteHttpExceptions: true });
  const payload = { message: message, branch: MENU_BRANCH, content: Utilities.base64Encode(text, Utilities.Charset.UTF_8) };
  if (cur.getResponseCode() === 200) payload.sha = JSON.parse(cur.getContentText()).sha;
  const res = UrlFetchApp.fetch(url, {
    method: 'put', headers: headers, contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) {
    throw new Error('Publishing the menu to GitHub failed (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200));
  }
}

/* ===================== Stripe ===================== */

function stripe_(method, path, params) {
  const key = prop_('STRIPE_SECRET_KEY');
  stripeMode_(); // a live/test mix-up fails here with a clear message instead of a confusing payment error
  const opts = { method: method, headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true };
  if (params) {
    opts.payload = params; // sent form-encoded, which is what Stripe expects
  }
  const res = UrlFetchApp.fetch('https://api.stripe.com/v1/' + path, opts);
  const body = JSON.parse(res.getContentText());
  if (res.getResponseCode() >= 300) throw new Error('Payment error: ' + ((body.error && body.error.message) || res.getResponseCode()));
  return body;
}

function publishableKey_() {
  stripeMode_();
  return prop_('STRIPE_PUBLISHABLE_KEY');
}

/** 'live' or 'test'. Both Stripe keys must be from the same mode, or payments can't work. */
function stripeMode_() {
  const sk = String(prop_('STRIPE_SECRET_KEY')).trim(), pk = String(prop_('STRIPE_PUBLISHABLE_KEY')).trim();
  const skMode = /^(sk|rk)_live_/.test(sk) ? 'live' : /^(sk|rk)_test_/.test(sk) ? 'test' : '';
  const pkMode = /^pk_live_/.test(pk) ? 'live' : /^pk_test_/.test(pk) ? 'test' : '';
  if (!skMode) throw new Error('STRIPE_SECRET_KEY doesn\'t look like a Stripe secret key (sk_live_... or sk_test_...).');
  if (!pkMode) throw new Error('STRIPE_PUBLISHABLE_KEY doesn\'t look like a Stripe publishable key (pk_live_... or pk_test_...).');
  if (skMode !== pkMode) throw new Error('The Stripe keys don\'t match: the secret key is ' + skMode + ' but the publishable key is ' + pkMode + '. Use both live keys or both test keys.');
  return skMode;
}

/* ===================== Sheet helpers ===================== */

let SETTINGS_CACHE = null;
function settings_() {
  if (!SETTINGS_CACHE) {
    SETTINGS_CACHE = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) { SETTINGS_CACHE[k] = DEFAULT_SETTINGS[k]; });
    readAll_('Settings').forEach(function (r) { if (r.value !== '') SETTINGS_CACHE[r.key] = r.value; });
  }
  return SETTINGS_CACHE;
}

/** The Sheet this backend uses: the one named by SPREADSHEET_ID, or the one it's attached to. */
let SS_CACHE = null, SHEET_CACHE = {};
function ss_() {
  if (SS_CACHE) return SS_CACHE;
  const id = prop_('SPREADSHEET_ID', false);
  if (id) return (SS_CACHE = SpreadsheetApp.openById(id.trim()));
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('No Sheet found. Add a SPREADSHEET_ID script property (see the comment at the top of Code.gs).');
  return ss;
}

function sh_(name) {
  if (SHEET_CACHE[name]) return SHEET_CACHE[name];
  const s = (SHEET_CACHE[name] = ss_().getSheetByName(name));
  if (!s) throw new Error('Missing sheet "' + name + '". Run setup() first.');
  return s;
}

function readAll_(name) {
  const head = SHEETS[name];
  const values = sh_(name).getDataRange().getDisplayValues().slice(1);
  const rows = [];
  values.forEach(function (r, i) {
    const o = { _row: i + 2 };
    let any = false;
    head.forEach(function (h, j) {
      o[h] = r[j] == null ? '' : String(r[j]).replace(/^'/, ''); // undo safe_() if Sheets kept the '
      if (o[h] !== '') any = true;
    });
    if (name === 'Slots') { o.start = hhmm_(o.start); o.end = hhmm_(o.end); } // Sheets may turn 09:00 into 9:00
    if (any) rows.push(o);
  });
  return rows;
}

function findRow_(name, key, value) {
  if (value == null || value === '') return null;
  return readAll_(name).filter(function (r) { return r[key] === String(value); })[0] || null;
}

/** Stores text with a leading ' whenever Sheets might reinterpret it: formulas (= + - @), and anything
 *  that looks like a number, date or time ("11930,11932" would become one huge number, "09:00" a time). */
function safe_(v) {
  v = v == null ? '' : String(v);
  return /^[=+\-@]/.test(v) || /^[\d\s.,:\/]+$/.test(v) ? "'" + v : v;
}

function append_(name, obj) {
  sh_(name).appendRow(SHEETS[name].map(function (h) { return safe_(obj[h]); }));
  if (MENU_SHEETS[name]) markMenuDirty_();
}

function deleteRow_(name, row) {
  sh_(name).deleteRow(row);
  if (MENU_SHEETS[name]) markMenuDirty_();
}

function update_(name, row, patch) {
  const head = SHEETS[name];
  const range = sh_(name).getRange(row, 1, 1, head.length);
  const cur = range.getDisplayValues()[0];
  const next = head.map(function (h, j) { return safe_(h in patch ? patch[h] : cur[j]); });
  range.setValues([next]);
  if (MENU_SHEETS[name]) markMenuDirty_();
}

function upsert_(name, key, obj) {
  const row = findRow_(name, key, obj[key]);
  if (row) update_(name, row._row, obj); else append_(name, obj);
}

/** Script locks are not re-entrant, so helpers that lock are never called from inside another lock. */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ===================== Misc ===================== */

function prop_(k, required) {
  const v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v && required !== false) throw new Error('The server is missing the setting ' + k + ' (see SETUP.md).');
  return v || '';
}
function tz_() { return Session.getScriptTimeZone(); }
function now_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }
function newId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(); }
function ageMinutes_(stamp) {
  const t = Utilities.parseDate(stamp, tz_(), 'yyyy-MM-dd HH:mm:ss');
  return (Date.now() - t.getTime()) / 60000;
}
function dateLabel_(ymd) {
  const p = ymd.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)), 'GMT', 'EEE, MMM d');
}
function hhmm_(t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : String(t || '');
}
function time12_(hhmm) {
  const p = hhmm.split(':').map(Number);
  return ((p[0] + 11) % 12 + 1) + (p[1] ? ':' + String(p[1]).padStart(2, '0') : '') + (p[0] < 12 ? 'am' : 'pm');
}
/** Emails to you (alerts, bake list): sent from the Google account running this script. */
function tryMail_(to, subject, body, replyTo, html) {
  try {
    const m = { to: to, subject: subject, body: body, name: settings_().business_name || 'Miel' };
    if (replyTo) m.replyTo = replyTo;
    if (html) m.htmlBody = html;
    MailApp.sendEmail(m); return true;
  } catch (err) { console.error('mail: ' + err); return false; }
}

/** Emails to customers: from hello@mielhamptons.com through Resend (free, up to 100 a day) when the
 *  RESEND_API_KEY script property is set. Falls back to Gmail if there's no key or Resend fails,
 *  so a confirmation is never lost. Replies go to you. */
function customerMail_(to, subject, body, html, lang) {
  // "…el martes a las 12 p. m." already ends in a period: no second one after it.
  body = String(body || '').replace(/([ap]\. m\.)\./g, '$1'); if (html) html = String(html).replace(/([ap]\. m\.)\./g, '$1');
  const st = settings_();
  const replyTo = String(st.reply_to || adminEmails_()[0] || '').trim();
  const c = contactInfo_();
  const footer = lang === 'es'
    ? '\n\n¿Preguntas? ' + (replyTo ? 'Solo responde a este correo' : 'Escríbenos') +
      (c.phone ? ', o escribe o llama a ' + (c.name || 'nosotros') + ' al ' + c.phone_pretty : '') + '.\n— ' + (st.business_name || 'Miel') + ' · mielhamptons.com'
    : '\n\nQuestions? ' + (replyTo ? 'Just reply to this email' : 'Write to us') +
      (c.phone ? ', or text or call ' + (c.name || 'us') + ' at ' + c.phone_pretty : '') + '.\n— ' + (st.business_name || 'Miel') + ' · mielhamptons.com';
  const key = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY');
  if (key) {
    try {
      const payload = { from: st.email_from || 'Miel <hello@mielhamptons.com>', to: [to], subject: subject, text: body + footer };
      if (html) payload.html = html;
      if (replyTo) payload.reply_to = replyTo;
      const res = UrlFetchApp.fetch('https://api.resend.com/emails', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + key.trim() }, payload: JSON.stringify(payload),
      });
      if (res.getResponseCode() < 300) return true;
      console.error('resend ' + res.getResponseCode() + ': ' + res.getContentText());
    } catch (err) { console.error('resend: ' + err); }
  }
  return tryMail_(to, subject, body + footer, replyTo, html);
}

/** "Your bread was delivered" email, once per order, in the customer's language. */
function sendDelivered_(o) {
  if (!o.email) return false;
  const biz = settings_().business_name || 'Miel', es = o.lang === 'es', f = String(o.name || '').split(' ')[0];
  return es
    ? customerMail_(o.email, biz + ': tu pan fue entregado',
        '¡Hola ' + f + '! Tu pan fue entregado en ' + o.address + '. ¡Buen provecho! (Pedido #' + o.id + ')\n\nVer tu pedido: ' + orderLink_(o) +
        '\nPedir de nuevo: ' + SITE_URL + '/?lang=es', receiptHtml_(o, 'delivered'), 'es')
    : customerMail_(o.email, biz + ': your bread was delivered',
        'Hi ' + f + '! Your bread was delivered to ' + o.address + '. Enjoy! (Order #' + o.id + ')\n\nView your order: ' + orderLink_(o) +
        '\nOrder again: ' + SITE_URL, receiptHtml_(o, 'delivered'));
}

/* ---------- Spanish ---------- */
const ES_WD_ = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
const ES_MO_ = { Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun', Jul: 'jul', Aug: 'ago', Sep: 'sept', Oct: 'oct', Nov: 'nov', Dec: 'dic' };
/** "Tue, Dec 8, 7am–10am" → "mar 8 de dic, 7–10 a. m." */
function esLabel_(str) {
  const mer = function (a) { return a === 'am' ? 'a. m.' : 'p. m.'; };
  return String(str || '')
    .replace(/\bEvery (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/g, function (_, w) { return 'Cada ' + { Sunday: 'domingo', Monday: 'lunes', Tuesday: 'martes', Wednesday: 'miércoles', Thursday: 'jueves', Friday: 'viernes', Saturday: 'sábado' }[w]; })
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, function (_, w, m, d) { return ES_WD_[w] + ' ' + d + ' de ' + ES_MO_[m]; })
    .replace(/(\d{1,2})(?::(\d\d))?(am|pm)\s*[–-]\s*(\d{1,2})(?::(\d\d))?(am|pm)/g, function (_, h1, m1, a1, h2, m2, a2) {
      const t = function (h, m) { return h + (m ? ':' + m : ''); };
      return a1 === a2 ? t(h1, m1) + '–' + t(h2, m2) + ' ' + mer(a2) : t(h1, m1) + ' ' + mer(a1) + '–' + t(h2, m2) + ' ' + mer(a2);
    });
}
/** The order's breads with names in the customer's language. */
function localItems_(o) {
  const items = orderItems_(o);
  if (o.lang !== 'es') return items;
  const es = {};
  readAll_('Products').forEach(function (p) { if (p.name_es) es[p.id] = p.name_es; });
  return items.map(function (l) { return { id: l.id, name: es[l.id] || l.name, qty: l.qty, unit_cents: l.unit_cents }; });
}
function localText_(o) { return localItems_(o).map(function (l) { return l.qty + ' × ' + l.name; }).join(', '); }

/* ---------- Customer emails that look like the website ---------- */
const E_ = { linen: '#F5EFE4', paper: '#FBF8F2', ink: '#24302E', muted: '#5A625C', rule: '#E2D9C8', teal: '#51A8B1', deep: '#1D6B73',
  serif: "Forum,Georgia,'Times New Roman',serif", sans: "Mulish,Helvetica,Arial,sans-serif" };
/** First photo of a bread as a full web address (a video's still image if the first item is a video). */
function breadPhoto_(id) {
  const p = readAll_('Products').filter(function (x) { return x.id === id; })[0];
  const first = p ? String(p.photos || '').split(/[|\n]+/).map(function (x) { return x.trim(); }).filter(Boolean)[0] : '';
  if (!first) return '';
  const img = first.replace(/\.(mp4|webm|mov)$/i, '.jpg');
  return /^https?:/.test(img) ? img : SITE_URL + '/' + img.replace(/^\//, '');
}
/** Customer emails styled like mielhamptons.com, all built on the same receipt:
 *  confirmed · tomorrow (night before) · delivered · changed (new time) · cancelled · notice (weekly order, Thursday).
 *  opt: { buttons: [{label, url, light}], cutoff: 'Saturday night (Dec 12)' } */
function receiptHtml_(o, kind, opt) {
  opt = opt || {};
  const e = htmlEsc_, st = settings_(), c = contactInfo_(), first = String(o.name || '').split(' ')[0];
  const es = o.lang === 'es', T = function (en, sp) { return es ? sp : en; };
  const slot = es ? esLabel_(o.slot_label) : o.slot_label;
  const lines = localItems_(o);
  const weeklyCharge = o.account_type === 'weekly';
  const standing = o.standing_id && /^W/.test(o.standing_id) ? findRow_('Standing', 'id', o.standing_id) : null;
  const firstWeekly = !!standing && !weeklyCharge && kind === 'confirmed';
  const sl = o.slot_id ? slotOf_(o) : null;
  const cutoff = opt.cutoff || (sl ? cutoffLabel_(sl.date) : '');
  const cutoffTxt = cutoffText_(cutoff, es);
  const cap = function (t) { return '<div style="font:600 11px/1.4 ' + E_.sans + ';letter-spacing:.22em;text-transform:uppercase;color:' + E_.muted + '">' + t + '</div>'; };
  const p = function (t) { return '<p style="margin:0 0 6px;font:14px/1.6 ' + E_.sans + ';color:' + E_.ink + '">' + t + '</p>'; };
  const rows = lines.map(function (l) {
    const photo = breadPhoto_(l.id);
    return '<tr>' +
      '<td width="64" style="padding:10px 12px 10px 0;vertical-align:middle">' +
        (photo ? '<img src="' + e(photo) + '" width="56" height="56" alt="" style="display:block;width:56px;height:56px;object-fit:cover;border-radius:6px;border:0">' : '') + '</td>' +
      '<td style="padding:10px 0;vertical-align:middle"><div style="font:20px/1.15 ' + E_.serif + ';color:' + E_.ink + '">' + e(l.name) + '</div>' +
        '<div style="font:13px/1.4 ' + E_.sans + ';color:' + E_.muted + '">' + T('Qty ', 'Cant. ') + l.qty + (l.unit_cents ? ' · ' + money_(l.unit_cents) + T(' each', ' c/u') : '') + '</div></td>' +
      '<td align="right" style="padding:10px 0;vertical-align:middle;font:15px ' + E_.sans + ';color:' + E_.ink + '">' + (l.unit_cents ? money_(l.unit_cents * l.qty) : '') + '</td></tr>';
  }).join('<tr><td colspan="3" style="border-top:1px solid ' + E_.rule + ';font-size:0;line-height:0">&nbsp;</td></tr>');
  const total = function (label, value, strong) {
    return '<tr><td style="padding:3px 0;font:' + (strong ? '600 16px' : '14px') + ' ' + E_.sans + ';color:' + (strong ? E_.ink : E_.muted) + '">' + label + '</td>' +
      '<td align="right" style="padding:3px 0;font:' + (strong ? '600 16px' : '14px') + ' ' + E_.sans + ';color:' + E_.ink + '">' + value + '</td></tr>';
  };
  const sub = Number(o.subtotal_cents) || lines.reduce(function (t, l) { return t + l.unit_cents * l.qty; }, 0);
  const outside = paidOutside_(o), owed = outside && Number(o.total_cents) > 0;
  const refunded = kind === 'cancelled' && Number(o.total_cents) > 0 && !outside && opt.refunded !== false;
  const lastLabel = kind === 'cancelled' ? (refunded ? T('Refunded', 'Reembolsado') : T('Total', 'Total'))
    : kind === 'notice' ? T('Charged ' + cutoffWords_(false), 'Se cobra el ' + cutoffWords_(true))
    : outside ? T('Paid with ' + paidByName_(o), 'Pagado con ' + paidByName_(o, true)) : T('Total paid', 'Total pagado');
  // Usual week: baked Sunday and Monday, delivered Tuesday. Other days (arranged with her) get plainer words.
  const wd = sl ? weekdayOf_(sl.date) : weekday_(st.preferred_day || 'Tuesday');
  const usualDay = !sl || usualWeekday_(wd);
  const totals = total('Subtotal', money_(sub)) +
    (Number(o.discount_cents) ? total(T('Discount', 'Descuento') + (o.discount_code ? ' (' + e(o.discount_code) + ')' : ''), '−' + money_(o.discount_cents)) : '') +
    total(T('Delivery', 'Entrega'), T('Free', 'Gratis')) + (Number(o.tip_cents) ? total(T('Tip, thank you!', 'Propina, ¡gracias!'), money_(o.tip_cents)) : '') +
    total(lastLabel, money_(o.total_cents), true);
  const phoneLink = c.phone ? '<a href="' + e(smsLink_(c.phone, '')) + '" style="color:' + E_.deep + '">' + e(c.phone_pretty) + '</a>' : '';
  const contact = es
    ? '¿Preguntas? Solo responde a este correo' + (c.phone ? ', o escribe o llama a ' + e(c.name || 'nosotros') + ' al ' + phoneLink : '') + '.'
    : 'Questions? Just reply to this email' + (c.phone ? ', or text or call ' + e(c.name || 'us') + ' at ' + phoneLink : '') + '.';
  const id = o.id ? ' · #' + e(o.id) : '';
  const K = {
    confirmed: { cap: weeklyCharge ? T('Weekly order', 'Pedido semanal') + id : T('Order confirmed', 'Pedido confirmado') + id,
      heading: weeklyCharge ? T('Your bread is ordered, ', 'Tu pan ya está pedido, ') + e(first) + T('.', '.') : T('Thank you, ', 'Gracias, ') + e(first) + '.',
      intro: weeklyCharge ? T('This week\'s bread from your weekly order is paid. ' + bakeLine_(wd, false),
                              'El pan de esta semana de tu pedido semanal ya está pagado. ' + bakeLine_(wd, true))
                          : usualDay ? T('Your order is in. ' + bakeLine_(wd, false), 'Recibimos tu pedido. ' + bakeLine_(wd, true))
                          : T('Your order is in. We bake it fresh and bring it to your door ' + e(slot) + '.',
                              'Recibimos tu pedido. Lo horneamos fresco y lo llevamos a tu puerta el ' + e(slot) + '.'),
      arrive: T('Arrives', 'Llega el'), preview: T('Order #', 'Pedido #') + e(o.id) + T(' · arriving ', ' · llega el ') + e(slot) },
    tomorrow: { cap: T('Delivery tomorrow', 'Entrega mañana'), heading: T('See you tomorrow, ', 'Nos vemos mañana, ') + e(first) + '.',
      intro: T('Your bread is baked and arrives tomorrow. Won\'t be home? We\'ll leave it at your door. Reply to this email or text us if anything changes.',
               'Tu pan ya está horneado y llega mañana. ¿No vas a estar? Lo dejamos en tu puerta. Responde a este correo o escríbenos si algo cambia.'),
      arrive: T('Arrives', 'Llega el'), preview: T('Arriving ', 'Llega el ') + e(slot) },
    delivered: { cap: T('Delivered', 'Entregado') + id, heading: T('Enjoy, ', '¡Buen provecho, ') + e(first) + T('.', '!'),
      intro: T('Your bread is at your door. Thank you for ordering from Miel. We hope you love it.', 'Tu pan ya está en tu puerta. Gracias por pedir a Miel. Esperamos que te encante.'),
      arrive: T('Delivered', 'Entregado el'), preview: T('Delivered · order #', 'Entregado · pedido #') + e(o.id) },
    changed: { cap: T('New delivery time', 'Nuevo horario') + id, heading: T('See you then, ', 'Nos vemos entonces, ') + e(first) + '.',
      intro: T('Your delivery time is changed. Everything else about your order stays the same.', 'Cambiamos tu horario de entrega. Todo lo demás de tu pedido sigue igual.'),
      arrive: T('Now arrives', 'Ahora llega el'), preview: T('Now arriving ', 'Ahora llega el ') + e(slot) },
    cancelled: { cap: T('Cancelled', 'Cancelado') + id, heading: T('Your order is cancelled.', 'Tu pedido quedó cancelado.'),
      intro: owed ? T(e(contactInfo_().name || 'Lucy') + ' will send your ' + money_(o.total_cents) + ' back by ' + paidByName_(o) + '. We hope to bake for you another week.',
                      e(contactInfo_().name || 'Lucy') + ' te devolverá tus ' + money_(o.total_cents) + (o.paid_by === 'cash' ? ' en efectivo' : ' por Zelle') + '. Esperamos hornear para ti otra semana.')
           : refunded ? T('We refunded ' + money_(o.total_cents) + ' to your card. It usually shows up in 5 to 10 business days. We hope to bake for you another week.',
                                       'Te reembolsamos ' + money_(o.total_cents) + ' a tu tarjeta. Normalmente aparece en 5 a 10 días hábiles. Esperamos hornear para ti otra semana.')
                                   : T('We hope to bake for you another week.', 'Esperamos hornear para ti otra semana.'),
      arrive: T('Was for', 'Era para el'), preview: T('Order #', 'Pedido #') + e(o.id) + T(' cancelled', ' cancelado') },
    notice: { cap: T('Your weekly order', 'Tu pedido semanal'), heading: T('Your bread for ', 'Tu pan para el ') + e(slot.replace(/, [^,]*$/, '')),
      intro: T('Here\'s what\'s coming. We\'ll charge your card ' + cutoffWords_(false) + '. Not this week? Skip it before then, nothing else to do.',
               'Esto es lo que viene. Cobraremos tu tarjeta el ' + cutoffWords_(true) + '. ¿Esta semana no? Sáltala antes, no tienes que hacer nada más.'),
      arrive: T('Arrives', 'Llega el'), preview: T('Arriving ', 'Llega el ') + e(slot) + T(' · skip by ' + cutoffWords_(false), ' · sáltala antes del ' + cutoffWords_(true)) },
  }[kind];
  // Extra sections
  let extra = '';
  if (kind === 'confirmed' && !weeklyCharge) {
    extra += '<tr><td style="padding:22px 28px 0">' + cap(T('What happens next', 'Qué sigue')) +
      '<ol style="margin:8px 0 0;padding-left:20px;font:14px/1.6 ' + E_.sans + ';color:' + E_.ink + '">' +
      T('<li>' + (usualDay ? madeLine_(wd, false) : 'Your loaves are baked fresh for your delivery.') + '</li><li>The evening before, we email you a reminder.</li>' +
        '<li>We deliver to your door <span style="white-space:nowrap">' + e(slot) + '</span>.</li>',
        '<li>' + (usualDay ? madeLine_(wd, true) : 'Tus panes se hornean frescos para tu entrega.') + '</li><li>La noche anterior te mandamos un recordatorio por correo.</li>' +
        '<li>Lo entregamos en tu puerta el <span style="white-space:nowrap">' + e(slot) + '</span>.</li>') + '</ol></td></tr>';
  }
  if (firstWeekly) {
    const every = T('every ', 'cada ') + (es ? ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] : WEEKDAYS_.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }))[Number(standing.weekday)] +
      ', ' + (es ? esLabel_(time12_(standing.slot_start) + '–' + time12_(standing.slot_end)) : time12_(standing.slot_start) + '–' + time12_(standing.slot_end));
    extra += '<tr><td style="padding:22px 28px 0"><div style="background:' + E_.linen + ';border-radius:6px;padding:14px 16px">' + cap(T('Every week', 'Cada semana')) +
      '<p style="margin:6px 0 6px;font:14px/1.6 ' + E_.sans + ';color:' + E_.ink + '">' +
      T('This order repeats <b>' + e(every) + '</b>. Each ' + noticeDay_(false) + ' we email you first so you can skip that week; otherwise we charge your card ' + cutoffWords_(false) + '.',
        'Este pedido se repite <b>' + e(every) + '</b>. Cada ' + noticeDay_(true) + ' te escribimos antes para que puedas saltarte esa semana; si no, cobramos tu tarjeta el ' + cutoffWords_(true) + '.') + '</p>' +
      '<a href="' + e(standingLink_(standing)) + '" style="font:600 14px ' + E_.sans + ';color:' + E_.deep + '">' + T('Skip, pause or cancel anytime', 'Saltar, pausar o cancelar cuando quieras') + '</a></div></td></tr>';
  } else if (weeklyCharge && standing && kind !== 'notice') {
    extra += '<tr><td style="padding:18px 28px 0;font:14px/1.6 ' + E_.sans + ';color:' + E_.muted + '">' + T('From your weekly order. ', 'De tu pedido semanal. ') +
      '<a href="' + e(standingLink_(standing)) + '" style="color:' + E_.deep + '">' + T('Manage it', 'Administrarlo') + '</a></td></tr>';
  }
  if ((kind === 'confirmed' || kind === 'changed') && cutoff && sl && !pastCutoff_(sl.date)) {
    extra += '<tr><td style="padding:18px 28px 0">' + p(outside ? T('Need to change something? You can change the time or cancel until <b>' + e(cutoffTxt) + '</b> on your <a href="' + e(orderLink_(o)) + '" style="color:' + E_.deep + '">order page</a>.',
      '¿Necesitas cambiar algo? Puedes cambiar el horario o cancelar hasta el <b>' + e(cutoffTxt) + '</b> en la <a href="' + e(orderLink_(o)) + '" style="color:' + E_.deep + '">página de tu pedido</a>.') : T('Need to change something? You can change the time or cancel for a full refund until <b>' + e(cutoffTxt) + '</b> on your <a href="' + e(orderLink_(o)) + '" style="color:' + E_.deep + '">order page</a>.',
      '¿Necesitas cambiar algo? Puedes cambiar el horario o cancelar con reembolso completo hasta el <b>' + e(cutoffTxt) + '</b> en la <a href="' + e(orderLink_(o)) + '" style="color:' + E_.deep + '">página de tu pedido</a>.')) + '</td></tr>';
  }
  const btn = function (b) {
    return '<a href="' + e(b.url) + '" style="display:inline-block;margin:6px 4px 0;' + (b.light
      ? 'background:#ffffff;color:' + E_.deep + ';border:1px solid ' + E_.deep + ';' : 'background:' + E_.deep + ';color:#ffffff;border:1px solid ' + E_.deep + ';') +
      'text-decoration:none;font:500 13px ' + E_.sans + ';letter-spacing:.15em;text-transform:uppercase;padding:15px 26px;border-radius:3px">' + e(b.label) + '</a>';
  };
  const buttons = opt.buttons || ({
    confirmed: [{ label: T('View your order', 'Ver tu pedido'), url: orderLink_(o) }],
    tomorrow: [{ label: T('View your order', 'Ver tu pedido'), url: orderLink_(o) }],
    changed: [{ label: T('View your order', 'Ver tu pedido'), url: orderLink_(o) }],
    delivered: [{ label: T('Order again', 'Pedir de nuevo'), url: SITE_URL + '/?again=' + encodeURIComponent(lines.map(function (l) { return l.id + ':' + l.qty; }).join(',')) + (es ? '&lang=es' : '') },
                { label: T('View this order', 'Ver este pedido'), url: orderLink_(o), light: true }],
    cancelled: [{ label: T('Order again', 'Pedir de nuevo'), url: SITE_URL + (es ? '/?lang=es' : '/') }],
  }[kind]) || [];
  return '<!doctype html><html lang="' + (es ? 'es' : 'en') + '"><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link href="https://fonts.googleapis.com/css2?family=Forum&family=Mulish:wght@400;500;600;700&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:' + E_.linen + '">' +
    '<div style="display:none;max-height:0;overflow:hidden">' + K.preview + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + E_.linen + '"><tr><td align="center" style="padding:28px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">' +
    '<tr><td align="center" style="padding:0 0 18px"><a href="' + SITE_URL + '"><img src="' + SITE_URL + '/img/email/miel-wordmark.png" width="120" alt="' + e(st.business_name || 'Miel') + '" style="display:block;width:120px;height:auto;border:0"></a></td></tr>' +
    '<tr><td style="background:' + E_.paper + ';border:1px solid ' + E_.rule + ';border-top:3px solid ' + (kind === 'cancelled' ? E_.rule : E_.teal) + ';border-radius:10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
    '<tr><td style="padding:26px 28px 0">' + cap(K.cap) +
      '<div style="font:34px/1.1 ' + E_.serif + ';color:' + E_.ink + ';margin:8px 0 8px">' + K.heading + '</div>' +
      '<div style="font:15px/1.5 ' + E_.sans + ';color:' + E_.muted + '">' + K.intro + '</div></td></tr>' +
    '<tr><td style="padding:20px 28px 0"><div style="background:' + E_.linen + ';border-left:3px solid ' + (kind === 'cancelled' ? E_.rule : E_.teal) + ';border-radius:4px;padding:12px 14px">' +
      '<div style="font:15px ' + E_.sans + ';color:' + (kind === 'cancelled' ? E_.muted : E_.ink) + '">' + K.arrive + ' <b' + (kind === 'cancelled' ? ' style="text-decoration:line-through"' : '') + '>' + e(slot) + '</b></div>' +
      '<div style="font:14px/1.5 ' + E_.sans + '"><a href="' + e(mapsUrl_(o, true)) + '" style="color:' + E_.muted + '">' + e(o.address) + ', NY ' + e(o.zip) + '</a></div>' +
      (o.notes ? '<div style="font:14px/1.5 ' + E_.sans + ';color:' + E_.muted + '">' + T('Note: ', 'Nota: ') + e(o.notes) + '</div>' : '') + '</div></td></tr>' +
    '<tr><td style="padding:18px 28px 0">' + cap(kind === 'notice' ? T('Your weekly order', 'Tu pedido semanal') : T('Your order', 'Tu pedido')) +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px">' + rows + '</table></td></tr>' +
    '<tr><td style="padding:8px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ' + E_.rule + ';padding-top:8px">' + totals + '</table></td></tr>' +
    extra +
    '<tr><td style="padding:22px 28px 26px;font:14px/1.6 ' + E_.sans + ';color:' + E_.muted + '">' + contact + '</td></tr>' +
    '</table></td></tr>' +
    '<tr><td align="center" style="padding:18px 0 0">' + buttons.map(btn).join('') + '</td></tr>' +
    '<tr><td align="center" style="padding:18px 0 0;font:12px/1.6 ' + E_.sans + ';color:' + E_.muted + '">' + (opt.foot ? opt.foot + '<br>' : '') + e(st.business_name || 'Miel') + T(' · Sourdough, delivered in the Hamptons · ', ' · Masa madre, entregada en los Hamptons · ') + '<a href="' + SITE_URL + '" style="color:' + E_.muted + '">mielhamptons.com</a></td></tr>' +
    '</table></td></tr></table></body></html>';
}

/* ===================== Changing or cancelling your own order ===================== */
// From the order's private link (confirmation email or "Find my order"), until the Saturday cutoff.

function orderFromKey_(req) {
  const id = String(req.order_id || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  const o = findRow_('Orders', 'id', id);
  if (!o || !req.key || String(req.key) !== orderKey_(o.id)) throw new Error('That order link didn\'t work. Open the link in your confirmation email.');
  return o;
}
function slotOf_(o) { return findRow_('Slots', 'id', o.slot_id); }
function canChange_(o) { const sl = slotOf_(o); return o.status === 'paid' && !!sl && !pastCutoff_(sl.date); }
/** What the order page needs to offer Change time / Cancel. */
function changeInfo_(o) {
  const out = { can_change: canChange_(o) };
  const sl = slotOf_(o);
  if (sl) out.change_until = cutoffLabel_(sl.date);
  if (out.can_change) {
    out.slot_id = o.slot_id;
    const times = availableSlots_();
    if (!times.some(function (x) { return x.id === o.slot_id; })) { // their own time, even if it's now full
      const day = dateLabel_(sl.date), time = time12_(sl.start) + '–' + time12_(sl.end);
      times.push({ id: sl.id, date: sl.date, date_label: day, time_label: time, label: day + ', ' + time, order_by: cutoffLabel_(sl.date) });
      times.sort(function (a, b) { return a.label === b.label ? 0 : (a.date + a.time_label).localeCompare(b.date + b.time_label); });
    }
    out.times = times.map(function (x) { return { id: x.id, date: x.date, date_label: x.date_label, time_label: x.time_label, label: x.label, order_by: x.order_by }; });
  }
  if (o.standing_id && /^W/.test(o.standing_id)) {
    const st = findRow_('Standing', 'id', o.standing_id);
    if (st && st.status !== 'cancelled') out.weekly_link = standingLink_(st);
  }
  return out;
}

function customerCancel(req) {
  const o = orderFromKey_(req);
  if (!canChange_(o)) throw new Error(o.status === 'paid' ? 'It\'s past the order cutoff, so this order can\'t be cancelled online. Text or email us.' : 'This order can\'t be cancelled.');
  const refund = !!o.stripe_payment_id && Number(o.total_cents) > 0;
  if (refund) stripe_('post', 'refunds', { payment_intent: o.stripe_payment_id, 'metadata[reason]': 'cancelled by customer' });
  releaseOrder_(o.id, refund ? 'refunded' : 'cancelled');
  const biz = settings_().business_name || 'Miel', es = o.lang === 'es';
  const T = function (en, sp) { return es ? sp : en; };
  const owed = paidOutside_(o) && Number(o.total_cents) > 0, who = contactInfo_().name || 'Lucy';
  if (o.email) {
    customerMail_(o.email, biz + T(': order #' + o.id + ' cancelled', ': pedido #' + o.id + ' cancelado'),
      T('Your order #' + o.id + ' (' + orderText_(o) + ', ' + o.slot_label + ') is cancelled.' + (refund ? ' We refunded ' + money_(o.total_cents) + ' to your card. It usually shows up in 5 to 10 business days.' : '') +
          (owed ? ' ' + who + ' will send your ' + money_(o.total_cents) + ' back by ' + paidByName_(o) + '.' : ''),
        'Tu pedido #' + o.id + ' (' + localText_(o) + ', ' + esLabel_(o.slot_label) + ') quedó cancelado.' + (refund ? ' Te reembolsamos ' + money_(o.total_cents) + ' a tu tarjeta. Normalmente aparece en 5 a 10 días hábiles.' : '') +
        (owed ? ' ' + who + ' te devolverá tus ' + money_(o.total_cents) + (o.paid_by === 'cash' ? ' en efectivo.' : ' por Zelle.') : '')),
      receiptHtml_(o, 'cancelled', { refunded: refund }), o.lang);
  }
  adminCardMail_(A_('Cancelled: ', 'Cancelado: ') + o.name + ', ' + aText_(o) + ', ' + aWhen_(o.slot_label), A_('Order cancelled', 'Pedido cancelado'),
    A_(o.name + ' cancelled their order for ' + o.slot_label + ' on the order page.' + (refund ? ' We refunded ' + money_(o.total_cents) + ' automatically.' : '') + (owed ? ' They paid ' + money_(o.total_cents) + ' with ' + paidByName_(o) + ': send it back to them.' : ' The delivery time is free again, nothing else to do.'),
       o.name + ' canceló su pedido del ' + esLabel_(o.slot_label) + ' desde la página del pedido.' + (refund ? ' Le reembolsamos ' + money_(o.total_cents) + ' automáticamente.' : '') + (owed ? ' Te pagó ' + money_(o.total_cents) + ' con ' + paidByName_(o, true) + ': devuélveselo.' : ' El horario quedó libre, no tienes que hacer nada.')),
    o, { label: A_('Text ', 'Escribir a ') + String(o.name || '').split(' ')[0], text: lucyText_(o, 'I saw you cancelled, no problem at all. Hope to bake for you another week!', 'Vi que cancelaste, no hay problema. ¡Espero hornear para ti otra semana!') });
  return viewOrder({ order_id: o.id, key: req.key });
}

function customerChangeTime(req) {
  const o = orderFromKey_(req);
  if (!canChange_(o)) throw new Error(o.status === 'paid' ? 'It\'s past the order cutoff, so the time can\'t be changed online. Text or email us.' : 'This order can\'t be changed.');
  const to = String(req.slot_id || '');
  if (!to || to === o.slot_id) return viewOrder({ order_id: o.id, key: req.key });
  const was = o.slot_label;
  let label = '';
  withLock_(function () {
    const avail = availableSlots_().filter(function (x) { return x.id === to; })[0], ns = findRow_('Slots', 'id', to);
    if (!avail || !ns) throw new Error('That delivery time just filled up. Please pick another.');
    const cur = findRow_('Orders', 'id', o.id);
    if (!cur || cur.status !== 'paid') throw new Error('This order can\'t be changed.');
    const old = findRow_('Slots', 'id', cur.slot_id);
    if (old) update_('Slots', old._row, { booked: Math.max(0, Number(old.booked || 0) - 1) });
    update_('Slots', ns._row, { booked: Number(ns.booked || 0) + 1 });
    update_('Orders', cur._row, { slot_id: to, slot_label: avail.label, reminder_sent: '' });
    label = avail.label;
  });
  const biz = settings_().business_name || 'Miel', es = o.lang === 'es';
  const now = findRow_('Orders', 'id', o.id);
  if (now.email) {
    const T = function (en, sp) { return es ? sp : en; };
    customerMail_(now.email, biz + T(': new delivery time for #', ': nuevo horario para el pedido #') + now.id,
      T('Your order #' + now.id + ' now arrives ' + label + '.\n\nView your order: ', 'Tu pedido #' + now.id + ' ahora llega el ' + esLabel_(label) + '.\n\nVer tu pedido: ') + orderLink_(now),
      receiptHtml_(now, 'changed'), now.lang);
  }
  adminCardMail_(A_('Time changed: ' + now.name + ', now ' + label, 'Cambio de horario: ' + now.name + ', ahora ' + esLabel_(label)), A_('New delivery time', 'Nuevo horario de entrega'),
    A_(now.name + ' changed their delivery time on the order page.\nWas: ' + was + '\nNow: ' + label,
       now.name + ' cambió su horario de entrega desde la página del pedido.\nAntes: ' + esLabel_(was) + '\nAhora: ' + esLabel_(label)), now,
    { label: A_('Text ', 'Escribir a ') + String(now.name || '').split(' ')[0], text: lucyText_(now, 'Got your new time, see you ' + label + '!', '¡Recibí tu nuevo horario, nos vemos el ' + esLabel_(label) + '!') });
  return viewOrder({ order_id: o.id, key: req.key });
}

function adminAlert_(subject, body) {
  const admins = adminEmails_();
  if (admins.length) tryMail_(admins.join(','), subject, body);
}

/* ===================== Weekly orders ===================== */
// Ticked "Deliver this every week" at checkout: the card is saved with Stripe, and each week, a few hours
// before the Saturday cutoff, the same breads are ordered and charged. On Thursday they get an email with
// Skip this week / Pause / Manage. Prices are always today's prices.

function standingKey_(id) { return orderKey_('W:' + id); }
function standingLink_(s, extra) {
  return SITE_URL + '/weekly.html?s=' + encodeURIComponent(s.id) + '&k=' + standingKey_(s.id) + (s.lang === 'es' ? '&lang=es' : '') + (extra || '');
}

/** After an order is paid: start the weekly order and/or Friday reminders the customer asked for. */
function followups_(o) {
  if (o.standing_id === 'NEW') {
    try { createStanding_(o); } // the order confirmation explains the weekly order
    catch (e) {
      console.error('weekly order for ' + o.id + ': ' + e);
      const row = findRow_('Orders', 'id', o.id); if (row) update_('Orders', row._row, { standing_id: 'FAILED' });
      adminAlert_(A_('Weekly order not set up: #', 'No se pudo crear el pedido semanal: #') + o.id,
        A_('Order #' + o.id + ' (' + o.name + ') asked to repeat every week, but it couldn\'t be set up: ' + e + '\nThe order itself is paid and fine.',
           'El pedido #' + o.id + ' (' + o.name + ') pidió repetirse cada semana, pero no se pudo configurar: ' + e + '\nEl pedido en sí está pagado y bien.'));
    }
  }
  if (o.remind === 'TRUE' && o.email) { try { upsertReminder_(o); } catch (e) { console.error('reminder for ' + o.id + ': ' + e); } }
}

function createStanding_(o) {
  if (!o.stripe_payment_id) throw new Error('no card payment');
  const pi = stripe_('get', 'payment_intents/' + o.stripe_payment_id);
  const pm = typeof pi.payment_method === 'object' && pi.payment_method ? pi.payment_method.id : pi.payment_method;
  const cus = typeof pi.customer === 'object' && pi.customer ? pi.customer.id : pi.customer;
  if (!pm || !cus) throw new Error('the card wasn\'t saved');
  const sl = slotOf_(o);
  const id = 'W' + newId_();
  append_('Standing', {
    id: id, created_at: now_(), status: 'active', uid: o.uid, name: o.name, phone: o.phone, email: o.email, address: o.address, zip: o.zip,
    lang: o.lang, items: o.items, weekday: sl ? weekdayOf_(sl.date) : weekday_(settings_().preferred_day || 'Tuesday'),
    slot_start: sl ? sl.start : '', slot_end: sl ? sl.end : '', notes: o.notes, customer: cus, payment_method: pm,
    first_order: o.id, last_date: sl ? sl.date : '', skip_date: '', noticed_date: '', failed_date: '',
  });
  const row = findRow_('Orders', 'id', o.id); if (row) update_('Orders', row._row, { standing_id: id });
  o.standing_id = id;
  return findRow_('Standing', 'id', id);
}

/** The next delivery date for a weekly order whose cutoff hasn't passed yet. */
function nextStandingDate_(s, now) {
  now = now || new Date();
  const minDays = Number(settings_().min_days_ahead);
  const first = Utilities.formatDate(new Date(now.getTime() + (isNaN(minDays) ? 1 : minDays) * 864e5), tz_(), 'yyyy-MM-dd');
  let d = addDays_(first, (Number(s.weekday) - weekdayOf_(first) + 7) % 7);
  while (pastCutoff_(d, now)) d = addDays_(d, 7);
  return d;
}
/** Weekly orders are placed and charged from 3 hours before the cutoff (Saturday ~9pm). */
function chargeFrom_(d) {
  const c = cutoffOf_(d), t = c.time.split(':').map(Number);
  const m = Math.max(0, t[0] * 60 + t[1] - 180);
  return c.date + ' ' + ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
}

/** If Settings no longer offers this weekly order's day and time, it moves to the closest one that is offered
 *  (same day if there is one, otherwise the first weekly time), so it keeps working after a schedule change. */
function standingFit_(s) {
  const times = weeklyTimes_();
  if (times.some(function (t) { return t.weekday === Number(s.weekday) && t.start === hhmm_(s.slot_start); })) return s;
  const t = times.filter(function (x) { return x.weekday === Number(s.weekday); })[0] || times[0];
  update_('Standing', s._row, { weekday: t.weekday, slot_start: t.start, slot_end: t.end });
  s.weekday = String(t.weekday); s.slot_start = t.start; s.slot_end = t.end;
  return s;
}

/** Runs every hour. */
function standingTick_(now) {
  now = now || new Date();
  const at = Utilities.formatDate(now, tz_(), 'yyyy-MM-dd HH:mm');
  const out = { charged: 0, skipped: 0, failed: 0 };
  readAll_('Standing').filter(function (s) { return s.status === 'active'; }).forEach(function (s) {
    try {
      standingFit_(s);
      const d = nextStandingDate_(s, now);
      if (at < chargeFrom_(d) || String(s.last_date || '') >= d) return;
      if (s.skip_date === d) { update_('Standing', s._row, { last_date: d }); out.skipped++; return; }
      out[placeStanding_(s, d)]++;
    } catch (e) { console.error('weekly ' + s.id + ': ' + e); }
  });
  return out;
}

/** Orders and charges one week of a weekly order. Returns 'charged' or 'failed'. */
function placeStanding_(s, d) {
  update_('Standing', s._row, { last_date: d }); // claimed first, so a retry can never charge twice
  const active = {};
  readAll_('Products').forEach(function (p) { if (isOn_(p.active)) active[p.id] = true; });
  let items = [];
  try { items = JSON.parse(s.items || '[]'); } catch (e) {}
  items = items.filter(function (l) { return active[l.id]; }).map(function (l) { return { product_id: l.id, quantity: l.qty }; });
  if (!items.length) { standingMail_(s, 'gone', d); return 'failed'; }
  const q = price_({ items: items }, '');
  const id = newId_();
  let label = '';
  withLock_(function () {
    const open = readAll_('Slots').filter(function (x) { return x.date === d && isOn_(x.active) && Number(x.capacity) - Number(x.booked || 0) > 0; })
      .sort(function (a, b) { return a.start.localeCompare(b.start); });
    const sl = open.filter(function (x) { return x.start === s.slot_start; })[0] || open[0];
    if (!sl) return;
    update_('Slots', sl._row, { booked: Number(sl.booked || 0) + 1 });
    label = dateLabel_(sl.date) + ', ' + time12_(sl.start) + '–' + time12_(sl.end);
    append_('Orders', {
      id: id, created_at: now_(), status: 'pending_payment', account_type: 'weekly', uid: s.uid,
      name: s.name, phone: s.phone, email: s.email, address: s.address, zip: s.zip, address_check: 'weekly', lang: s.lang,
      product_id: q.lines.map(function (l) { return l.id; }).join(','), product_name: q.summary, quantity: q.qty,
      items: JSON.stringify(q.lines.map(function (l) { return { id: l.id, name: l.name, qty: l.qty, unit_cents: l.unit_cents }; })),
      slot_id: sl.id, slot_label: label, discount_code: '', subtotal_cents: q.subtotal, discount_cents: 0, total_cents: q.total,
      notes: s.notes, email_sent: 'FALSE', text_queued: 'FALSE', standing_id: s.id,
    });
  });
  if (!label) { standingMail_(s, 'full', d); return 'failed'; }
  try {
    const pi = stripe_('post', 'payment_intents', {
      'amount': String(q.total), 'currency': 'usd', 'customer': s.customer, 'payment_method': s.payment_method,
      'off_session': 'true', 'confirm': 'true', 'description': q.summary + ' (weekly order #' + id + '), delivery ' + label,
      'metadata[order_id]': id, 'metadata[standing_id]': s.id, 'receipt_email': s.email,
    });
    const row = findRow_('Orders', 'id', id); if (row) update_('Orders', row._row, { stripe_payment_id: pi.id });
    if (pi.status === 'succeeded') {
      finalize_(id);
      try { sendNotifications_(id); } catch (e) { console.error('notify ' + id + ': ' + e); }
      if (s.failed_date) update_('Standing', s._row, { failed_date: '' });
      return 'charged';
    }
    if (pi.status === 'processing') return 'charged'; // the 10-minute check finishes it
    try { stripe_('post', 'payment_intents/' + pi.id + '/cancel', {}); } catch (e) {}
    throw new Error('the bank wanted the customer to confirm (' + pi.status + ')');
  } catch (e) {
    releaseOrder_(id, 'expired');
    update_('Standing', s._row, { failed_date: d });
    standingMail_(s, 'declined', d);
    const why = String(e.message || '').replace(/^Payment error: /, '').replace(/\.$/, '').toLowerCase();
    adminCardMail_(A_('Weekly order not charged: ' + s.name + ', ' + label, 'Pedido semanal sin cobrar: ' + s.name + ', ' + esLabel_(label)), A_('Weekly order not charged', 'Pedido semanal sin cobrar'),
      A_(s.name + '\'s card didn\'t go through for their weekly order (' + why + '). Nothing was charged and no bread was ordered for ' + label +
         '. We emailed them a link to order this week themselves. You might want to text them.',
         'La tarjeta de ' + s.name + ' no pasó para su pedido semanal (' + (/declined/.test(why) ? 'tarjeta rechazada' : why) + '). No se cobró nada ni se pidió pan para el ' + esLabel_(label).replace(/\.$/, '') +
         '. Le mandamos un correo con un enlace para pedir esta semana. Quizás quieras escribirle.'),
      standingCardOrder_(s, label), { label: A_('Text ', 'Escribir a ') + String(s.name || '').split(' ')[0], text: lucyText_(s, 'Your card didn\'t go through for this week\'s bread. Want me to save you a loaf? You can also order here: ' + SITE_URL,
        'Tu tarjeta no pasó para el pan de esta semana. ¿Te guardo un pan? También puedes pedir aquí: ' + SITE_URL + '/?lang=es') });
    return 'failed';
  }
}

/** Thursday (two days before the cutoff), at the nightly hour: "Your bread this week… Skip / Manage". */
function standingNotices_(now) {
  now = now || new Date();
  const today = Utilities.formatDate(now, tz_(), 'yyyy-MM-dd');
  let sent = 0;
  readAll_('Standing').filter(function (s) { return s.status === 'active'; }).forEach(function (s) {
    try {
      standingFit_(s);
      const d = nextStandingDate_(s, now);
      if (today < addDays_(cutoffOf_(d).date, -2) || s.noticed_date === d || s.skip_date === d || String(s.last_date || '') >= d) return;
      standingMail_(s, 'notice', d);
      update_('Standing', s._row, { noticed_date: d });
      sent++;
    } catch (e) { console.error('weekly notice ' + s.id + ': ' + e); }
  });
  return sent;
}

/** The weekly order as the manage page shows it, with today's prices. */
function standingPublic_(s) {
  const now = new Date();
  let d = nextStandingDate_(s, now);
  if (String(s.last_date || '') > d) d = s.last_date; // the first order can be for a later week: that's "this week" until it's delivered
  const prods = {};
  readAll_('Products').forEach(function (p) { if (isOn_(p.active)) prods[p.id] = p; });
  let items = [];
  try { items = JSON.parse(s.items || '[]'); } catch (e) {}
  const lines = items.map(function (l) {
    const p = prods[l.id];
    return { id: l.id, name: p ? (s.lang === 'es' && p.name_es ? p.name_es : p.name) : l.name, qty: Number(l.qty), unit_cents: p ? Math.round(Number(p.price_cents)) : 0, available: !!p };
  });
  const total = lines.reduce(function (t, l) { return t + (l.available ? l.unit_cents * l.qty : 0); }, 0);
  let thisWeek = null, weekDone = false;
  if (String(s.last_date || '') >= d) { // this week is already decided: ordered, or skipped / cancelled / declined
    const o = readAll_('Orders').filter(function (x) { return x.standing_id === s.id && (x.status === 'paid' || x.status === 'delivered'); }).pop();
    if (o && String(o.slot_label).indexOf(dateLabel_(d)) === 0) thisWeek = { id: o.id, link: orderLink_(o), label: o.slot_label };
    else weekDone = true;
  }
  return {
    id: s.id, status: s.status, first_name: String(s.name || '').split(' ')[0], address: s.address, zip: s.zip, email: s.email,
    items: lines, total_cents: total, weekday: Number(s.weekday), start: s.slot_start, end: s.slot_end,
    time_label: time12_(s.slot_start) + '–' + time12_(s.slot_end),
    next_date: d, next_label: dateLabel_(d), charge_label: cutoffLabel_(d), skipping: s.skip_date === d, this_week: thisWeek, week_done: weekDone,
    following_label: dateLabel_(addDays_(d, 7)),
    failed: !!s.failed_date,
    times: weeklyTimes_().map(function (t) { return { weekday: t.weekday, start: t.start, end: t.end, label: time12_(t.start) + '–' + time12_(t.end) }; }),
  };
}
function standingFromKey_(req) {
  const s = findRow_('Standing', 'id', String(req.id || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase());
  if (!s || !req.key || String(req.key) !== standingKey_(s.id)) throw new Error('That link didn\'t work. Open the link in one of your weekly order emails.');
  return s;
}
function standingView(req) { return standingPublic_(standingFromKey_(req)); }
function standingUpdate(req) {
  const s = standingFromKey_(req), op = String(req.op || '');
  if (s.status === 'cancelled') throw new Error('This weekly order was cancelled. You can start a new one at checkout.');
  let d = nextStandingDate_(s, new Date());
  if (String(s.last_date || '') > d) d = s.last_date;
  const patch = {};
  if (op === 'skip') {
    if (String(s.last_date || '') >= d) throw new Error('This week\'s bread is already ordered. You can still cancel it from its order page until orders close.');
    patch.skip_date = d;
  } else if (op === 'unskip') patch.skip_date = '';
  else if (op === 'pause') patch.status = 'paused';
  else if (op === 'resume') patch.status = 'active';
  else if (op === 'cancel') patch.status = 'cancelled';
  else if (op === 'time') {
    const t = weeklyTimes_().filter(function (x) { return x.start === hhmm_(req.start) && x.weekday === Number(req.weekday); })[0];
    if (!t) throw new Error('That delivery time isn\'t available.');
    patch.weekday = t.weekday; patch.slot_start = t.start; patch.slot_end = t.end;
  } else throw new Error('Unknown change.');
  update_('Standing', s._row, patch);
  const after = findRow_('Standing', 'id', s.id);
  if (op === 'cancel' || op === 'pause' || op === 'resume') {
    const word = A_({ cancel: 'cancelled', pause: 'paused', resume: 'resumed' }[op], { cancel: 'cancelado', pause: 'en pausa', resume: 'reanudado' }[op]);
    const done = readAll_('Orders').filter(function (x) { return x.standing_id === s.id && x.status === 'delivered'; }).length;
    const sinceDay = dateLabel_(String(s.created_at).slice(0, 10));
    const since = A_('Weekly customer since ' + sinceDay + ', ' + done + (done === 1 ? ' delivery' : ' deliveries') + ' so far.',
      'Cliente semanal desde el ' + esLabel_(sinceDay) + ', ' + done + (done === 1 ? ' entrega' : ' entregas') + ' hasta ahora.');
    adminCardMail_(A_('Weekly order ' + word + ': ', 'Pedido semanal ' + word + ': ') + s.name, A_('Weekly order ', 'Pedido semanal ') + word,
      A_(s.name + ' ' + word + ' their weekly order on the manage page.' + (op === 'pause' ? ' Nothing will be ordered until they resume.' : op === 'cancel' ? ' Nothing more will be ordered or charged.' : ' It starts again with the next delivery.'),
         s.name + ' ' + { cancel: 'canceló', pause: 'pausó', resume: 'reanudó' }[op] + ' su pedido semanal.' + (op === 'pause' ? ' No se pedirá nada hasta que lo reanude.' : op === 'cancel' ? ' Ya no se pedirá ni se cobrará nada.' : ' Vuelve a empezar con la próxima entrega.')) + '\n' + since,
      standingCardOrder_(after),
      op === 'cancel' ? { label: A_('Text ', 'Escribir a ') + String(s.name || '').split(' ')[0], text: lucyText_(s, 'Thank you for all the weekly orders! If you ever want bread again, I\'m here.', '¡Gracias por todos tus pedidos semanales! Si algún día quieres pan otra vez, aquí estoy.') } : null);
  }
  return standingPublic_(after);
}

/** A weekly order shaped like an order, for the cards in your emails. */
function standingCardOrder_(s, label) {
  const day = WEEKDAYS_[Number(s.weekday)] || '';
  return { id: '', name: s.name, phone: s.phone, email: s.email, address: s.address, zip: s.zip, notes: s.notes, lang: s.lang, items: s.items,
    standing_id: s.id, account_type: 'weekly',
    slot_label: label || ('Every ' + day.charAt(0).toUpperCase() + day.slice(1) + ', ' + time12_(s.slot_start) + '–' + time12_(s.slot_end)) };
  // (aWhen_ turns "Every Tuesday, 7am–10am" into Spanish in the card)
}

/** Emails about a weekly order, in the customer's language. */
function standingMail_(s, kind, d) {
  if (!s.email) return false;
  const es = s.lang === 'es', T = function (en, sp) { return es ? sp : en; };
  const biz = settings_().business_name || 'Miel', first = String(s.name || '').split(' ')[0];
  const v = standingPublic_(s);
  const what = v.items.filter(function (l) { return l.available; }).map(function (l) { return l.qty + ' × ' + l.name; }).join(', ');
  const day = d ? (es ? esLabel_(dateLabel_(d)) : dateLabel_(d)) : '';
  const time = es ? esLabel_(v.time_label) : v.time_label;
  const manage = standingLink_(s), skip = standingLink_(s, '&do=skip');
  const order = SITE_URL + '/?again=' + encodeURIComponent(v.items.filter(function (l) { return l.available; }).map(function (l) { return l.id + ':' + l.qty; }).join(',')) + (es ? '&lang=es' : '');
  let subject, lines, buttons, cap, heading;
  if (kind === 'started') {
    cap = T('Weekly order', 'Pedido semanal'); heading = T('Your bread, every week.', 'Tu pan, cada semana.');
    subject = biz + T(': your weekly order is set', ': tu pedido semanal está listo');
    lines = [T('Every week, ', 'Cada semana, ') + '<b>' + htmlEsc_(what) + '</b>' + T(', delivered ', ', entregado ') + htmlEsc_(time) + '.',
      T('On ' + noticeDay_(false) + ' we email you so you can skip that week. If you don\'t, we charge your card on ' + cutoffWords_(false) + '.',
        'Cada ' + noticeDay_(true) + ' te mandamos un correo para que puedas saltarte esa semana. Si no, cobramos tu tarjeta el ' + cutoffWords_(true) + '.'),
      T('You can skip a week, pause or cancel anytime.', 'Puedes saltarte una semana, pausar o cancelar cuando quieras.')];
    buttons = [{ label: T('Manage your weekly order', 'Administrar tu pedido semanal'), url: manage }];
  } else if (kind === 'notice') {
    // Looks like a receipt for the coming delivery (same photos, address and total), with Skip and Manage.
    const avail = v.items.filter(function (l) { return l.available; });
    const pseudo = { id: '', name: s.name, address: s.address, zip: s.zip, notes: s.notes, lang: s.lang, standing_id: s.id, account_type: 'weekly',
      items: JSON.stringify(avail.map(function (l) { return { id: l.id, name: l.name, qty: l.qty, unit_cents: l.unit_cents }; })),
      slot_label: dateLabel_(d) + ', ' + v.time_label, subtotal_cents: v.total_cents, discount_cents: 0, total_cents: v.total_cents };
    const html = receiptHtml_(pseudo, 'notice', { cutoff: v.charge_label, buttons: [
      { label: T('Skip this week', 'Saltar esta semana'), url: skip }, { label: T('Manage', 'Administrar'), url: manage, light: true }] });
    return customerMail_(s.email, biz + T(': your bread for ', ': tu pan para el ') + day,
      T('Hi ', 'Hola ') + first + ',\n\n' + what + ' · ' + money_(v.total_cents) + '\n' + T('Arrives ', 'Llega el ') + day + ', ' + time + '.\n' +
      T('We\'ll charge your card ' + cutoffWords_(false) + '. Not this week? Skip it: ', 'Cobraremos tu tarjeta el ' + cutoffWords_(true) + '. ¿Esta semana no? Sáltala: ') + skip + '\n' + T('Manage: ', 'Administrar: ') + manage,
      html, s.lang);
    cap = T('Weekly order', 'Pedido semanal'); heading = T('Your bread this week', 'Tu pan de esta semana');
    subject = biz + T(': your bread for ', ': tu pan para el ') + day;
    lines = ['<b>' + htmlEsc_(what) + '</b> · ' + money_(v.total_cents), T('Arrives ', 'Llega el ') + htmlEsc_(day) + ', ' + htmlEsc_(time) + '.',
      T('We\'ll charge your card on ' + cutoffWords_(false) + '. Not this week? Skip it before then.', 'Cobraremos tu tarjeta el ' + cutoffWords_(true) + '. ¿Esta semana no? Sáltala antes.')];
    buttons = [{ label: T('Skip this week', 'Saltar esta semana'), url: skip }, { label: T('Manage', 'Administrar'), url: manage, light: true }];
  } else if (kind === 'declined') {
    cap = T('Weekly order', 'Pedido semanal'); heading = T('We couldn\'t charge your card', 'No pudimos cobrar tu tarjeta');
    subject = biz + T(': this week\'s bread wasn\'t ordered', ': no se hizo el pedido de esta semana');
    lines = [T('Your card was declined for this week\'s weekly order (' + what + ', ' + day + '), so nothing was charged and no bread was ordered.',
               'Tu tarjeta fue rechazada para el pedido semanal de esta semana (' + what + ', ' + day + '), así que no se cobró nada ni se hizo el pedido.'),
      T('You can still order this week yourself until ' + cutoffWords_(false) + '. To keep your weekly order going with another card, start a new weekly order at checkout and cancel this one.',
        'Todavía puedes pedir esta semana hasta el ' + cutoffWords_(true) + '. Para seguir con tu pedido semanal con otra tarjeta, empieza uno nuevo al pagar y cancela este.')];
    buttons = [{ label: T('Order this week', 'Pedir esta semana'), url: order }, { label: T('Manage', 'Administrar'), url: manage, light: true }];
  } else if (kind === 'full') {
    cap = T('Weekly order', 'Pedido semanal'); heading = T('We\'re full this week', 'Esta semana estamos llenos');
    subject = biz + T(': no delivery this week', ': sin entrega esta semana');
    lines = [T('Every delivery time on ' + day + ' is full, so we didn\'t order or charge anything this week. Your weekly order continues next week.',
               'Todos los horarios del ' + day + ' están llenos, así que esta semana no se pidió ni se cobró nada. Tu pedido semanal sigue la próxima semana.')];
    buttons = [{ label: T('Manage', 'Administrar'), url: manage }];
  } else if (kind === 'gone') {
    cap = T('Weekly order', 'Pedido semanal'); heading = T('A short break from your bread', 'Una pausa en tu pan');
    subject = biz + T(': no bread from your weekly order this week', ': esta semana no hay pan de tu pedido semanal');
    lines = [T('The bread in your weekly order isn\'t available this week, so nothing was ordered or charged. Your weekly order is still on and picks up again as soon as it\'s back.',
               'El pan de tu pedido semanal no está disponible esta semana, así que no se pidió ni se cobró nada. Tu pedido semanal sigue activo y vuelve en cuanto esté de regreso.'),
      T('Want something else in the meantime? You can order any of our other breads.', '¿Quieres otra cosa mientras tanto? Puedes pedir cualquiera de nuestros otros panes.')];
    buttons = [{ label: T('See our breads', 'Ver nuestros panes'), url: SITE_URL + (es ? '/?lang=es' : '/') }, { label: T('Manage', 'Administrar'), url: manage, light: true }];
  } else return false;
  const text = (T('Hi ', 'Hola ') + first + ',\n\n') + lines.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('\n\n') + '\n\n' +
    buttons.map(function (b) { return b.label + ': ' + b.url; }).join('\n');
  return customerMail_(s.email, subject, text, simpleHtml_(es, cap, heading, lines, buttons), s.lang);
}

/* ===================== Friday reminders ===================== */
// Ticked "Remind me on Fridays" at checkout. The day before the cutoff, anyone who hasn't ordered
// for that week gets one email with "Order the same again", and an off switch.

function reminderKey_(email) { return orderKey_('R:' + String(email || '').trim().toLowerCase()); }
function reminderLink_(email, lang) {
  return SITE_URL + '/reminders.html?e=' + encodeURIComponent(String(email).toLowerCase()) + '&k=' + reminderKey_(email) + (lang === 'es' ? '&lang=es' : '');
}
function upsertReminder_(o) {
  const email = String(o.email).trim().toLowerCase();
  const row = findRow_('Reminders', 'email', email);
  const patch = { email: email, status: 'on', name: o.name, lang: o.lang, items: o.items, uid: o.uid };
  if (row) update_('Reminders', row._row, patch); else { patch.created_at = now_(); patch.last_sent = ''; append_('Reminders', patch); }
}
function fridayReminders_(now) {
  now = now || new Date();
  const today = Utilities.formatDate(now, tz_(), 'yyyy-MM-dd');
  const pref = weekday_(settings_().preferred_day || 'Tuesday');
  const d = nextStandingDate_({ weekday: usualWeekday_(pref) ? pref : weeklyTimes_()[0].weekday }, now);
  if (today !== addDays_(cutoffOf_(d).date, -1)) return 0;
  const slots = {};
  readAll_('Slots').forEach(function (x) { slots[x.id] = x; });
  const ordered = {}, weekly = {};
  readAll_('Orders').forEach(function (o) {
    if ((o.status === 'paid' || o.status === 'pending_payment') && slots[o.slot_id] && slots[o.slot_id].date === d) ordered[String(o.email).toLowerCase()] = true;
  });
  readAll_('Standing').forEach(function (s) { if (s.status === 'active') weekly[String(s.email).toLowerCase()] = true; });
  const prods = {};
  readAll_('Products').forEach(function (p) { if (isOn_(p.active)) prods[p.id] = p; });
  let sent = 0;
  readAll_('Reminders').filter(function (r) { return r.status === 'on' && r.last_sent !== d; }).forEach(function (r) {
    try {
      if (ordered[r.email] || weekly[r.email]) return;
      const es = r.lang === 'es', T = function (en, sp) { return es ? sp : en; };
      let items = [];
      try { items = JSON.parse(r.items || '[]'); } catch (e) {}
      items = items.filter(function (l) { return prods[l.id]; });
      const what = items.map(function (l) { return l.qty + ' × ' + (es && prods[l.id].name_es ? prods[l.id].name_es : prods[l.id].name); }).join(', ');
      const again = SITE_URL + '/?again=' + encodeURIComponent(items.map(function (l) { return l.id + ':' + l.qty; }).join(',')) + (es ? '&lang=es' : '');
      const home = SITE_URL + (es ? '/?lang=es' : '/'), off = reminderLink_(r.email, r.lang);
      const day = es ? esLabel_(dateLabel_(d)) : dateLabel_(d), first = String(r.name || '').split(' ')[0];
      const lines = [T('Orders for ' + day + ' close tomorrow, ' + cutoffWords_(false) + '.', 'Los pedidos para el ' + day + ' cierran mañana, ' + cutoffWords_(true) + '.'),
        what ? T('Last time you had <b>' + htmlEsc_(what) + '</b>.', 'La última vez pediste <b>' + htmlEsc_(what) + '</b>.') : ''];
      const buttons = (what ? [{ label: T('Order the same again', 'Pedir lo mismo'), url: again }, { label: T('Choose bread', 'Elegir pan'), url: home, light: true }]
                            : [{ label: T('Order bread', 'Pedir pan'), url: home }]);
      const foot = T('You asked for a ' + remindDay_(false) + ' reminder. <a href="' + off + '" style="color:' + E_.muted + '">Turn these off</a>.',
                     'Pediste un recordatorio los ' + remindDay_(true) + '. <a href="' + off + '" style="color:' + E_.muted + '">Desactivarlos</a>.');
      const ok = customerMail_(r.email, (settings_().business_name || 'Miel') + T(': order by tomorrow for ', ': pide antes de mañana para el ') + day,
        T('Hi ', 'Hola ') + first + ',\n\n' + lines.filter(Boolean).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('\n') + '\n\n' +
        buttons.map(function (b) { return b.label + ': ' + b.url; }).join('\n') + '\n\n' + T('Turn off these reminders: ', 'Desactivar los recordatorios: ') + off,
        simpleHtml_(es, T(remindDay_(false) + ' reminder', 'Recordatorio'), T('Bread for ', 'Pan para el ') + htmlEsc_(day) + '?', lines, buttons, foot), r.lang);
      if (ok) { update_('Reminders', r._row, { last_sent: d }); sent++; }
    } catch (e) { console.error('reminder ' + r.email + ': ' + e); }
  });
  return sent;
}
function reminderFromKey_(req) {
  const email = String(req.email || '').trim().toLowerCase();
  if (!email || !req.key || String(req.key) !== reminderKey_(email)) throw new Error('That link didn\'t work. Use the link at the bottom of a reminder email.');
  return email;
}
function reminderGet(req) {
  const email = reminderFromKey_(req), r = findRow_('Reminders', 'email', email);
  return { email: email, on: !!r && r.status === 'on' };
}
function reminderSet(req) {
  const email = reminderFromKey_(req), r = findRow_('Reminders', 'email', email);
  if (r) update_('Reminders', r._row, { status: req.on ? 'on' : 'off' });
  else if (req.on) append_('Reminders', { email: email, created_at: now_(), status: 'on', name: '', lang: req.lang === 'es' ? 'es' : 'en', items: '', last_sent: '' });
  return { email: email, on: !!req.on };
}

/** A short customer email in the same style as the order emails. */
function simpleHtml_(es, cap, heading, lines, buttons, foot) {
  const st = settings_(), c = contactInfo_();
  const btn = function (b) {
    return '<a href="' + htmlEsc_(b.url) + '" style="display:inline-block;margin:6px 8px 0 0;' + (b.light
      ? 'background:#ffffff;color:' + E_.deep + ';border:1px solid ' + E_.deep + ';'
      : 'background:' + E_.deep + ';color:#ffffff;border:1px solid ' + E_.deep + ';') +
      'text-decoration:none;font:500 13px ' + E_.sans + ';letter-spacing:.12em;text-transform:uppercase;padding:13px 22px;border-radius:3px">' + htmlEsc_(b.label) + '</a>';
  };
  const contact = es ? '¿Preguntas? Solo responde a este correo' + (c.phone ? ', o escribe o llama a ' + htmlEsc_(c.name || 'nosotros') + ' al ' + htmlEsc_(c.phone_pretty) : '') + '.'
                     : 'Questions? Just reply to this email' + (c.phone ? ', or text or call ' + htmlEsc_(c.name || 'us') + ' at ' + htmlEsc_(c.phone_pretty) : '') + '.';
  return '<!doctype html><html lang="' + (es ? 'es' : 'en') + '"><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link href="https://fonts.googleapis.com/css2?family=Forum&family=Mulish:wght@400;500;600;700&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:' + E_.linen + '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + E_.linen + '"><tr><td align="center" style="padding:28px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">' +
    '<tr><td align="center" style="padding:0 0 18px"><a href="' + SITE_URL + '"><img src="' + SITE_URL + '/img/email/miel-wordmark.png" width="120" alt="' + htmlEsc_(st.business_name || 'Miel') + '" style="display:block;width:120px;height:auto;border:0"></a></td></tr>' +
    '<tr><td style="background:' + E_.paper + ';border:1px solid ' + E_.rule + ';border-top:3px solid ' + E_.teal + ';border-radius:10px;padding:26px 28px">' +
    '<div style="font:600 11px/1.4 ' + E_.sans + ';letter-spacing:.22em;text-transform:uppercase;color:' + E_.muted + '">' + htmlEsc_(cap) + '</div>' +
    '<div style="font:32px/1.1 ' + E_.serif + ';color:' + E_.ink + ';margin:8px 0 10px">' + heading + '</div>' +
    lines.filter(Boolean).map(function (l) { return '<p style="margin:0 0 10px;font:15px/1.55 ' + E_.sans + ';color:' + E_.ink + '">' + l + '</p>'; }).join('') +
    '<div style="margin:12px 0 4px">' + buttons.map(btn).join('') + '</div>' +
    '<p style="margin:18px 0 0;font:14px/1.6 ' + E_.sans + ';color:' + E_.muted + '">' + contact + '</p></td></tr>' +
    '<tr><td align="center" style="padding:18px 0 0;font:12px/1.6 ' + E_.sans + ';color:' + E_.muted + '">' + (foot ? foot + '<br>' : '') +
    htmlEsc_(st.business_name || 'Miel') + (es ? ' · Masa madre, entregada en los Hamptons · East Hampton, NY' : ' · Sourdough, delivered in the Hamptons · East Hampton, NY') + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}
