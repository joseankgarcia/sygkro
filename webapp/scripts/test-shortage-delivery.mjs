// Explicit opt-in LIVE test: sends to ALL eligible manager/admin Supabase users.
// Never included in npm test. Requires an active administrator access token.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const token = process.env.SYGKRO_ADMIN_ACCESS_TOKEN;
const testId = process.argv[2] ?? randomUUID();
if (!url.startsWith('https://') || !token) throw new Error('Set SUPABASE_URL and SYGKRO_ADMIN_ACCESS_TOKEN. No mail was sent.');
if (!/^[0-9a-f-]{36}$/i.test(testId)) throw new Error('Optional argument must be the stable test UUID from a previous run.');
async function invoke(body) {
  const response = await fetch(`${url}/functions/v1/send-bird-email`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error ?? 'request failed'}`);
  return data;
}
console.log(`LIVE test notification: ${testId}. Reuse this UUID if interrupted; do not generate a new send.`);
await invoke({ action: 'test', test_id: testId });
const before = await invoke({ action: 'status', notification_id: testId });
await invoke({ action: 'test', test_id: testId });
const after = await invoke({ action: 'status', notification_id: testId });
assert.equal(after.notification_id, before.notification_id);
assert.equal(after.recipient_count, before.recipient_count, 'A repeated test ID must not expand its snapshotted audience');
if (after.recipient_count === 0) throw new Error('No active manager/admin with a verified, unbanned Auth email was eligible. No mail was sent.');
for (const sent of before.notifications.filter(n => n.send_attempts > 0)) {
  const again = after.notifications.find(n => n.notification_id === sent.notification_id);
  assert.equal(again.send_attempts, sent.send_attempts, 'An already attempted recipient must not receive a fresh send');
  assert.equal(again.provider_message_id, sent.provider_message_id);
}
console.log('Duplicate prevention passed for repeated invocations with the same test UUID.');
for (let attempt = 0; attempt < 96; attempt++) {
  await invoke({ action: 'process', notification_id: testId });
  const current = await invoke({ action: 'status', notification_id: testId });
  if (current.status === 'delivered') {
    assert.ok(current.delivery?.delivered_count > 0);
    console.log(`Delivery confirmed by Bird for all ${current.recipient_count} manager/admin recipients: ${current.provider_message_ids.join(', ')}`);
    process.exit(0);
  }
  const pending = current.notifications.some(n => ['pending', 'processing', 'accepted'].includes(n.status));
  if (!pending && current.status !== 'delivered') throw new Error(`Not all recipients delivered: ${current.status}. Inspect per-recipient notification states.`);
  await setTimeout(5000);
}
throw new Error(`Delivery is still unconfirmed. Inspect notification ${testId}; do not create a new send.`);
