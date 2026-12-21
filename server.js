// Storefront + Admin routes. Run: npm start
const express = require('express'), session = require('express-session'), bcrypt = require('bcryptjs'), multer = require('multer'), path = require('path');
const db = require('./db'), V = require('./views'), pay = require('./payments'), { e } = V;
const app = express(); app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: true })); app.use(express.static('public', { maxAge: '7d' }));
app.use(session({ secret: process.env.SESSION_SECRET || 'dev-change-me', resave: false, saveUninitialized: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 6048e5 } }));
const up = multer({ storage: multer.diskStorage({ destination: 'public/uploads', filename: (q, f, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 6) + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: 3e6 }, fileFilter: (q, f, cb) => cb(null, /^image\/(png|jpe?g|webp|gif)$/.test(f.mimetype)) });

// ---------- helpers ----------
const S = () => Object.fromEntries(db.prepare('select k,v from settings').all().map(r => [r.k, r.v]));
const BASE = r => process.env.SITE_URL || `${r.protocol}://${r.get('host')}`;
const send = (req, res, o) => res.send(V.layout({ ...o, s: S(), n: (req.session.cart || []).reduce((a, c) => a + c.qty, 0), base: BASE(req), path: req.path, cats: db.prepare('select name,slug from categories').all() }));
const slugify = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
const lines = req => (req.session.cart || []).map((c, i) => { const p = db.prepare('select * from products where id=? and active=1').get(c.id); return p && { i, p, variant: c.variant, qty: c.qty, price: p.sale_price || p.price }; }).filter(Boolean);
const totals = (L, code) => { const sub = L.reduce((a, l) => a + l.price * l.qty, 0), c = code && db.prepare('select * from coupons where code=? and active=1').get(String(code).toUpperCase());
  const disc = c ? +(sub * c.percent / 100).toFixed(2) : 0; return { sub, disc, total: sub - disc, coupon: c ? c.code : '' }; };
const gateways = () => db.prepare('select * from gateways where enabled=1').all().filter(g => pay[g.id]);

// Creates order + customer and decrements stock atomically (throws -> full rollback)
const createOrder = db.transaction((d, L) => {
  for (const l of L) if (!db.prepare('update products set stock=stock-?,sold=sold+? where id=? and stock>=?').run(l.qty, l.qty, l.p.id, l.qty).changes) throw new Error(`"${l.p.name}" is out of stock`);
  const t = totals(L, d.coupon), code = 'ORD' + Date.now().toString(36).toUpperCase() + (10 + Math.floor(Math.random() * 90));
  db.prepare('insert into customers(name,email,phone,address) values(?,?,?,?) on conflict(email) do update set name=excluded.name,phone=excluded.phone,address=excluded.address').run(d.name, d.email, d.phone, d.address);
  const cid = db.prepare('select id from customers where email=?').get(d.email).id;
  db.prepare('insert into orders(code,customer_id,name,email,phone,address,items,subtotal,discount,total,coupon,payment,status) values(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, cid, d.name, d.email, d.phone, d.address, JSON.stringify(L.map(l => ({ id: l.p.id, name: l.p.name, sku: l.p.sku, variant: l.variant, qty: l.qty, price: l.price }))), t.sub, t.disc, t.total, t.coupon, d.payment, d.status || 'pending');
  return { code, total: t.total, email: d.email };
});

// ---------- storefront ----------
// Home "Explore more" cards: [heading, link, [[label, icon number 1-10, link] x4]] - edit freely
const BLOCKS = [
  ['Fashion | Up to 40% off', '/shop?cat=fashion', [['T-Shirts', 1, '/shop?q=tee'], ['Sneakers', 7, '/shop?q=sneaker'], ['Tote bags', 3, '/shop?q=tote'], ['Backpacks', 9, '/shop?q=backpack']]],
  ['Tech & audio | Up to 20% off', '/shop?cat=electronics', [['Headphones', 5, '/shop?q=headphones'], ['Smart watches', 6, '/shop?q=watch'], ['Desk lighting', 4, '/shop?q=lamp'], ['Sunglasses', 8, '/shop?q=sunglasses']]],
  ['Home & Living | Cosy picks', '/shop?cat=home-living', [['Mugs', 10, '/shop?q=mug'], ['Bottles', 2, '/shop?q=bottle'], ['Lamps', 4, '/shop?q=lamp'], ['Tote bags', 3, '/shop?q=tote']]],
  ['Accessories | New arrivals', '/shop?cat=accessories', [['Sunglasses', 8, '/shop?q=sunglasses'], ['Backpacks', 9, '/shop?q=backpack'], ['Watches', 6, '/shop?q=watch'], ['Totes', 3, '/shop?q=tote']]],
  ['Travel essentials', '/shop?q=travel', [['Backpacks', 9, '/shop?q=backpack'], ['Bottles', 2, '/shop?q=bottle'], ['Sneakers', 7, '/shop?q=sneaker'], ['Sunglasses', 8, '/shop?q=sunglasses']]],
  ['Gift ideas | Under $30', '/shop?max=30', [['Mugs', 10, '/shop?max=30&q=mug'], ['Bottles', 2, '/shop?max=30&q=bottle'], ['T-Shirts', 1, '/shop?max=30&q=tee'], ['Totes', 3, '/shop?max=30&q=tote']]],
  ['Deals | Save up to 22%', '/shop?sort=low', [['Headphones', 5, '/shop?q=headphones'], ['Smart watch', 6, '/shop?q=watch'], ['Sneakers', 7, '/shop?q=sneaker'], ['Backpack', 9, '/shop?q=backpack']]],
  ['Best sellers | Top rated', '/shop', [['Cotton tee', 1, '/shop?q=tee'], ['Headphones', 5, '/shop?q=headphones'], ['Desk lamp', 4, '/shop?q=lamp'], ['Ceramic mug', 10, '/shop?q=mug']]]
];
app.get('/', (req, res) => { const s = S(), cats = db.prepare('select * from categories').all(), TILE = { fashion: 'p7', accessories: 'p8', 'home-living': 'p4', electronics: 'p5' };
  const feat = db.prepare('select * from products where active=1 order by id limit 10').all();
  send(req, res, { desc: s.tagline, image: s.hero_image, body: `
<section class="hero" ${s.hero_image ? `style="background-image:url(${e(s.hero_image)})"` : ''}><div><span class="tag">New season · Free shipping over ${V.money(s, 50)}</span><h1>${e(s.hero_title)}</h1><p>${e(s.hero_sub)}</p><a class="btn big" href="/shop">Shop now</a> <a class="btn ghost" href="#best">Best sellers</a></div></section>
<section class="trust"><div>🚚<b>Fast delivery</b><small>Tracked shipping</small></div><div>🔒<b>Secure checkout</b><small>Your data is safe</small></div><div>↩️<b>Easy returns</b><small>7-day return window</small></div><div>💬<b>Friendly support</b><small>We reply quickly</small></div></section>
<section class="wrap"><h2 class="sec">Shop by category</h2><div class="tiles">${cats.map(c => `<a class="tile" href="/shop?cat=${e(c.slug)}"><img src="/img/${TILE[c.slug] || 'p1'}.svg" alt="${e(c.name)}" width="400" height="400" loading="lazy"><span>${e(c.name)}</span></a>`).join('')}</div></section>
<section class="wrap" id="best"><h2 class="sec">Our top 10 picks</h2><p class="sub">Handpicked favourites loved by our customers</p><div class="grid five">${feat.map(p => V.card(s, p)).join('')}</div><p class="center"><a class="btn ghost" href="/shop">View all products →</a></p></section>
<section class="wrap"><div class="promo"><div><small>LIMITED OFFER</small><h2>Get 10% off your first order</h2><p>Use code <b class="code">SAVE10</b> at checkout.</p></div><a class="btn big light" href="/shop">Start shopping</a></div></section>
<section class="wrap"><h2 class="sec">Why shoppers love us</h2><div class="why"><div><b>✨ Premium quality</b><p>Every item is checked before it ships.</p></div><div><b>⚡ One-tap checkout</b><p>Buy Now takes you to checkout in seconds.</p></div><div><b>💳 Flexible payment</b><p>Pay online or choose cash on delivery.</p></div><div><b>📦 Order tracking</b><p>Follow your parcel with your order number.</p></div></div></section>
<section class="wrap"><h2 class="sec">Explore more for you</h2><div class="cards">${BLOCKS.map((c, k) => `<div class="xc"><h3><a href="${c[1]}">${e(c[0])}</a><a href="${c[1]}" aria-label="See all">›</a></h3><div class="t">${c[2].map((t, j) => `<a class="i" href="${t[2]}"><div class="pic bg${(k + j) % 7}"><img src="/img/i${t[1]}.svg" alt="${e(t[0])}" width="200" height="200" loading="lazy"></div>${e(t[0])}</a>`).join('')}</div></div>`).join('')}</div></section>
<section class="cta"><h2>Ready to find your next favourite?</h2><a class="btn big light" href="/shop">Browse the shop</a></section>` }); });

app.get('/shop', (req, res) => { const s = S(), { q = '', cat = '', min = '', max = '', sort = '' } = req.query, w = ['active=1'], a = [];
  if (q) { w.push('(name like ? or description like ?)'); a.push(`%${q}%`, `%${q}%`); }
  if (cat) { w.push('category_id=(select id from categories where slug=?)'); a.push(cat); }
  if (min !== '') { w.push('coalesce(sale_price,price)>=?'); a.push(+min); } if (max !== '') { w.push('coalesce(sale_price,price)<=?'); a.push(+max); }
  const ord = { low: 'coalesce(sale_price,price)', high: 'coalesce(sale_price,price) desc', new: 'id desc' }[sort] || 'sold desc';
  const ps = db.prepare(`select * from products where ${w.join(' and ')} order by ${ord} limit 60`).all(...a), cats = db.prepare('select * from categories').all();
  send(req, res, { title: 'Shop', desc: 'Browse all products at ' + s.site_name, body: `<section class="wrap"><h1>Shop</h1>
<form class="filters" method="get"><input name="q" value="${e(q)}" placeholder="Search…"><select name="cat"><option value="">All categories</option>${cats.map(c => `<option value="${e(c.slug)}" ${c.slug === cat ? 'selected' : ''}>${e(c.name)}</option>`).join('')}</select>
<input name="min" type="number" value="${e(min)}" placeholder="Min"><input name="max" type="number" value="${e(max)}" placeholder="Max">
<select name="sort"><option value="">Popular</option><option value="new" ${sort === 'new' ? 'selected' : ''}>Newest</option><option value="low" ${sort === 'low' ? 'selected' : ''}>Price ↑</option><option value="high" ${sort === 'high' ? 'selected' : ''}>Price ↓</option></select><button>Filter</button></form>
<div class="grid">${ps.map(p => V.card(s, p)).join('') || '<p>No products found.</p>'}</div></section>` }); });

app.get('/product/:slug', (req, res, next) => { const s = S(), p = db.prepare('select * from products where slug=? and active=1').get(req.params.slug); if (!p) return next();
  const b = BASE(req), imgs = (p.images || '').split(',').filter(Boolean), abs = i => i.startsWith('http') ? i : b + i;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, sku: p.sku, image: (imgs.length ? imgs : ['/placeholder.svg']).map(abs),
    offers: { '@type': 'Offer', priceCurrency: s.currency_code, price: p.sale_price || p.price, url: `${b}/product/${p.slug}`, availability: 'https://schema.org/' + (p.stock > 0 ? 'InStock' : 'OutOfStock') } };
  send(req, res, { title: p.name, desc: String(p.description).slice(0, 155), image: V.imgOf(p), ld, body: `<section class="wrap pd"><div class="gal">${(imgs.length ? imgs : ['/placeholder.svg']).map((i, k) => `<img src="${e(i)}" alt="${e(p.name)} ${k + 1}" width="600" height="600" ${k ? 'loading="lazy"' : ''}>`).join('')}</div>
<div><h1>${e(p.name)}</h1><p class="price">${V.price(s, p)}</p><p>SKU: ${e(p.sku)} · ${p.stock > 0 ? p.stock + ' in stock' : 'Out of stock'}</p><p>${e(p.description)}</p>${V.buyForm(p, true)}</div></section>` }); });

// Cart: "Buy Now" replaces the cart with this single item and jumps to checkout
app.post('/cart/add', (req, res) => { const { id, variant = '', buy } = req.body, qty = Math.max(1, +req.body.qty || 1), p = db.prepare('select id,stock from products where id=? and active=1').get(id);
  if (!p || p.stock < 1) return res.redirect('back'); const c = req.session.cart = buy ? [] : req.session.cart || [], x = c.find(i => i.id == id && i.variant === variant);
  if (x) x.qty = Math.min(x.qty + qty, p.stock); else c.push({ id: +id, variant, qty: Math.min(qty, p.stock) }); res.redirect(buy ? '/checkout' : '/cart'); });
app.post('/cart/update', (req, res) => { (req.session.cart || []).forEach((c, i) => { c.qty = Math.max(1, +req.body['q' + i] || 1); }); res.redirect('/cart'); });
app.post('/cart/remove', (req, res) => { (req.session.cart || []).splice(+req.body.i, 1); res.redirect('/cart'); });
app.get('/cart', (req, res) => { const s = S(), L = lines(req), t = totals(L);
  send(req, res, { title: 'Cart', noindex: 1, body: `<section class="wrap"><h1>Your cart</h1>${L.length ? `<form method="post" action="/cart/update"><table>${L.map(l => `<tr><td><img src="${e(V.imgOf(l.p))}" alt="" width="60" height="60"></td><td>${e(l.p.name)} ${l.variant ? '(' + e(l.variant) + ')' : ''}</td>
<td><input type="number" name="q${l.i}" value="${l.qty}" min="1" max="${l.p.stock}"></td><td>${V.money(s, l.price * l.qty)}</td><td><button class="alt" formaction="/cart/remove" name="i" value="${l.i}" aria-label="Remove">×</button></td></tr>`).join('')}</table>
<p><b>Subtotal: ${V.money(s, t.sub)}</b></p><button class="alt">Update cart</button> <a class="btn" href="/checkout">Checkout</a></form>` : '<p>Your cart is empty. <a href="/shop">Continue shopping</a></p>'}</section>` }); });

app.get('/checkout', (req, res) => { const s = S(), L = lines(req); if (!L.length) return res.redirect('/cart'); const t = totals(L), g = gateways(), er = req.query.err;
  send(req, res, { title: 'Checkout', noindex: 1, body: `<section class="wrap co"><h1>Quick checkout</h1>${er ? `<p class="err">${e(er)}</p>` : ''}<form method="post" action="/checkout">
<input name="name" placeholder="Full name" required autocomplete="name"><input name="email" type="email" placeholder="Email" required autocomplete="email"><input name="phone" placeholder="Phone" required autocomplete="tel">
<textarea name="address" placeholder="Delivery address" required autocomplete="street-address"></textarea><input name="coupon" placeholder="Coupon code (optional)">
<h3>Payment</h3>${g.map((x, i) => `<label class="pm"><input type="radio" name="payment" value="${x.id}" ${i ? '' : 'checked'}> ${e(x.name)} <small>${e(JSON.parse(x.config).instructions || '')}</small></label>`).join('') || '<p class="err">No payment method enabled.</p>'}
<h3>Summary</h3>${L.map(l => `<p>${l.qty} × ${e(l.p.name)} ${l.variant ? '(' + e(l.variant) + ')' : ''} — ${V.money(s, l.price * l.qty)}</p>`).join('')}<p><b>Total: ${V.money(s, t.sub)}</b> (coupon applied at confirmation)</p>
<button class="btn" ${g.length ? '' : 'disabled'}>Place order</button></form></section>` }); });

app.post('/checkout', async (req, res) => { const L = lines(req), d = req.body, g = gateways().find(x => x.id === d.payment);
  const bad = m => res.redirect('/checkout?err=' + encodeURIComponent(m));
  if (!L.length) return res.redirect('/cart'); if (!g) return bad('Choose a payment method.'); if (!d.name || !/^\S+@\S+\.\S+$/.test(d.email || '') || !d.phone || !d.address) return bad('Please fill all fields.');
  let o; try { o = createOrder({ name: d.name.trim(), email: d.email.trim().toLowerCase(), phone: d.phone.trim(), address: d.address.trim(), coupon: d.coupon, payment: g.id }, L); } catch (x) { return bad(x.message); }
  req.session.cart = []; let url = null;
  try { url = await pay[g.id].start(o, JSON.parse(g.config), BASE(req)); } catch (x) { console.error('Payment error', x.message); }
  res.redirect(url || `/track?code=${o.code}&email=${encodeURIComponent(o.email)}`); });

app.get('/track', (req, res) => { const s = S(), { code = '', email = '' } = req.query, o = code && db.prepare('select * from orders where code=? and email=?').get(code.trim(), email.trim().toLowerCase());
  send(req, res, { title: 'Track your order', noindex: 1, body: `<section class="wrap"><h1>Track your order</h1><form class="filters"><input name="code" value="${e(code)}" placeholder="Order number" required><input name="email" type="email" value="${e(email)}" placeholder="Email" required><button>Track</button></form>
${o ? `<h2>Order ${e(o.code)}</h2><p>Status: <b class="st">${e(o.status)}</b> · Payment: ${e(o.payment)} · Total: ${V.money(s, o.total)}</p><ul>${JSON.parse(o.items).map(i => `<li>${i.qty} × ${e(i.name)} ${i.variant ? '(' + e(i.variant) + ')' : ''}</li>`).join('')}</ul>` : code ? '<p class="err">Order not found. Check your number and email.</p>' : ''}</section>` }); });

// CMS pages (content editable in Admin → Content)
app.get('/:slug(about|contact|privacy-policy|refund-policy|terms)', (req, res) => { const p = db.prepare('select * from pages where slug=?').get(req.params.slug);
  send(req, res, { title: p.title, body: `<section class="wrap"><h1>${e(p.title)}</h1>${p.body}</section>` }); }); // body is admin-authored HTML

app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /cart\nDisallow: /checkout\nSitemap: ${BASE(req)}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => { const b = BASE(req), u = ['/', '/shop', ...db.prepare('select slug from pages').all().map(p => '/' + p.slug), ...db.prepare('select slug from products where active=1').all().map(p => '/product/' + p.slug)];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.map(x => `<url><loc>${b}${x}</loc></url>`).join('')}</urlset>`); });

// ---------- admin ----------
const tries = {}, A = (req, res, next) => req.session.admin ? next() : res.redirect('/admin/login');
const page = (res, t, b) => res.send(V.admin(t, b)), q = (sql, ...a) => db.prepare(sql).all(...a), one = (sql, ...a) => db.prepare(sql).get(...a);
const ST = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'], sel = (n, o, v) => `<select name="${n}">${o.map(x => `<option ${x == v ? 'selected' : ''}>${e(x)}</option>`).join('')}</select>`;
app.get('/admin/login', (req, res) => res.send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="stylesheet" href="/style.css"><body class="adm"><main class="wrap" style="max-width:360px"><h1>Admin login</h1>${req.query.err ? '<p class="err">Invalid credentials.</p>' : ''}<form method="post" class="co"><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Password" required><button>Login</button></form></main>`));
app.post('/admin/login', (req, res) => { const t = tries[req.ip] ||= { n: 0, at: Date.now() }; if (Date.now() - t.at > 9e5) { t.n = 0; t.at = Date.now(); }
  if (t.n >= 5) return res.status(429).send('Too many attempts. Try again in 15 minutes.');
  const a = one('select * from admins where email=?', req.body.email || ''); if (a && bcrypt.compareSync(req.body.password || '', a.hash)) return req.session.regenerate(() => { req.session.admin = a.id; res.redirect('/admin'); });
  t.n++; res.redirect('/admin/login?err=1'); });
app.post('/admin/logout', (req, res) => req.session.destroy(() => res.redirect('/admin/login')));
app.use('/admin', A);

app.get('/admin', (req, res) => { const s = S(), n = x => one(x).n;
  const c = { 'Total orders': n('select count(*) n from orders'), Revenue: V.money(s, n("select coalesce(sum(total),0) n from orders where status!='cancelled'")), "Today's orders": n("select count(*) n from orders where date(created)=date('now')"),
    Pending: n("select count(*) n from orders where status='pending'"), Completed: n("select count(*) n from orders where status='delivered'"), Customers: n('select count(*) n from customers'), Products: n('select count(*) n from products') };
  page(res, 'Dashboard', `<div class="grid stats">${Object.entries(c).map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('')}</div>
<h2>Top sellers</h2><table>${q('select name,sold from products order by sold desc limit 5').map(p => `<tr><td>${e(p.name)}</td><td>${p.sold} sold</td></tr>`).join('')}</table>
<h2>Low stock (≤5)</h2><table>${q('select name,stock from products where stock<=5 and active=1').map(p => `<tr><td>${e(p.name)}</td><td>${p.stock} left</td></tr>`).join('') || '<tr><td>All good</td></tr>'}</table>`); });

app.get('/admin/products', (req, res) => { const cats = q('select * from categories'), p = req.query.edit ? one('select * from products where id=?', req.query.edit) : {};
  page(res, 'Products', `<form method="post" action="/admin/products/save" enctype="multipart/form-data" class="co"><h3>${p.id ? 'Edit' : 'Add'} product</h3><input type="hidden" name="id" value="${p.id || ''}">
<input name="name" placeholder="Name" value="${e(p.name)}" required><select name="category_id">${cats.map(c => `<option value="${c.id}" ${c.id == p.category_id ? 'selected' : ''}>${e(c.name)}</option>`).join('')}</select>
<input name="sku" placeholder="SKU" value="${e(p.sku)}"><input name="price" type="number" step="0.01" placeholder="Regular price" value="${e(p.price)}" required><input name="sale_price" type="number" step="0.01" placeholder="Sale price (optional)" value="${e(p.sale_price)}">
<input name="stock" type="number" placeholder="Stock" value="${e(p.stock)}"><input name="variants" placeholder="Variants, comma separated (S,M,L or Red,Blue)" value="${e(p.variants)}"><textarea name="description" placeholder="Description">${e(p.description)}</textarea>
<input name="images" placeholder="Existing image URLs (comma separated)" value="${e(p.images)}"><label>Upload images <input type="file" name="images" multiple accept="image/*"></label><label><input type="checkbox" name="active" ${p.id && !p.active ? '' : 'checked'}> Visible in store</label><button>Save product</button></form>
<form method="post" action="/admin/categories/add" class="filters"><input name="name" placeholder="New category" required><button>Add category</button></form>
<table>${q('select * from products order by id desc').map(x => `<tr><td>${e(x.name)}</td><td>${e(x.sku)}</td><td>${V.money(S(), x.sale_price || x.price)}</td><td>${x.stock}</td><td><a href="?edit=${x.id}">Edit</a></td>
<td><form method="post" action="/admin/products/delete" onsubmit="return confirm('Delete?')"><input type="hidden" name="id" value="${x.id}"><button class="alt">Delete</button></form></td></tr>`).join('')}</table>`); });
app.post('/admin/products/save', up.array('images', 8), (req, res) => { const f = req.body, files = (req.files || []).map(x => '/uploads/' + x.filename);
  const old = [].concat(f.images || []).join(',').split(',').map(x => x.trim()).filter(Boolean), v = [f.category_id || null, f.name, f.sku, +f.price || 0, f.sale_price ? +f.sale_price : null, +f.stock || 0, f.variants || '', f.description || '', [...old, ...files].join(','), f.active ? 1 : 0];
  if (f.id) db.prepare('update products set category_id=?,name=?,sku=?,price=?,sale_price=?,stock=?,variants=?,description=?,images=?,active=? where id=?').run(...v, f.id);
  else { let s = slugify(f.name); if (one('select 1 from products where slug=?', s)) s += '-' + Date.now().toString(36); db.prepare('insert into products(category_id,name,sku,price,sale_price,stock,variants,description,images,active,slug) values(?,?,?,?,?,?,?,?,?,?,?)').run(...v, s); }
  res.redirect('/admin/products'); });
app.post('/admin/products/delete', (req, res) => { db.prepare('delete from products where id=?').run(req.body.id); res.redirect('/admin/products'); });
app.post('/admin/categories/add', (req, res) => { db.prepare('insert or ignore into categories(name,slug) values(?,?)').run(req.body.name, slugify(req.body.name)); res.redirect('/admin/products'); });

app.get('/admin/orders', (req, res) => { const s = S(), ps = q('select id,name,stock from products where active=1');
  page(res, 'Orders', `<form method="post" action="/admin/orders/create" class="co"><h3>Create order manually</h3><input name="name" placeholder="Customer name" required><input name="email" type="email" placeholder="Email" required><input name="phone" placeholder="Phone"><input name="address" placeholder="Address">
<select name="product">${ps.map(p => `<option value="${p.id}">${e(p.name)} (${p.stock})</option>`).join('')}</select><input name="qty" type="number" value="1" min="1">${sel('status', ST, 'pending')}<input name="coupon" placeholder="Coupon (optional)"><button>Create</button></form>
<table>${q('select * from orders order by id desc limit 200').map(o => `<tr><td>${e(o.code)}<br><small>${e(o.created)}</small></td><td>${e(o.name)}<br><small>${e(o.email)} ${e(o.phone)}</small></td><td>${JSON.parse(o.items).map(i => `${i.qty}×${e(i.name)}`).join(', ')}</td><td>${V.money(s, o.total)}<br><small>${e(o.payment)}</small></td>
<td><form method="post" action="/admin/orders/status">${sel('status', ST, o.status)}<input type="hidden" name="id" value="${o.id}"><button>Set</button></form></td></tr>`).join('')}</table>`); });
app.post('/admin/orders/status', (req, res) => { const o = one('select * from orders where id=?', req.body.id);
  if (o && ST.includes(req.body.status)) { if (req.body.status === 'cancelled' && o.status !== 'cancelled') JSON.parse(o.items).forEach(i => db.prepare('update products set stock=stock+?,sold=max(sold-?,0) where id=?').run(i.qty, i.qty, i.id)); // restock
    db.prepare('update orders set status=? where id=?').run(req.body.status, o.id); } res.redirect('/admin/orders'); });
app.post('/admin/orders/create', (req, res) => { const d = req.body, p = one('select * from products where id=?', d.product);
  try { createOrder({ ...d, payment: 'manual' }, [{ p, qty: Math.max(1, +d.qty || 1), variant: '', price: p.sale_price || p.price }]); } catch (x) { return res.send(e(x.message)); } res.redirect('/admin/orders'); });

app.get('/admin/customers', (req, res) => page(res, 'Customers', `<table>${q('select c.*,(select count(*) from orders where customer_id=c.id) n,(select coalesce(sum(total),0) from orders where customer_id=c.id) t from customers c order by id desc').map(c => `<tr><td>${e(c.name)}</td><td>${e(c.email)}</td><td>${e(c.phone)}</td><td>${c.n} orders</td><td>${V.money(S(), c.t)}</td></tr>`).join('')}</table>`));
app.get('/admin/coupons', (req, res) => page(res, 'Coupons', `<form method="post" action="/admin/coupons/save" class="filters"><input name="code" placeholder="CODE" required><input name="percent" type="number" min="1" max="100" placeholder="% off" required><button>Add / update</button></form>
<table>${q('select * from coupons').map(c => `<tr><td>${e(c.code)}</td><td>${c.percent}%</td><td><form method="post" action="/admin/coupons/delete"><input type="hidden" name="code" value="${e(c.code)}"><button class="alt">Delete</button></form></td></tr>`).join('')}</table>`));
app.post('/admin/coupons/save', (req, res) => { db.prepare('insert or replace into coupons(code,percent,active) values(?,?,1)').run(req.body.code.toUpperCase().trim(), +req.body.percent); res.redirect('/admin/coupons'); });
app.post('/admin/coupons/delete', (req, res) => { db.prepare('delete from coupons where code=?').run(req.body.code); res.redirect('/admin/coupons'); });

// Payment settings: credentials are generic key/value fields stored per gateway (no code edits needed)
app.get('/admin/payments', (req, res) => page(res, 'Payment settings', `<p>Enable a gateway and paste its credentials. Gateways marked <i>no adapter</i> are saved but not offered at checkout until an adapter is added in <code>payments.js</code>.</p>${q('select * from gateways').map(g => `<form method="post" action="/admin/payments" class="co"><h3>${e(g.name)} ${pay[g.id] ? '' : '<i>(no adapter yet)</i>'}</h3><input type="hidden" name="id" value="${g.id}">
<label><input type="checkbox" name="enabled" ${g.enabled ? 'checked' : ''}> Enabled</label>${Object.entries(JSON.parse(g.config)).map(([k, v]) => `<label>${e(k)}<input name="c_${e(k)}" value="${e(v)}"></label>`).join('')}<button>Save ${e(g.name)}</button></form>`).join('')}`));
app.post('/admin/payments', (req, res) => { const g = one('select * from gateways where id=?', req.body.id), c = JSON.parse(g.config); for (const k in c) c[k] = req.body['c_' + k] ?? c[k];
  db.prepare('update gateways set enabled=?,config=? where id=?').run(req.body.enabled ? 1 : 0, JSON.stringify(c), g.id); res.redirect('/admin/payments'); });

// Content/CMS: site text, banner, menus, footer, reviews + all static pages (HTML allowed)
const SK = { site_name: 0, tagline: 0, currency: 0, currency_code: 0, contact_email: 0, hero_title: 0, hero_sub: 0, hero_image: 0, menu: 1, footer: 1, reviews: 1 };
app.get('/admin/content', (req, res) => { const s = S(); page(res, 'Content editor', `${req.query.url ? `<p class="ok">Uploaded: <code>${e(req.query.url)}</code> (paste it into hero_image or a page)</p>` : ''}
<form method="post" action="/admin/upload" enctype="multipart/form-data" class="filters"><input type="file" name="img" accept="image/*" required><button>Upload image</button></form>
<form method="post" class="co"><h3>Site, banner, menus (menu/footer/reviews: one "Label|/url" or "Name|Text" per line)</h3>${Object.entries(SK).map(([k, ta]) => `<label>${k}${ta ? `<textarea name="s_${k}" rows="4">${e(s[k])}</textarea>` : `<input name="s_${k}" value="${e(s[k])}">`}</label>`).join('')}
<h3>Pages</h3>${q('select * from pages').map(p => `<label>${e(p.slug)} – title<input name="t_${p.slug}" value="${e(p.title)}"></label><textarea name="b_${p.slug}" rows="8">${e(p.body)}</textarea>`).join('')}<button>Save all</button></form>`); });
app.post('/admin/content', (req, res) => { for (const k in SK) db.prepare('insert or replace into settings(k,v) values(?,?)').run(k, req.body['s_' + k] ?? '');
  q('select slug from pages').forEach(p => db.prepare('update pages set title=?,body=? where slug=?').run(req.body['t_' + p.slug], req.body['b_' + p.slug], p.slug)); res.redirect('/admin/content'); });
app.post('/admin/upload', up.single('img'), (req, res) => res.redirect('/admin/content' + (req.file ? '?url=/uploads/' + req.file.filename : '')));

app.use((req, res) => res.status(404).send('Page not found'));
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Something went wrong'); });
app.listen(process.env.PORT || 3000, () => console.log('Shop running on http://localhost:' + (process.env.PORT || 3000)));
