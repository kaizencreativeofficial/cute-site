const { createClient } = require('@supabase/supabase-js');
const { Safepay } = require('@sfpy/node-sdk');
const { sendPaymentConfirmedEmail, sendSellerOrderEmail, sendSellerSms } = require('./notifications');

function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}

function nested(obj, paths) {
  for (const path of paths) {
    let value = obj;
    for (const key of path.split('.')) value = value && value[key];
    if (value) return value;
  }
  return null;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return response(405, { error: 'Method not allowed.' });

  try {
    const safepay = new Safepay({
      environment: process.env.SAFEPAY_ENVIRONMENT || 'sandbox',
      apiKey: process.env.SAFEPAY_API_KEY,
      v1Secret: process.env.SAFEPAY_V1_SECRET,
      webhookSecret: process.env.SAFEPAY_WEBHOOK_SECRET
    });

    // Adapter for the official SDK's request verification helper.
    const requestLike = {
      headers: event.headers || {},
      body: event.body,
      rawBody: event.body
    };

    const valid = await safepay.verify.webhook(requestLike);
    if (!valid) return response(401, { error: 'Invalid webhook signature.' });

    const payload = JSON.parse(event.body || '{}');
    const orderNumber = nested(payload, [
      'order_id',
      'orderId',
      'data.order_id',
      'data.orderId',
      'notification.order_id',
      'notification.orderId',
      'payload.order_id',
      'payload.orderId'
    ]);

    if (!orderNumber) {
      console.error('Verified webhook without recognizable order id:', payload);
      return response(400, { error: 'Order reference was not found.' });
    }

    const eventType = String(nested(payload, [
      'type',
      'event',
      'event_type',
      'data.type',
      'notification.type'
    ]) || '').toLowerCase();

    const paid = /paid|success|captured|completed/.test(eventType) ||
      String(nested(payload, [
        'status',
        'data.status',
        'notification.status'
      ]) || '').toLowerCase().match(/paid|success|captured|completed/);

    const failed = /failed|cancel|declin|void/.test(eventType) ||
      String(nested(payload, [
        'status',
        'data.status',
        'notification.status'
      ]) || '').toLowerCase().match(/failed|cancel|declin|void/);

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );

    const updates = {
      webhook_payload: payload,
      updated_at: new Date().toISOString()
    };

    if (paid) {
      updates.payment_status = 'paid';
      updates.status = 'confirmed';
      updates.paid_at = new Date().toISOString();
    } else if (failed) {
      updates.payment_status = 'failed';
      updates.status = 'payment_failed';
    }

    const { data: updatedOrder, error } = await supabase
      .from('orders')
      .update(updates)
      .eq('order_number', orderNumber)
      .select()
      .single();

    if (error) throw error;

    if (paid && updatedOrder) {
      const notifications = await Promise.allSettled([
        sendPaymentConfirmedEmail(updatedOrder),
        sendSellerOrderEmail(updatedOrder),
        sendSellerSms(updatedOrder)
      ]);
      notifications.forEach(result => {
        if (result.status === 'rejected') console.error('Payment notification error:', result.reason);
      });
    }

    return response(200, { received: true });
  } catch (error) {
    console.error(error);
    return response(500, { error: error.message || 'Webhook processing failed.' });
  }
};
