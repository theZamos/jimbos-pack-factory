// Counts visits with Cloudflare Web Analytics, on the live site only. Copies and test servers leave it out.
// Nothing else depends on this, so the site works the same when an ad blocker stops it.
(() => {
  const TOKEN = '5ec06befe00f42c1aa303b4757b2f84a';
  if (!TOKEN || location.hostname !== 'jimbospackfactory.com') return;
  const s = document.createElement('script');
  s.type = 'module'; s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.dataset.cfBeacon = JSON.stringify({ token: TOKEN });
  document.body.append(s);
})();
