
const map = L.map('map', {
  zoomControl: true
}).setView([33.75, -84.39], 6);

L.tileLayer(
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  {
    maxZoom: 19,
    attribution: '© OpenStreetMap'
  }
).addTo(map);

const $ = id => document.getElementById(id);

let radarLayer = null;
let satelliteLayer = null;
let alertLayer = null;

let radarFrames = [];
let frameIndex = 0;
let timer = null;

let radarEnabled = true;
let satelliteEnabled = false;
let alertsEnabled = false;

let pathMode = false;
let pathPoints = [];
let pathLine = null;
let pathMarkers = [];

const status = $('mapStatus');

/* MAP COORDINATES */

map.on('mousemove', e => {
  $('coordinates').textContent =
    `LAT ${e.latlng.lat.toFixed(3)} · LON ${e.latlng.lng.toFixed(3)}`;
});

/* RADAR */

async function loadRadar() {
  $('frameTime').textContent = 'Updating radar...';

  try {
    const response = await fetch(
      'https://api.rainviewer.com/public/weather-maps.json'
    );

    if (!response.ok) {
      throw new Error('Radar feed unavailable');
    }

    const data = await response.json();

    radarFrames = [
      ...(data.radar?.past || []),
      ...(data.radar?.nowcast || [])
    ];

    if (!radarFrames.length) {
      throw new Error('No radar frames returned');
    }

    $('timeline').max = radarFrames.length - 1;

    $('frameCount').textContent =
      `${radarFrames.length} AVAILABLE FRAMES`;

    frameIndex = Math.max(
      0,
      radarFrames.length -
      (data.radar?.nowcast?.length
        ? data.radar.nowcast.length + 1
        : 1)
    );

    showRadarFrame(frameIndex);

  } catch (error) {
    $('frameTime').textContent = 'Radar feed unavailable';
    console.warn(error);
  }
}

function showRadarFrame(index) {
  if (!radarFrames.length) return;

  frameIndex = Math.max(
    0,
    Math.min(index, radarFrames.length - 1)
  );

  const frame = radarFrames[frameIndex];

  if (radarLayer) {
    map.removeLayer(radarLayer);
  }

  radarLayer = L.tileLayer(
    `https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_1.png`,
    {
      opacity: 0.68,
      zIndex: 300,
      attribution: 'RainViewer'
    }
  );

  if (radarEnabled) {
    radarLayer.addTo(map);
  }

  $('timeline').value = frameIndex;

  $('frameTime').textContent =
    new Date(frame.time * 1000).toLocaleString();
}

$('timeline').addEventListener('input', e => {
  showRadarFrame(Number(e.target.value));
});

/* RADAR PLAYBACK */

function stopPlayback() {
  if (timer) clearInterval(timer);

  timer = null;
  $('playBtn').textContent = '▶';
}

$('playBtn').addEventListener('click', () => {
  if (timer) {
    stopPlayback();
    return;
  }

  if (!radarFrames.length) return;

  $('playBtn').textContent = 'Ⅱ';

  timer = setInterval(() => {
    showRadarFrame((frameIndex + 1) % radarFrames.length);
  }, Number($('speedSelect').value));
});

$('speedSelect').addEventListener('change', () => {
  if (timer) {
    stopPlayback();
    $('playBtn').click();
  }
});

$('refreshBtn').addEventListener('click', loadRadar);

/* LAYER CONTROLS */

function setLayer(name, enabled) {

  if (name === 'radar') {
    radarEnabled = enabled;

    if (radarLayer) {
      enabled
        ? radarLayer.addTo(map)
        : map.removeLayer(radarLayer);
    }

    status.textContent = enabled ? 'RADAR VIEW' : 'MAP VIEW';
  }

  if (name === 'satellite') {
    satelliteEnabled = enabled;

    if (enabled) {
      const date = new Date().toISOString().slice(0, 10);

      if (!satelliteLayer) {
        satelliteLayer = L.tileLayer(
          `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
          {
            opacity: 0.78,
            zIndex: 250,
            attribution: 'NASA GIBS'
          }
        );
      }

      satelliteLayer.addTo(map);

    } else if (satelliteLayer) {
      map.removeLayer(satelliteLayer);
    }

    status.textContent = enabled
      ? 'SATELLITE VIEW'
      : (radarEnabled ? 'RADAR VIEW' : 'MAP VIEW');
  }

  if (name === 'alerts') {
    alertsEnabled = enabled;

    if (enabled) {
      loadAlerts();
    } else {
      if (alertLayer) map.removeLayer(alertLayer);

      $('alertList').innerHTML =
        '<p class="muted">Turn on Active alerts to load alerts near the map.</p>';
    }
  }
}

document.querySelectorAll('.layer-btn').forEach(button => {

  button.addEventListener('click', () => {

    const layer = button.dataset.layer;
    const enabled = !button.classList.contains('active');

    button.classList.toggle('active', enabled);

    button.querySelector('.toggle')
      .classList.toggle('on', enabled);

    setLayer(layer, enabled);
  });

});

/* NWS ACTIVE ALERTS */

async function loadAlerts() {

  const center = map.getCenter();

  const url =
    `https://api.weather.gov/alerts/active?point=${center.lat.toFixed(4)},${center.lng.toFixed(4)}`;

  $('alertList').innerHTML =
    '<p class="muted">Checking alerts near map center...</p>';

  try {

    const response = await fetch(url, {
      headers: {
        Accept: 'application/geo+json'
      }
    });

    if (!response.ok) {
      throw new Error('NWS alerts unavailable');
    }

    const data = await response.json();

    if (alertLayer) {
      map.removeLayer(alertLayer);
    }

    const features = data.features || [];

    alertLayer = L.geoJSON(features, {

      style: {
        color: '#ff9b45',
        weight: 2,
        fillColor: '#ff9b45',
        fillOpacity: 0.12
      },

      onEachFeature: (feature, layer) => {
        layer.bindPopup(
          `<b>${escapeHtml(feature.properties.event || 'Weather alert')}</b><br>
          ${escapeHtml(feature.properties.headline || '')}`
        );
      }

    });

    if (alertsEnabled) {
      alertLayer.addTo(map);
    }

    $('alertList').innerHTML = features.length
      ? features.slice(0, 8).map(feature => `
          <div class="alert-card">
            <b>${escapeHtml(feature.properties.event || 'Weather alert')}</b>
            <small>${escapeHtml(feature.properties.areaDesc || 'Area not specified')}</small>
          </div>
        `).join('')
      : '<p class="muted">No active NWS alerts found near the map center.</p>';

  } catch (error) {

    $('alertList').innerHTML =
      '<p class="muted">Could not retrieve alerts. NWS data is available for the United States only.</p>';

  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

map.on('moveend', () => {
  if (alertsEnabled) loadAlerts();
});

/* LOCATION SEARCH */

async function searchPlace() {

  const query = $('searchInput').value.trim();

  if (!query) return;

  $('searchBtn').textContent = '...';

  try {

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      {
        headers: {
          'Accept-Language': 'en'
        }
      }
    );

    const data = await response.json();

    if (!data.length) {
      throw new Error('Place not found');
    }

    const latitude = Number(data[0].lat);
    const longitude = Number(data[0].lon);

    map.setView([latitude, longitude], 10);

    L.popup()
      .setLatLng([latitude, longitude])
      .setContent(escapeHtml(data[0].display_name))
      .openOn(map);

  } catch (error) {

    alert('Could not find that place. Try a nearby city or a more specific search.');

  } finally {

    $('searchBtn').textContent = '⌕';

  }
}

$('searchBtn').addEventListener('click', searchPlace);

$('searchInput').addEventListener('keydown', event => {
  if (event.key === 'Enter') searchPlace();
});

/* SPC OUTLOOKS */

$('spcBtn').addEventListener('click', () => {
  window.open(
    'https://www.spc.noaa.gov/products/outlook/',
    '_blank',
    'noopener'
  );
});

/* DISTANCE MEASUREMENT */

$('pathBtn').addEventListener('click', () => {

  pathMode = !pathMode;
  pathPoints = [];

  if (pathLine) map.removeLayer(pathLine);

  pathMarkers.forEach(marker => map.removeLayer(marker));
  pathMarkers = [];

  $('pathBtn').style.background =
    pathMode ? '#1a3b60' : 'transparent';

  $('pathInfo').classList.toggle('hidden', !pathMode);

  $('pathInfo').textContent = pathMode
    ? 'Click two points on the map to measure a straight-line route. This is a distance tool, not a storm forecast.'
    : '';

});

map.on('click', event => {

  if (!pathMode) return;

  pathPoints.push(event.latlng);

  pathMarkers.push(
    L.marker(event.latlng).addTo(map)
  );

  if (pathPoints.length === 2) {

    pathLine = L.polyline(pathPoints, {
      color: '#5bb6ff',
      weight: 3,
      dashArray: '7 7'
    }).addTo(map);

    const km = map.distance(
      pathPoints[0],
      pathPoints[1]
    ) / 1000;

    const miles = km * 0.621371;

    $('pathInfo').textContent =
      `Straight-line distance: ${miles.toFixed(1)} mi (${km.toFixed(1)} km). This measurement does not predict storm movement.`;

    pathMode = false;

    $('pathBtn').style.background = 'transparent';
  }

});

/* MY LOCATION */

$('locateBtn').addEventListener('click', () => {

  if (!navigator.geolocation) {
    alert('Location is not available in this browser.');
    return;
  }

  navigator.geolocation.getCurrentPosition(

    position => {

      map.setView(
        [
          position.coords.latitude,
          position.coords.longitude
        ],
        9
      );

    },

    () => {
      alert('Could not access your location. Check browser location permissions.');
    }

  );

});

/* FULLSCREEN */

$('fullscreenBtn').addEventListener('click', () => {

  const element = document.querySelector('.map-panel');

  if (!document.fullscreenElement) {
    element.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }

});

/* START */

loadRadar();

setInterval(loadRadar, 5 * 60 * 1000);
