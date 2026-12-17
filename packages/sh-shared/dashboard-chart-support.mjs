const MINUTE_MS = 60_000;
const FIVE_MINUTE_MS = 5 * MINUTE_MS;

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function fiveMinuteBucket(value) {
  const timestamp = finite(value);
  return timestamp == null ? null : Math.floor(timestamp / FIVE_MINUTE_MS) * FIVE_MINUTE_MS;
}

export function directFiveMinuteStreamHistory(rows) {
  const byBucket = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const bucket = fiveMinuteBucket(row?.observed_at);
    const streamCount = finite(row?.current_stream_count);
    if (bucket == null || streamCount == null) continue;
    byBucket.set(bucket, { bucket, streamCount });
  }
  const points = [...byBucket.values()].sort((left, right) => left.bucket - right.bucket);
  const output = [];
  for (let index = 3; index < points.length; index += 1) {
    const window = points.slice(index - 3, index + 1);
    let totalDelta = 0;
    let valid = true;
    for (let offset = 1; offset < window.length; offset += 1) {
      const previous = window[offset - 1];
      const current = window[offset];
      if (current.bucket - previous.bucket !== FIVE_MINUTE_MS) {
        valid = false;
        break;
      }
      const delta = current.streamCount - previous.streamCount;
      if (!Number.isFinite(delta) || delta < 0) {
        valid = false;
        break;
      }
      totalDelta += delta;
    }
    if (!valid) continue;
    output.push({
      observed_at: window.at(-1).bucket,
      stream_delta: totalDelta / 3,
      sample_count: 3,
    });
  }
  return output;
}

