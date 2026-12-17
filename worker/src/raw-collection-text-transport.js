const HEADER_SEPARATOR = '\n';

export function decodeRawCollectionTextMessage(value) {
  if (typeof value !== 'string') return value;
  const separator = value.indexOf(HEADER_SEPARATOR);
  if (separator <= 0) throw new Error('invalid raw collection text transport');
  let header;
  try {
    header = JSON.parse(value.slice(0, separator));
  } catch (error) {
    throw new Error(`invalid raw collection transport header: ${error?.message || error}`);
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new Error('invalid raw collection transport header');
  }
  return {
    ...header,
    body: value.slice(separator + HEADER_SEPARATOR.length),
  };
}

