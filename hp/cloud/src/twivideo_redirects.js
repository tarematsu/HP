export async function resolveTwivideoApiRedirects(apiUrls, fetchImpl = fetch) {
  const resolved = new Set();
  for (const rawUrl of [...new Set(apiUrls)].slice(0, 80)) {
    let apiUrl;
    try {
      apiUrl = new URL(rawUrl);
      if (apiUrl.protocol !== 'https:' ||
          !['twivideo.net', 'www.twivideo.net'].includes(apiUrl.hostname.toLowerCase()) ||
          apiUrl.pathname !== '/api/video.php' ||
          !/^[A-Za-z0-9_-]{4,}$/.test(apiUrl.searchParams.get('id') || '')) continue;
    } catch {
      continue;
    }
    try {
      const response = await fetchImpl(apiUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: { accept: '*/*', range: 'bytes=0-0' },
      });
      try { await response.body?.cancel(); } catch {}
      const finalUrl = new URL(response.url || apiUrl.toString());
      if (finalUrl.protocol === 'https:' && finalUrl.hostname.toLowerCase() === 'video.twimg.com') {
        finalUrl.hash = '';
        resolved.add(finalUrl.toString());
      }
    } catch (error) {
      console.warn('twivideo-api-redirect-resolution-failed', {
        apiUrl: apiUrl.toString(),
        error: String(error?.message || error).slice(0, 180),
      });
    }
  }
  return [...resolved];
}
