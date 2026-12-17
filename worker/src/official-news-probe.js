import { createSoloStationProbe } from './solo-station-collector.js';

const probe = createSoloStationProbe({
  label: 'Sakurazaka',
  mainTable: 'sh_sakurazaka46jp_main',
  announcementsTable: 'sh_official_news_announcements',
  probesTable: 'sh_official_news_station_probes',
  authStateDefault: 'sakurazaka46jp',
  sessionError: 'Stationhead worker session unavailable',
  probeEvent: 'official_news_broadcast_probe',
});

export const OFFICIAL_PROBE_CONTEXT_SQL = probe.contextSql;
export const OFFICIAL_BUDDIES_STATION_SQL = probe.buddiesSql;
export const DECODE_STATION_MAIN_SQL = probe.decodeSql;
export const loadOfficialSession = probe.loadSession;
export const loadOfficialProbeContext = probe.loadContext;
export const collectStationMain = probe.collect;
export const decodeStationMain = probe.decode;
export const finalizeStationProbe = probe.finalize;
