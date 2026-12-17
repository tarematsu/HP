// Historical import compatibility only. The canonical producer contract is
// music-service-read-model.js and publishes independent music-service models.
export {
  MUSIC_SERVICE_READ_MODEL_SERVICES as REGIONAL_MUSIC_READ_MODEL_SERVICES,
  loadMusicServicesReadModel as loadRegionalMusicReadModel,
  musicServicesReadModelPayload as regionalMusicReadModelPayload,
  publishMusicServiceReadModels as publishRegionalMusicReadModels,
  publishMusicServiceReadModel as publishRegionalMusicServiceReadModel,
  publishAllMusicServiceReadModels as publishRegionalMusicReadModel,
  qqJapanChartReadModel,
  qqAnimeChartReadModel,
} from './music-service-read-model.js';
