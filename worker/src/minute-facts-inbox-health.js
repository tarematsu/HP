import { minuteFactInboxStats } from './minute-facts-inbox.js';

export async function minuteFactInboxHealth(env) {
  return minuteFactInboxStats(env);
}
