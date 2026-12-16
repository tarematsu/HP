export function resolveTwivideoApiRedirects(
  apiUrls: string[],
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): Promise<string[]>;
