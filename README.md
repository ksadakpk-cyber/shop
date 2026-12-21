# Mobile-first E-commerce + Admin (Node.js · Express · SQLite)

## Setup
1. Install Node.js 18+ (20/22 recommended).
2. `cd shop && npm install`
3. Set secrets, then start:
   `ADMIN_EMAIL=you@site.com ADMIN_PASSWORD='StrongPass!' SESSION_SECRET=long-random SITE_URL=https://yourdomain.com npm start`
   (Admin is created on first run only. Windows PowerShell: `$env:ADMIN_EMAIL="..."` before `npm start`.)
4. Store: http://localhost:3000 · Admin: http://localhost:3000/admin
5. Production: put behind HTTPS (Nginx/Caddy), run with PM2, back up `shop.db` and `public/uploads/`.

## Structure
server.js    storefront, SEO routes (sitemap/robots), admin routes
db.js        schema + seed data   |  views.js  layout, meta/OG tags, product card
payments.js  gateway adapters     |  public/   style.css, uploads/

## Database (SQLite, shop.db)
settings(k,v) · admins(email,hash) · categories · products(sku,price,sale_price,stock,variants,images,sold)
customers · orders(code,items JSON,subtotal,discount,total,coupon,payment,status) · coupons · gateways(id,enabled,config JSON) · pages(slug,title,body)

## Admin
Dashboard stats · products/categories/images/variants · orders (manual create, status, auto-restock on cancel) · customers · coupons · payments · content editor (site text, hero, menus, footer, reviews, all pages, image upload).

## Payments
Admin → Payments stores credentials with no code edits. Working adapters: Cash on Delivery, Stripe Checkout.
Stripe orders stay "pending" until you mark them "paid" (add a webhook for automation).
PayPal/Razorpay/PayFast credentials are saved, but each needs an adapter in `payments.js`
(`async start(order, cfg, baseUrl)` returning a redirect URL); until then they are hidden at checkout.

## Known limits of this version
- Content editor is form/HTML based, not drag-and-drop. Variants are a single option list (e.g. S,M,L).
- Sessions use the in-memory store (carts reset on restart; use connect-sqlite3/redis for production).
- No emails, reviews submission or CSRF tokens (SameSite cookies are used). Admin login is rate-limited.
