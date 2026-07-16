const { createClient } = require('@supabase/supabase-js');

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

exports.handler = async (event) => {
  const password = event.headers['x-admin-password'];
  if (!password || password !== process.env.ADMIN_PASSWORD) {
    return json(401, { error: 'Unauthorized.' });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } }
  );

  if (event.httpMethod === 'GET') {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return json(500, { error: error.message });
    return json(200, { orders: data });
  }

  if (event.httpMethod === 'PATCH') {
    const body = JSON.parse(event.body || '{}');
    const allowed = ['pending','confirmed','preparing','shipped','delivered','cancelled'];
    if (!body.id || !allowed.includes(body.status)) {
      return json(400, { error: 'Invalid update.' });
    }
    const { data, error } = await supabase
      .from('orders')
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq('id', body.id)
      .select()
      .single();
    if (error) return json(500, { error: error.message });
    return json(200, { order: data });
  }

  return json(405, { error: 'Method not allowed.' });
};
