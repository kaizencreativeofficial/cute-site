const { createClient } = require('@supabase/supabase-js');

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed.' }) };
  }

  const order = event.queryStringParameters?.order;
  const key = event.queryStringParameters?.key;
  if (!order || !key) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing order details.' }) };
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } }
  );

  const { data, error } = await supabase
    .from('orders')
    .select('order_number,status,payment_status,total,payment_method,created_at')
    .eq('order_number', order)
    .eq('public_token', key)
    .maybeSingle();

  if (error) return { statusCode: 500, headers, body: JSON.stringify({ error: error.message }) };
  if (!data) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Order not found.' }) };

  return { statusCode: 200, headers, body: JSON.stringify({ order: data }) };
};
