export function buildSdkScript(
  baseUrl: string,
  siteId: string,
  theme: "map" | "globe",
  variant: "full" | "compact"
): string {
  return `(function(){
  var SITE_ID = ${JSON.stringify(siteId)};
  var BASE = ${JSON.stringify(baseUrl)};
  var THEME = ${JSON.stringify(theme)};
  var VARIANT = ${JSON.stringify(variant)};

  function safe(value, fallback) {
    return (value === undefined || value === null || value === '') ? fallback : value;
  }

  function trackPageView() {
    var payload = {
      siteId: SITE_ID,
      url: safe(window.location && window.location.href, ''),
      referrer: safe(document && document.referrer, ''),
      title: safe(document && document.title, ''),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      screen: (window.screen ? window.screen.width + 'x' + window.screen.height : ''),
      language: navigator.language || '',
      clientTs: new Date().toISOString()
    };

    fetch(BASE + '/api/track/pageview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
      mode: 'cors'
    }).catch(function() {});
  }

  function mountWidget() {
    var host = document.currentScript && document.currentScript.parentElement
      ? document.currentScript.parentElement
      : document.body;

    var container = document.createElement('div');
    if (VARIANT === 'compact') {
      container.style.width = '220px';
      container.style.height = '220px';
      container.style.maxWidth = '220px';
      container.style.maxHeight = '220px';
      container.style.overflow = 'hidden';
    } else {
      container.style.width = '100%';
      container.style.maxWidth = '760px';
      container.style.minHeight = '420px';
    }

    var iframe = document.createElement('iframe');
    iframe.src = BASE + '/widget/' + encodeURIComponent(SITE_ID) + '?theme=' + encodeURIComponent(THEME) + '&variant=' + encodeURIComponent(VARIANT);
    iframe.style.width = VARIANT === 'compact' ? '220px' : '100%';
    iframe.style.height = VARIANT === 'compact' ? '220px' : '420px';
    iframe.style.border = '0';
    iframe.scrolling = 'no';
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';

    container.appendChild(iframe);
    host.appendChild(container);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      trackPageView();
      mountWidget();
    });
  } else {
    trackPageView();
    mountWidget();
  }
})();`;
}
