const { Resend } = require('resend');
const twilio = require('twilio');

function money(value) {
  return `Rs ${Number(value || 0).toLocaleString('en-PK')}`;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#039;'
  }[char]));
}

function itemRows(items = []) {
  return items.map(item => `
    <tr>
      <td style="padding:10px;border-bottom:1px solid #f2dfe6">${escapeHtml(item.name)}</td>
      <td style="padding:10px;text-align:center;border-bottom:1px solid #f2dfe6">${item.quantity}</td>
      <td style="padding:10px;text-align:right;border-bottom:1px solid #f2dfe6">${money(item.line_total)}</td>
    </tr>
  `).join('');
}

function emailShell(title, body) {
  return `
  <!doctype html>
  <html>
  <body style="margin:0;background:#fff6ea;font-family:Arial,sans-serif;color:#291c27">
    <div style="max-width:660px;margin:0 auto;padding:28px 16px">
      <div style="background:#ffffff;border-radius:28px;padding:30px;border:1px solid #f2dfe6">
        <div style="font-size:14px;color:#ff5e8b;font-weight:800;letter-spacing:.08em">GLOWCAREBYFS • THE SKINCARE BAKERY</div>
        <h1 style="font-size:32px;line-height:1.1;margin:14px 0;color:#ff5e8b">${escapeHtml(title)}</h1>
        ${body}
      </div>
      <p style="text-align:center;color:#806a79;font-size:12px;margin:18px 0">
        Made with love & sweet care 🧁
      </p>
    </div>
  </body>
  </html>`;
}

async function sendEmail({ to, subject, html, replyTo }) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !to) {
    console.log('Email skipped: missing RESEND_API_KEY, EMAIL_FROM, or recipient.');
    return { skipped: true };
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to: Array.isArray(to) ? to : [to],
    subject,
    html,
    replyTo: replyTo || undefined
  });
  if (result.error) throw new Error(result.error.message || 'Email could not be sent.');
  return result.data;
}

async function sendCustomerOrderEmail(order) {
  const awaitingCard = order.payment_method === 'CARD' && order.payment_status !== 'paid';
  const body = `
    <p style="font-size:16px;line-height:1.7">Hi ${escapeHtml(order.customer_name)},</p>
    <p style="font-size:16px;line-height:1.7">
      ${awaitingCard
        ? 'We received your order details. Your order will be confirmed as soon as your card payment is successfully completed.'
        : 'Your sweet order has been received and is now being prepared with love.'}
    </p>
    <div style="background:#fff0f5;border-radius:18px;padding:18px;margin:20px 0">
      <b>Order ID:</b> ${escapeHtml(order.order_number)}<br>
      <b>Payment:</b> ${escapeHtml(order.payment_method)} / ${escapeHtml(order.payment_status)}<br>
      <b>Total:</b> ${money(order.total)}
    </div>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr>
        <th style="padding:10px;text-align:left;background:#ffd85c">Product</th>
        <th style="padding:10px;background:#ffd85c">Qty</th>
        <th style="padding:10px;text-align:right;background:#ffd85c">Amount</th>
      </tr></thead>
      <tbody>${itemRows(order.items)}</tbody>
    </table>
    <p style="font-size:14px;line-height:1.7;margin-top:20px">
      <b>Delivery address:</b><br>
      ${escapeHtml(order.address)}, ${escapeHtml(order.area || '')}, ${escapeHtml(order.city)}
    </p>`;
  return sendEmail({
    to: order.customer_email,
    subject: `${order.order_number} — Your Glowcarebyfs order`,
    html: emailShell(awaitingCard ? 'Your order is awaiting payment 🍓' : 'Your sweet order is confirmed 🧁', body),
    replyTo: process.env.SELLER_EMAIL
  });
}

async function sendSellerOrderEmail(order) {
  const body = `
    <div style="background:#fff0f5;border-radius:18px;padding:18px;margin:20px 0">
      <b>Order ID:</b> ${escapeHtml(order.order_number)}<br>
      <b>Customer:</b> ${escapeHtml(order.customer_name)}<br>
      <b>Phone:</b> ${escapeHtml(order.phone)}<br>
      <b>Email:</b> ${escapeHtml(order.customer_email)}<br>
      <b>Payment:</b> ${escapeHtml(order.payment_method)} / ${escapeHtml(order.payment_status)}<br>
      <b>Total:</b> ${money(order.total)}
    </div>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr>
        <th style="padding:10px;text-align:left;background:#ffd85c">Product</th>
        <th style="padding:10px;background:#ffd85c">Qty</th>
        <th style="padding:10px;text-align:right;background:#ffd85c">Amount</th>
      </tr></thead>
      <tbody>${itemRows(order.items)}</tbody>
    </table>
    <p style="font-size:14px;line-height:1.7;margin-top:20px">
      <b>Address:</b><br>
      ${escapeHtml(order.address)}, ${escapeHtml(order.area || '')}, ${escapeHtml(order.city)}
    </p>`;
  return sendEmail({
    to: process.env.SELLER_EMAIL,
    subject: `New order ${order.order_number} — ${money(order.total)}`,
    html: emailShell('A new sweet order just arrived! 🍰', body),
    replyTo: order.customer_email
  });
}

async function sendPaymentConfirmedEmail(order) {
  const body = `
    <p style="font-size:16px;line-height:1.7">Hi ${escapeHtml(order.customer_name)},</p>
    <p style="font-size:16px;line-height:1.7">
      Your card payment has been confirmed. Your order <b>${escapeHtml(order.order_number)}</b>
      is now confirmed and will be prepared with love.
    </p>
    <div style="background:#fff0f5;border-radius:18px;padding:18px;margin:20px 0">
      <b>Payment status:</b> Paid<br>
      <b>Total paid:</b> ${money(order.total)}
    </div>`;
  return sendEmail({
    to: order.customer_email,
    subject: `${order.order_number} — Payment confirmed`,
    html: emailShell('Payment confirmed ✨', body),
    replyTo: process.env.SELLER_EMAIL
  });
}

async function sendSellerSms(order) {
  if (
    !process.env.TWILIO_ACCOUNT_SID ||
    !process.env.TWILIO_AUTH_TOKEN ||
    !process.env.TWILIO_FROM_NUMBER ||
    !process.env.SELLER_PHONE
  ) {
    console.log('Seller SMS skipped: Twilio or seller phone is not configured.');
    return { skipped: true };
  }
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  return client.messages.create({
    from: process.env.TWILIO_FROM_NUMBER,
    to: process.env.SELLER_PHONE,
    body:
      `New Glowcarebyfs order ${order.order_number}. ` +
      `${order.customer_name}, ${order.phone}, ${money(order.total)}, ` +
      `${order.payment_method}/${order.payment_status}.`
  });
}

async function notifyNewOrder(order) {
  const results = await Promise.allSettled([
    sendCustomerOrderEmail(order),
    sendSellerOrderEmail(order),
    sendSellerSms(order)
  ]);
  results.forEach(result => {
    if (result.status === 'rejected') console.error('Notification error:', result.reason);
  });
}

module.exports = {
  notifyNewOrder,
  sendPaymentConfirmedEmail,
  sendSellerOrderEmail,
  sendSellerSms
};
