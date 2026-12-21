export const AMAZON_SCAN_MESSAGE_TYPE = 'amazon-daily-50k';
// 50,000 ranks at 3 pages x 20 tracks per slice need ~830 chained
// slices; cron-triggered continues (chain 0) can also fork a chain, so
// the cap keeps generous headroom without allowing an unbounded loop.
export const AMAZON_SCAN_MAX_CHAIN = 1200;
// The full Top500 restart check costs 25 chart pages, far more than a
// scan slice, so queue slices never run it: every tenth slice (cron
// continues are chain 0, ~600 ranks between chained checks) runs a
// one-page Top20 signature check instead. The full check still runs at
// scan start, and a Top20 check without a baseline signature falls back
// to it once to establish the baseline.
export const AMAZON_SCAN_TOP500_CHECK_EVERY = 10;

export async function enqueueAmazonMusicScan(env, scheduledTime, start = false, chain = 0) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error('Amazon scan Queue binding is missing');
  await env.MUSIC_PLAYLIST_QUEUE.send({ message_type: AMAZON_SCAN_MESSAGE_TYPE, message_version: 1, scheduled_time: scheduledTime, start, chain }, { contentType: 'json' });
  return { queued: true };
}

export async function consumeAmazonMusicScans(batch, env, runScan) {
  const remaining = [];
  for (const entry of batch.messages || []) {
    const message = entry.body;
    if (message?.message_type !== AMAZON_SCAN_MESSAGE_TYPE) { remaining.push(entry); continue; }
    const chain = Number.isSafeInteger(message.chain) ? message.chain : 0;
    if (message.message_version !== 1 || !Number.isSafeInteger(message.scheduled_time) || message.scheduled_time <= 0 || typeof message.start !== 'boolean' || chain < 0 || chain > AMAZON_SCAN_MAX_CHAIN) {
      entry.ack?.();
      continue;
    }
    try {
      const result = await runScan(env, message.scheduled_time, {
        start: message.start,
        chain,
        checkMode: chain % AMAZON_SCAN_TOP500_CHECK_EVERY === 0 ? 'top20' : 'none',
      });
      // Each invocation scans a bounded page count to stay within Worker
      // subrequest/CPU limits; chain the next slice until the scan completes.
      if (result && !result.skipped && result.complete === false && chain < AMAZON_SCAN_MAX_CHAIN) {
        await enqueueAmazonMusicScan(env, message.scheduled_time + 1000, false, chain + 1);
      }
      entry.ack?.();
    } catch (error) {
      console.error(JSON.stringify({ event: 'amazon_scan_queue_failed', scheduled_time: message.scheduled_time, error: String(error.message || error).slice(0, 500) }));
      entry.retry?.();
    }
  }
  return remaining;
}
