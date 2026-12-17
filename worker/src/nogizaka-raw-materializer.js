import { createSoloRawMaterializer } from './solo-station-collector.js';

export const materializeNogizakaRawMinute = createSoloRawMaterializer({
  label: 'Nogizaka',
  sourceScope: 'nogizaka46smej_solo',
  defaultHandle: 'nogizaka46smej',
  collectorId: 'sh-nogizaka46smej-raw',
  mainTable: 'sh_nogizaka46smej_main',
  logEvent: 'nogizaka_raw_materialized',
  sessionOpenError: 'Nogizaka raw-derived session open returned no session ID',
  pruneRawHistory: true,
  canonicalizeQueue: 'nogizaka',
  claimBiteCountChanges: true,
});
