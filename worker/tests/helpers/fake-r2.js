// Shared in-memory R2 bucket fake for worker tests.
//
// Seed forms, matching the per-file fakes this replaced:
// - no argument: empty bucket
// - Map: used as-is; values are raw strings
// - array of [key, value] entries: string values are stored raw,
//   other values are JSON.stringify'd
// - plain object: each value is JSON.stringify'd, as the object-seed
//   fakes did, so seed values are payloads, not raw strings
// - string: single-value bucket; get() returns it for any key until
//   a put() replaces it
//
// values/options/metadata are Maps of raw strings, put options, and
// customMetadata. gets/puts record keys in order, so counts are their
// lengths; getCount/putCount/reads expose those lengths directly and
// deletes counts delete() calls.
export class FakeR2 {
  constructor(seed) {
    this.values = new Map();
    this.value = null;
    if (seed instanceof Map) {
      this.values = seed;
    } else if (Array.isArray(seed)) {
      this.values = new Map(seed.map(([key, value]) => [
        key,
        typeof value === 'string' ? value : JSON.stringify(value),
      ]));
    } else if (typeof seed === 'string') {
      this.value = seed;
    } else if (seed) {
      this.values = new Map(Object.entries(seed)
        .map(([key, value]) => [key, JSON.stringify(value)]));
    }
    this.options = new Map();
    this.metadata = new Map();
    this.gets = [];
    this.puts = [];
    this.deletes = 0;
  }

  get getCount() { return this.gets.length; }

  get putCount() { return this.puts.length; }

  get reads() { return this.gets.length; }

  async get(key) {
    this.gets.push(key);
    const raw = this.values.has(key) ? this.values.get(key) : this.value;
    if (raw == null) return null;
    return {
      body: raw,
      customMetadata: this.options.get(key)?.customMetadata || {},
      writeHttpMetadata() {},
      async json() { return JSON.parse(raw); },
      async text() { return raw; },
    };
  }

  async put(key, value, options = {}) {
    const raw = String(value);
    this.puts.push(key);
    this.values.set(key, raw);
    this.options.set(key, options);
    this.metadata.set(key, options.customMetadata || {});
    if (this.value != null) this.value = raw;
  }

  async delete(key) {
    this.deletes += 1;
    this.values.delete(key);
    this.options.delete(key);
    this.metadata.delete(key);
  }

  json(key) {
    return JSON.parse(this.values.get(key));
  }
}
