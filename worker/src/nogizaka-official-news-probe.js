import { createSoloStationProbe } from './solo-station-collector.js';

const probe = createSoloStationProbe({
  label: 'Nogizaka',
  mainTable: 'sh_nogizaka46smej_main',
  announcementsTable: 'sh_nogizaka_official_news_announcements',
  probesTable: 'sh_nogizaka_official_news_station_probes',
  authStateDefault: 'nogizaka46smej',
  sessionError: 'Nogizaka Stationhead worker session unavailable',
  probeEvent: 'nogizaka_official_news_broadcast_probe',
  indentedSql: true,
});

export const NOGIZAKA_DECODE_MAIN_SQL = probe.decodeSql;
export const collectNogizakaStationMain = probe.collect;
export const decodeNogizakaStationMain = probe.decode;
export const finalizeNogizakaStationProbe = probe.finalize;
