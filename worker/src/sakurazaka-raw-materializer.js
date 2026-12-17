import { createSoloRawMaterializer } from './solo-station-collector.js';

export const materializeSakurazakaRawMinute = createSoloRawMaterializer({
  label: 'Sakurazaka',
  sourceScope: 'sakurazaka46jp_solo',
  defaultHandle: 'sakurazaka46jp',
  collectorId: 'sh-sakurazaka46jp-raw',
  mainTable: 'sh_sakurazaka46jp_main',
  logEvent: 'sakurazaka_raw_materialized',
  sessionOpenError: 'raw-derived session open returned no session ID',
  trackMetadataTable: 'sh_sakurazaka46jp_track_metadata',
});
