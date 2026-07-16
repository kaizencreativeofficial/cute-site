const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { Safepay } = require('@sfpy/node-sdk');
const catalogue = require('./catalogue.json');
const { notifyNewOrder } = require('./notifications');

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    },
    body: JSON.stringify(body)
  };
}

function makeSafepay() {
  return new Safepay({
    environment: process.env.SAFEPAY_ENVIRONMENT || 'sandbox',
    apiKey: process.env.SAFEPAY_API_KEY,
    v1Secret: process.env.SAFEPAY_V1_SECRET,
    webhookSecret: process.env.SAFEPAY_WEBHOOK_SECRET
  });
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { ok: true });
  if (event.httpMethod !== 'POST') return response(405, { error: 'Method not allowed.' });

  try {
    const payload = JSON.parse(event.body || '{}');
    const customer = payload.customer || {};
    const items = Array.isArray(payload.items) ? payload.items : [];
    const paymentMethod = payload.payment_method === 'CARD' ? 'CARD' : 'COD';

    if (!customer.name || !customer.phone || !customer.email || !customer.city || !customer.address) {
      return response(400, { error: 'Missing required customer details.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(customer.email)) {
      return response(400, { error: 'A valid customer email is required.' });
    }
    if (!items.length) return response(400, { error: 'Your basket is empty.' });

    // Prices are always recalculated on the server.
    const normalizedItems = items.map(item => {
      const unitPrice = catalogue[item.name];
      const quantity = Math.max(1, Math.min(20, Number(item.quantity || 1)));
      if (!unitPrice) throw new Error(`Unknown product: ${item.name}`);
      return {
        name: item.name,
        quantity,
        unit_price: unitPrice,
        line_total: unitPrice * quantity
      };
    });

    const subtotal = normalizedItems.reduce((sum, item) => sum + item.line_total, 0);
    const shipping = Number(process.env.SHIPPING_FEE_PKR || 0);
    const total = subtotal + shipping;
    const orderNumber = `GLOW-${Date.now().toString().slice(-8)}`;
    const publicToken = crypto.randomBytes(24).toString('hex');

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return response(500, { error: 'Order database is not configured yet.' });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false }
    });

    const initialStatus = paymentMethod === 'CARD' ? 'awaiting_payment' : 'pending';

    const { data: order, error: insertError } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        public_token: publicToken,
        customer_name: customer.name,
        phone: customer.phone,
        customer_email: customer.email,
        city: customer.city,
        area: customer.area || '',
        address: customer.address,
        items: normalizedItems,
        subtotal,
        shipping,
        total,
        payment_method: paymentMethod,
        payment_status: paymentMethod === 'CARD' ? 'unpaid' : 'cod',
        status: initialStatus
      })
      .select()
      .single();

    if (insertError) throw insertError;

    if (paymentMethod === 'COD') {
      await notifyNewOrder(order);
      return response(200, { ok: true, order });
    }

    if (!process.env.SAFEPAY_API_KEY || !process.env.SAFEPAY_V1_SECRET) {
      await supabase.from('orders').update({
        status: 'payment_setup_failed',
        updated_at: new Date().toISOString()
      }).eq('id', order.id);

      return response(500, { error: 'Card payments are not configured yet.' });
    }

    const siteUrl = (process.env.SITE_URL || '').replace(/\/$/, '');
    if (!siteUrl) return response(500, { error: 'SITE_URL is not configured.' });

    const safepay = makeSafepay();

    // Safepay's official SDK example uses minor currency units.
    // PKR 2,500 is sent as 250000 paisas.
    const { token } = await safepay.payments.create({
      amount: Math.round(total * 100),
      currency: 'PKR'
    });

    const redirectUrl = safepay.checkout.create({
      token,
      orderId: orderNumber,
      cancelUrl: `${siteUrl}/payment-cancelled.html?order=${encodeURIComponent(orderNumber)}&key=${publicToken}`,
      redirectUrl: `${siteUrl}/payment-success.html?order=${encodeURIComponent(orderNumber)}&key=${publicToken}`,
      source: 'custom',
      webhooks: true
    });

    const { data: updatedOrder, error: updateError } = await supabase
      .from('orders')
      .update({
        safepay_token: token,
        status: 'payment_pending',
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
      .select()
      .single();

    if (updateError) throw updateError;

    await notifyNewOrder(updatedOrder);
    return response(200, {
      ok: true,
      order: updatedOrder,
      redirect_url: redirectUrl
    });
  } catch (error) {
    console.error(error);
    return response(500, { error: error.message || 'Unable to place order.' });
  }
};
