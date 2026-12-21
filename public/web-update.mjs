// A Render release changes web assets, not the installed APK.
export const validWebRevision = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
export function nextWebUrl({current,next,href,safe,guest=false}) {
  if (!safe || !validWebRevision(current) || !validWebRevision(next) || current===next) return null;
  try {
    const url=new URL(href);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.hash || url.searchParams.get('web')===next) return null;
    url.searchParams.set('web',next);
    if (guest) url.searchParams.set('demo','1');
    return url.href;
  } catch { return null; }
}
