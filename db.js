// Database layer: schema + first-run seed data (SQLite file: shop.db)
const Database = require('better-sqlite3'), bcrypt = require('bcryptjs');
const db = new Database(process.env.DB_FILE || 'shop.db');
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, email TEXT UNIQUE, hash TEXT);
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT, slug TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, category_id INT, name TEXT, slug TEXT UNIQUE, sku TEXT,
  description TEXT, price REAL, sale_price REAL, stock INT DEFAULT 0, variants TEXT DEFAULT '', images TEXT DEFAULT '',
  active INT DEFAULT 1, sold INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT, address TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, code TEXT UNIQUE, customer_id INT, name TEXT, email TEXT, phone TEXT,
  address TEXT, items TEXT, subtotal REAL, discount REAL DEFAULT 0, total REAL, coupon TEXT, payment TEXT,
  status TEXT DEFAULT 'pending', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY, percent REAL, active INT DEFAULT 1);
CREATE TABLE IF NOT EXISTS gateways(id TEXT PRIMARY KEY, name TEXT, enabled INT DEFAULT 0, config TEXT DEFAULT '{}');
CREATE TABLE IF NOT EXISTS pages(slug TEXT PRIMARY KEY, title TEXT, body TEXT);
`);
const ins = (t, o) => db.prepare(`INSERT OR IGNORE INTO ${t}(${Object.keys(o)}) VALUES(${Object.keys(o).map(() => '?')})`).run(...Object.values(o));
const set = {
  site_name: 'My Shop', tagline: 'Quality products, delivered fast.', currency: '$', currency_code: 'USD', contact_email: 'hello@example.com',
  hero_title: 'Style that fits your life', hero_sub: 'Free returns. Fast shipping. Secure checkout.', hero_image: '/img/hero.svg',
  menu: 'Shop|/shop\nTrack Order|/track\nAbout|/about\nContact|/contact',
  footer: 'Privacy Policy|/privacy-policy\nRefund Policy|/refund-policy\nTerms & Conditions|/terms',
  reviews: 'Amina K.|Fast delivery and exactly as described.\nJohn D.|Checkout took under a minute!\nSara M.|Great quality, will order again.'
};
for (const k in set) ins('settings', { k, v: set[k] });
const pages = { about: 'About Us', contact: 'Contact Us', 'privacy-policy': 'Privacy Policy', 'refund-policy': 'Refund & Return Policy', terms: 'Terms & Conditions' };
for (const s in pages) ins('pages', { slug: s, title: pages[s], body: `<p>Edit this ${pages[s]} page in Admin → Content.</p>` });
const gw = { cod: ['Cash on Delivery', 1, { instructions: 'Pay when your order arrives.' }], stripe: ['Stripe', 0, { secret_key: '', currency: 'usd' }],
  paypal: ['PayPal', 0, { client_id: '', secret: '' }], razorpay: ['Razorpay', 0, { key_id: '', key_secret: '' }], payfast: ['PayFast', 0, { merchant_id: '', merchant_key: '' }] };
for (const id in gw) ins('gateways', { id, name: gw[id][0], enabled: gw[id][1], config: JSON.stringify(gw[id][2]) });
if (!db.prepare('SELECT 1 FROM admins').get()) {
  const email = process.env.ADMIN_EMAIL || 'admin@example.com', pw = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
  ins('admins', { email, hash: bcrypt.hashSync(pw, 12) });
  console.log(`Admin created: ${email} (change the password via ADMIN_PASSWORD env before first run in production)`);
}
if (!db.prepare('SELECT 1 FROM products').get()) { // demo catalog (swap images/prices in Admin)
  [['Fashion','fashion'],['Accessories','accessories'],['Home & Living','home-living'],['Electronics','electronics']].forEach(c => ins('categories', { name: c[0], slug: c[1] }));
  ins('coupons', { code: 'SAVE10', percent: 10, active: 1 });
  const cid = s => db.prepare('SELECT id FROM categories WHERE slug=?').get(s).id;
  [[1,"Classic Cotton Tee",19,15,"fashion","S,M,L,XL"],[2,"Insulated Bottle",25,null,"home-living",""],[3,"Canvas Tote Bag",30,24,"fashion",""],[4,"Modern Desk Lamp",45,null,"home-living",""],[5,"Wireless Headphones",89,69,"electronics",""],[6,"Smart Watch",120,99,"electronics","Black,Silver"],[7,"Street Sneakers",65,52,"fashion","40,41,42,43"],[8,"Sunglasses",35,null,"accessories",""],[9,"Travel Backpack",55,44,"accessories",""],[10,"Ceramic Mug",14,null,"home-living",""]].forEach(([i, name, price, sale, cat, variants]) =>
    ins('products', { category_id: cid(cat), name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), sku: 'SKU-' + (100 + i), description: name + ' - premium quality, carefully made and ready to ship. Edit this text in Admin.', price, sale_price: sale, stock: 30, variants, images: '/img/p' + i + '.svg' }));
}
module.exports = db;
