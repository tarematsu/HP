export function resolveTwivideoApiRedirectEntries(
  apiUrls: string[],
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): Promise<Array<{ apiUrl: string; mediaUrl: string }>>;

export function resolveTwivideoApiRedirects(
  apiUrls: string[],
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): Promise<string[]>;
