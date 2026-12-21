// Shared HTML helpers: escaping, product card, page layout (SEO tags live here)
const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (s, n) => (s.currency || '$') + Number(n).toFixed(2);
const price = (s, p) => p.sale_price ? `<s>${money(s, p.price)}</s> <b>${money(s, p.sale_price)}</b>` : `<b>${money(s, p.price)}</b>`;
const imgOf = p => (p.images || '').split(',')[0] || '/placeholder.svg';
const opts = p => (p.variants || '').split(',').map(x => x.trim()).filter(Boolean);
const buyForm = (p, big) => p.stock > 0 ? `<form method="post" action="/cart/add"><input type="hidden" name="id" value="${p.id}">
${opts(p).length ? `<select name="variant" aria-label="Option">${opts(p).map(x => `<option>${e(x)}</option>`).join('')}</select>` : ''}
${big ? '<input type="number" name="qty" value="1" min="1" max="' + p.stock + '" aria-label="Quantity">' : ''}
<button>Add to Cart</button><button name="buy" value="1" class="alt">Buy Now</button></form>` : '<p class="out">Out of stock</p>';
const card = (s, p) => `<article class="card">${p.sale_price ? `<span class="badge">-${Math.round(100 - p.sale_price / p.price * 100)}%</span>` : ''}<a href="/product/${e(p.slug)}"><img src="${e(imgOf(p))}" alt="${e(p.name)}" width="400" height="400" loading="lazy"><h3>${e(p.name)}</h3></a><p class="price">${price(s, p)}</p>${buyForm(p)}</article>`;
const links = t => (t || '').split('\n').map(l => l.split('|')).filter(a => a[1]).map(a => `<a href="${e(a[1].trim())}">${e(a[0])}</a>`).join('');
const layout = o => {
  const s = o.s, t = o.title ? `${o.title} | ${s.site_name}` : s.site_name, d = o.desc || s.tagline, url = o.base + o.path;
  const im = o.image ? (o.image.startsWith('http') ? o.image : o.base + o.image) : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(t)}</title><meta name="description" content="${e(d)}"><link rel="canonical" href="${e(url)}">${o.noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:title" content="${e(t)}"><meta property="og:description" content="${e(d)}"><meta property="og:url" content="${e(url)}"><meta property="og:type" content="${o.ld ? 'product' : 'website'}">${im ? `<meta property="og:image" content="${e(im)}">` : ''}
<link rel="stylesheet" href="/style.css">${o.ld ? `<script type="application/ld+json">${JSON.stringify(o.ld).replace(/</g, '\\u003c')}</script>` : ''}</head><body>
<header><a class="logo" href="/">${e(s.site_name)}</a><input type="checkbox" id="m" hidden><label for="m" class="burger" aria-label="Menu">☰</label><nav>${links(s.menu)}</nav><a class="cart" href="/cart">🛒 <span>${o.n || 0}</span></a></header>
<main>${o.body}</main><footer class="foot"><a class="top" href="#">↑ Back to top</a><div class="fc"><div class="fb"><a class="logo" href="/">${e(s.site_name)}</a><p>${e(s.tagline)}</p><p>✉ ${e(s.contact_email)}</p></div>
<div><h4>Shop</h4>${(o.cats || []).map(c => `<a href="/shop?cat=${e(c.slug)}">${e(c.name)}</a>`).join('')}<a href="/shop">All products</a></div>
<div><h4>Help</h4><a href="/track">Track your order</a><a href="/contact">Contact us</a>${links(s.footer)}</div>
<div><h4>Company</h4><a href="/about">About us</a><a href="/shop?sort=low">Great deals</a><a href="/cart">Your cart</a></div></div>
<div class="bar">© ${new Date().getFullYear()} ${e(s.site_name)} · All rights reserved · Secure checkout</div></footer></body></html>`;
};
const admin = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${e(title)} · Admin</title><link rel="stylesheet" href="/style.css"></head>
<body class="adm"><header><b>Admin</b><nav style="display:flex;flex-wrap:wrap">${['', 'products', 'orders', 'customers', 'coupons', 'payments', 'content'].map(x => `<a href="/admin/${x}">${x || 'dashboard'}</a>`).join('')}<a href="/">View site</a></nav>
<form method="post" action="/admin/logout"><button class="alt">Logout</button></form></header><main class="wrap"><h1>${e(title)}</h1>${body}</main></body></html>`;
module.exports = { e, money, price, imgOf, opts, buyForm, card, layout, admin };
