import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { removeAllPlaidItemsForUser } from './plaid/_remove-items.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const getRawBody = (req) =>
  new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });

// Subscription states that mean the user is back on Free for good. Not
// 'past_due' — Stripe is still retrying the card then, and removing their
// bank links would force them to reconnect every bank once payment succeeds.
const ENDED_STATUSES = new Set(['canceled', 'unpaid', 'incomplete_expired']);

const getPeriodEnd = (subscription) => {
  const fromItem = subscription.items?.data?.[0]?.current_period_end;
  const fromTop = subscription.current_period_end;
  const timestamp = fromItem ?? fromTop;
  return timestamp ? new Date(timestamp * 1000).toISOString() : null;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const sig = req.headers['stripe-signature'];
  let event;

  try {
    const rawBody = await getRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const subscription = await stripe.subscriptions.retrieve(session.subscription);

    await supabase.from('subscriptions').upsert({
      user_id: session.client_reference_id,
      stripe_customer_id: session.customer,
      stripe_subscription_id: session.subscription,
      status: subscription.status,
      price_id: subscription.items.data[0].price.id,
      current_period_end: getPeriodEnd(subscription),
    }, { onConflict: 'user_id' });
  }

  if (
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    const subscription = event.data.object;

    // Use UPDATE not upsert — only touch rows that already exist
    await supabase.from('subscriptions')
      .update({
        status: subscription.status,
        current_period_end: getPeriodEnd(subscription),
      })
      .eq('stripe_subscription_id', subscription.id);

    // Back on Free → stop paying Plaid for their bank connections. Failures
    // are logged, not returned: a non-200 makes Stripe resend the event, and
    // the daily cleanup job (api/plaid/cleanup.js) retries anything left over.
    if (event.type === 'customer.subscription.deleted' || ENDED_STATUSES.has(subscription.status)) {
      try {
        const { data: row } = await supabase.from('subscriptions')
          .select('user_id')
          .eq('stripe_subscription_id', subscription.id)
          .maybeSingle();
        if (row?.user_id) await removeAllPlaidItemsForUser(supabase, row.user_id);
      } catch (err) {
        console.error('stripe webhook: Plaid cleanup failed:', err.message);
      }
    }
  }

  res.json({ received: true });
}
