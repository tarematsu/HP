import { collectStationMain, decodeStationMain, finalizeStationProbe } from './official-news-probe.js';

async function runStage(env, cfg, now, dependencies, fallback) {
  const action = dependencies.action || fallback;
  return action(env, cfg, now);
}

export async function runOfficialNewsMainOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, collectStationMain);
}

export async function runOfficialNewsDecodeOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, decodeStationMain);
}

export async function runOfficialNewsFinalizeOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, finalizeStationProbe);
}

