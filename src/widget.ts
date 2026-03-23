export function buildWidgetHtml(
  siteId: string,
  theme: "map" | "globe",
  variant: "full" | "compact"
): string {
  const compact = variant === "compact";

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TrafficMeter Widget</title>
  <style>
    :root {
      --bg: #f4f7fb;
      --map-bg-base: #d2d7e0;
      --map-bg-soft: #e2e7ee;
      --panel: #ffffff;
      --text: #0f172a;
      --muted: #5b6473;
      --primary: #0ea5a4;
      --primary-soft: #ccfbf1;
      --danger: #dc2626;
      --border: #dbe3ef;
      --radius-lg: 12px;
      --space-1: 4px;
      --space-2: 8px;
      --space-3: 12px;
      --space-4: 16px;
      --space-5: 24px;
      --compact-size: 220px;
    }

    * { box-sizing: border-box; }

    html,
    body {
      width: 100%;
      height: 100%;
    }

    body {
      margin: 0;
      padding: ${compact ? "0" : "var(--space-4)"};
      min-width: ${compact ? "0" : "280px"};
      font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: ${compact ? "transparent" : "radial-gradient(circle at top right, #e8fbf8 0%, var(--bg) 36%, #eef4fb 100%)"};
      color: var(--text);
      overflow: ${compact ? "hidden" : "auto"};
    }

    .wrap {
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--panel);
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
      padding: ${compact ? "12px" : "var(--space-4)"};
      animation: fade-in 0.2s ease-out;
    }

    .wrap.compact-only {
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      padding: 0;
      margin: 0;
      width: var(--compact-size);
      height: var(--compact-size);
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      margin-bottom: ${compact ? "8px" : "var(--space-3)"};
    }

    .title {
      margin: 0;
      font-size: ${compact ? "13px" : "16px"};
      font-weight: 600;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 8px;
      border-radius: 999px;
      background: var(--primary-soft);
      color: #115e59;
      font-size: 11px;
      font-weight: 600;
    }

    .meta {
      color: var(--muted);
      font-size: 11px;
      margin-bottom: ${compact ? "8px" : "var(--space-4)"};
    }

    .cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      margin-bottom: var(--space-4);
    }

    .card {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: var(--space-3);
      background: linear-gradient(180deg, #ffffff 0%, #fbfdff 100%);
    }

    .card h3 {
      margin: 0;
      font-size: 12px;
      color: var(--muted);
      font-weight: 500;
    }

    .value {
      margin-top: var(--space-2);
      font-size: 28px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .viz-wrap {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: var(--space-3);
      margin-bottom: var(--space-4);
      min-height: 280px;
      background: linear-gradient(180deg, #ffffff 0%, #f9fcff 100%);
    }

    .section-title {
      margin: 0 0 var(--space-2);
      font-size: 13px;
      color: var(--muted);
      font-weight: 600;
    }

    .hint {
      margin-top: 6px;
      font-size: 12px;
      color: var(--muted);
    }

    #world-map,
    #globe-view {
      width: 100%;
      height: 320px;
      border-radius: 10px;
      overflow: hidden;
      position: relative;
      border: 1px solid #d3e4f6;
    }

    #world-map {
      background: linear-gradient(180deg, var(--map-bg-soft) 0%, var(--map-bg-base) 100%);
    }

    #world-map svg {
      width: 100%;
      height: 100%;
      display: block;
    }

    #globe-view {
      background: radial-gradient(circle at 50% 40%, #e6ebf2 0%, var(--map-bg-soft) 58%, var(--map-bg-base) 100%);
    }

    .viz.hidden {
      display: none;
    }

    .list {
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
    }

    .row {
      display: grid;
      grid-template-columns: 120px 130px 180px 1fr;
      gap: var(--space-3);
      padding: var(--space-2) var(--space-3);
      border-top: 1px solid var(--border);
      font-size: 12px;
    }

    .row:first-child { border-top: 0; }

    .time,
    .url,
    .ip,
    .geo {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .time,
    .ip,
    .geo {
      color: var(--muted);
    }

    .error {
      color: var(--danger);
      font-size: 13px;
      margin-top: var(--space-2);
    }

    .compact-layout {
      position: relative;
      width: var(--compact-size);
      height: var(--compact-size);
    }

    .compact-globe {
      width: 100%;
      height: 100%;
      border-radius: 12px;
      border: 1px solid #d3e4f6;
      overflow: hidden;
      background: radial-gradient(circle at 50% 40%, #e6ebf2 0%, var(--map-bg-soft) 58%, var(--map-bg-base) 100%);
    }

    .compact-overlay {
      position: absolute;
      right: 8px;
      bottom: 8px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 4px 6px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.78);
      border: 1px solid rgba(209, 230, 249, 0.95);
      backdrop-filter: blur(2px);
      text-align: left;
    }

    .compact-stat {
      font-size: 9px;
      color: #4a5568;
      line-height: 1.15;
      letter-spacing: 0.04em;
      font-variant-numeric: tabular-nums;
    }

    .compact-stat b {
      font-size: 10px;
      color: var(--text);
      font-variant-numeric: tabular-nums;
      margin-left: 4px;
      font-weight: 700;
    }

    @keyframes fade-in {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (max-width: 560px) {
      :root {
        --compact-size: min(78vw, 220px);
      }
    }

    @media (max-width: 480px) {
      .cards { grid-template-columns: 1fr; }
      .row { grid-template-columns: 1fr; }
      .header { align-items: flex-start; flex-direction: column; }
    }
  </style>
</head>
<body>
  <div class="wrap ${compact ? "compact-only" : ""}">
    ${compact
      ? ""
      : `<div class="header">
           <h1 class="title">TrafficMeter 访问统计</h1>
           <span class="badge">${theme === "globe" ? "3D Globe" : "2D Map"}</span>
         </div>
         <div class="meta">Site ID: ${siteId}</div>`}

    ${compact
      ? `<div class="compact-layout">
            <div id="compact-globe" class="compact-globe"></div>
            <div class="compact-overlay">
              <div class="compact-stat">PV <b id="pv-compact">0</b></div>
              <div class="compact-stat">UV <b id="uv-compact">0</b></div>
            </div>
         </div>
         <div id="error" class="error"></div>`
      : `<div class="cards">
            <div class="card">
              <h3>总 PV</h3>
              <div id="pv" class="value">0</div>
            </div>
            <div class="card">
              <h3>总 UV</h3>
              <div id="uv" class="value">0</div>
            </div>
          </div>

          <div class="viz-wrap">
            <h2 class="section-title">${theme === "globe" ? "全球访问地球" : "全球访问地图"}</h2>
            <div id="world-map" class="viz ${theme === "map" ? "" : "hidden"}"></div>
            <div id="globe-view" class="viz ${theme === "globe" ? "" : "hidden"}"></div>
            <div class="hint">${theme === "globe" ? "globe.gl 亮色主题，支持点位与飞线；位置来自 IP 解析。" : "2D 采用真实经纬度纹理底图，气泡按 IP 解析后的经纬度投影。"}</div>
          </div>

          <h2 class="section-title">最近访问</h2>
          <div id="recent" class="list"></div>
          <div id="error" class="error"></div>`}
  </div>

  <script>
    const THEME = ${JSON.stringify(theme)};
    const VARIANT = ${JSON.stringify(variant)};
    const LOCAL_GLOBE_SCRIPT = '/demo/assets/vendor/globe.gl.min.js';
    const EARTH_IMAGE_URL = '/demo/assets/vendor/earth-blue-marble.jpg';
    const CDN_GLOBE_SCRIPT = 'https://unpkg.com/globe.gl@2.45.1/dist/globe.gl.min.js';
    const COMPACT_GLOBE_VIEW = {
      lat: 18,
      lng: 10,
      altitude: 2.3
    };

    function lonLatToXY(lon, lat, width, height) {
      const x = ((lon + 180) / 360) * width;
      const y = ((90 - lat) / 180) * height;
      return { x, y };
    }

    function buildMap(geoPoints) {
      const host = document.getElementById('world-map');
      if (!host) return;

      const width = 960;
      const height = 480;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', '世界访问分布地图');

      const ocean = document.createElementNS(ns, 'rect');
      ocean.setAttribute('x', '0');
      ocean.setAttribute('y', '0');
      ocean.setAttribute('width', String(width));
      ocean.setAttribute('height', String(height));
      ocean.setAttribute('fill', '#d2d7e0');
      svg.appendChild(ocean);

      const worldImage = document.createElementNS(ns, 'image');
      worldImage.setAttribute('href', EARTH_IMAGE_URL);
      worldImage.setAttribute('x', '0');
      worldImage.setAttribute('y', '0');
      worldImage.setAttribute('width', String(width));
      worldImage.setAttribute('height', String(height));
      worldImage.setAttribute('opacity', '0.9');
      svg.appendChild(worldImage);

      const pointLayer = document.createElementNS(ns, 'g');
      (geoPoints || []).forEach((point) => {
        if (typeof point.lng !== 'number' || typeof point.lat !== 'number') return;

        const pos = lonLatToXY(point.lng, point.lat, width, height);
        const pulse = document.createElementNS(ns, 'circle');
        pulse.setAttribute('cx', String(pos.x));
        pulse.setAttribute('cy', String(pos.y));
        pulse.setAttribute('r', String(Math.max(8, Math.min(30, 8 + point.count * 1.8))));
        pulse.setAttribute('fill', '#14b8a6');
        pulse.setAttribute('opacity', '0.2');

        const bubble = document.createElementNS(ns, 'circle');
        bubble.setAttribute('cx', String(pos.x));
        bubble.setAttribute('cy', String(pos.y));
        bubble.setAttribute('r', String(Math.max(4, Math.min(16, 4 + point.count * 1.2))));
        bubble.setAttribute('fill', '#14b8a6');
        bubble.setAttribute('stroke', '#0d9488');
        bubble.setAttribute('stroke-width', '1.4');

        const title = document.createElementNS(ns, 'title');
        title.textContent = point.label + ': ' + point.count + ' 次访问';
        bubble.appendChild(title);

        const label = document.createElementNS(ns, 'text');
        label.setAttribute('x', String(pos.x + 8));
        label.setAttribute('y', String(pos.y - 8));
        label.setAttribute('font-size', '11');
        label.setAttribute('fill', '#0f172a');
        label.textContent = point.label;

        pointLayer.appendChild(pulse);
        pointLayer.appendChild(bubble);
        pointLayer.appendChild(label);
      });
      svg.appendChild(pointLayer);

      host.innerHTML = '';
      host.appendChild(svg);
    }

    function loadGlobeAssets() {
      return new Promise((resolve, reject) => {
        if (window.Globe) {
          resolve(window.Globe);
          return;
        }

        function injectScript(src, onSuccess, onError) {
          const script = document.createElement('script');
          script.src = src;
          script.async = true;
          script.onload = onSuccess;
          script.onerror = onError;
          document.head.appendChild(script);
        }

        injectScript(
          LOCAL_GLOBE_SCRIPT,
          function() {
            if (window.Globe) {
              resolve(window.Globe);
              return;
            }
            reject(new Error('local globe.gl loaded without Globe global'));
          },
          function() {
            injectScript(
              CDN_GLOBE_SCRIPT,
              function() {
                if (window.Globe) resolve(window.Globe);
                else reject(new Error('globe.gl loaded without Globe global'));
              },
              function() {
                reject(new Error('globe.gl failed to load'));
              }
            );
          }
        );
      });
    }

    async function buildGlobe(geoPoints, hostId) {
      const host = document.getElementById(hostId);
      if (!host) return;
      host.innerHTML = '';
      const isCompact = VARIANT === 'compact';
      const hostWidth = host.clientWidth || 220;
      const hostHeight = host.clientHeight || 220;

      const GlobeFactory = await loadGlobeAssets();
      const globe = new GlobeFactory(host)
        .width(hostWidth)
        .height(hostHeight)
        .globeImageUrl(EARTH_IMAGE_URL)
        .backgroundColor('#d2d7e0')
        .backgroundImageUrl(null)
        .showAtmosphere(true)
        .atmosphereColor('#8ab8d6')
        .atmosphereAltitude(0.13)
        .pointsData(geoPoints || [])
        .pointLat('lat')
        .pointLng('lng')
        .pointAltitude((point) => Math.max(0.08, Math.min(0.32, point.count * 0.06)))
        .pointRadius((point) => Math.max(0.35, Math.min(0.9, 0.3 + point.count * 0.05)))
        .pointColor(() => '#14b8a6')
        .pointLabel((point) => point.label + ': ' + point.count + ' 次访问')
        .arcsData(isCompact ? [] : (geoPoints || []).map((point) => ({
          startLat: 0,
          startLng: 105,
          endLat: point.lat,
          endLng: point.lng,
          label: point.label,
          count: point.count
        })))
        .arcStartLat('startLat')
        .arcStartLng('startLng')
        .arcEndLat('endLat')
        .arcEndLng('endLng')
        .arcColor(() => ['#22d3ee', '#14b8a6'])
        .arcDashLength(0.35)
        .arcDashGap(1.2)
        .arcDashAnimateTime(1800)
        .arcStroke(0.7)
        .arcLabel((arc) => arc.label + ': ' + arc.count + ' 次访问');

      globe.pointOfView(
        isCompact
          ? COMPACT_GLOBE_VIEW
          : { lat: 22, lng: 20, altitude: 2.1 },
        isCompact ? 0 : 600
      );
    }

    function fillRecent(data) {
      const recent = document.getElementById('recent');
      if (!recent) return;
      recent.innerHTML = '';
      data.recent.forEach((item) => {
        const row = document.createElement('div');
        row.className = 'row';
        const time = document.createElement('div');
        time.className = 'time';
        time.textContent = item.serverTs;
        const ip = document.createElement('div');
        ip.className = 'ip';
        ip.textContent = item.ip || '-';
        const geo = document.createElement('div');
        geo.className = 'geo';
        const geoParts = [item.geoCountry, item.geoRegion, item.geoCity].filter(Boolean);
        geo.textContent = geoParts.length ? geoParts.join(' / ') : 'Geo: Unknown';
        const url = document.createElement('div');
        url.className = 'url';
        url.textContent = item.url;
        row.appendChild(time);
        row.appendChild(ip);
        row.appendChild(geo);
        row.appendChild(url);
        recent.appendChild(row);
      });
    }

    async function load() {
      try {
        const response = await fetch('/api/sites/${siteId}/stats?days=7');
        if (!response.ok) throw new Error('无法加载统计数据');
        const data = await response.json();

        if (VARIANT === 'compact') {
          document.getElementById('pv-compact').textContent = String(data.overview.pv);
          document.getElementById('uv-compact').textContent = String(data.overview.uv);
          await buildGlobe(data.geoPoints || [], 'compact-globe');
          return;
        }

        document.getElementById('pv').textContent = String(data.overview.pv);
        document.getElementById('uv').textContent = String(data.overview.uv);
        fillRecent(data);

        if (THEME === 'globe') {
          await buildGlobe(data.geoPoints || [], 'globe-view');
        } else {
          buildMap(data.geoPoints || []);
        }
      } catch (error) {
        document.getElementById('error').textContent = error.message || '未知错误';
      }
    }

    load();
  </script>
</body>
</html>`;
}
