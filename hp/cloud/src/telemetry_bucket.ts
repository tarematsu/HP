export interface TelemetrySample {
  sequence: number;
  observedAt: number;
  co2?: number;
  temperature?: number;
  humidity?: number;
  temperatureCorrected?: number;
  humidityCorrected?: number;
}
