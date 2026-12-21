// Payment adapters. Each adapter: async start(order, cfg, baseUrl) -> redirect URL or null.
// cfg = the credentials saved in Admin → Payments. To add a gateway, add an adapter keyed by its gateway id.
module.exports = {
  cod: { start: async () => null }, // no redirect, order stays "pending" until you ship
  stripe: { // Stripe Checkout (hosted page). Mark order "paid" manually, or add a webhook later.
    async start(o, c, base) {
      const b = new URLSearchParams({ mode: 'payment', client_reference_id: o.code,
        success_url: `${base}/track?code=${o.code}&email=${encodeURIComponent(o.email)}`, cancel_url: `${base}/checkout`,
        'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': c.currency || 'usd',
        'line_items[0][price_data][unit_amount]': Math.round(o.total * 100), 'line_items[0][price_data][product_data][name]': 'Order ' + o.code });
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', body: b,
        headers: { Authorization: 'Bearer ' + c.secret_key, 'Content-Type': 'application/x-www-form-urlencoded' } });
      const j = await r.json(); if (!j.url) throw new Error(j.error?.message || 'Stripe error'); return j.url;
    } }
};
