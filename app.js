
const map = L.map("map", {
  zoomControl: true
}).setView([33.544, -84.233], 7);

const baseMap = L.tileLayer(
  "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors"
  }
).addTo(map);

const satelliteLayer = L.tileLayer.wms(
  "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
  {
    layers: "GOES-East_ABI_GeoColor",
    format: "image/jpeg",
    transparent: false,
    version: "1.3.0",
    tileSize: 256,
    attribution: "NASA GIBS"
  }
);

const alertLayer = L.geoJSON(null, {
  style: feature => {
    const severity = feature.properties?.severity;
    return {
      color: severity === "Extreme" ? "#ff3333" :
             severity === "Severe" ? "#ff8b32" : "#e9c84a",
      weight: 2,
      fillOpacity: 0.12
    };
  },
  onEachFeature: (feature, layer) => {
    const p = feature.properties || {};
    layer.bindPopup(
      `<strong>${p.event || "Weather alert"}</strong><br>${p.headline || ""}`
    );
  }
}).addTo(map);

const radarToggle = document.getElementById("radarToggle");
const satelliteToggle = document.getElementById("satelliteToggle");
const alertsToggle = document.getElementById("alertsToggle");

Radar.init(map);
const weather = Weather.init(map);

let toolMode = null;
let marks = [];
let trackPoints = [];
let toolLine = null;
let measureLine = null;

function setTool(mode) {
  toolMode = toolMode === mode ? null : mode;
  document.getElementById("measureBtn").textContent =
    toolMode === "measure" ? "CANCEL MEASURE" : "MEASURE";
  document.getElementById("trackBtn").textContent =
    toolMode === "track" ? "CANCEL TRACK" : "TRACK POINTS";

  document.getElementById("toolInfo").textContent =
    toolMode === "measure"
      ? "Click two map points to measure straight-line distance."
      : toolMode === "track"
      ? "Click map locations in order to draw a manually plotted track."
      : "Choose a tool, then click locations on the map.";
}

function clearMarks() {
  marks.forEach(mark => map.removeLayer(mark));
  marks = [];
  trackPoints = [];

  if (toolLine) map.removeLayer(toolLine);
  if (measureLine) map.removeLayer(measureLine);

  toolLine = null;
  measureLine = null;
  document.getElementById("toolInfo").textContent = "Map marks cleared.";
}

function distanceMiles(a, b) {
  return map.distance(a, b) / 1609.344;
}

map.on("click", event => {
  const { lat, lng } = event.latlng;

  document.getElementById("coordinates").textContent =
    `LAT ${lat.toFixed(3)} / LON ${lng.toFixed(3)}`;

  weather.update(lat, lng);

  if (toolMode === "measure") {
    marks.push(L.marker(event.latlng).addTo(map));
    if (marks.length === 2) {
      const miles = distanceMiles(marks[0].getLatLng(), marks[1].getLatLng());
      measureLine = L.polyline(
        [marks[0].getLatLng(), marks[1].getLatLng()],
        { color: "#38a7ff", weight: 3, dashArray: "7 6" }
      ).addTo(map);

      document.getElementById("toolInfo").textContent =
        `Straight-line distance: ${miles.toFixed(2)} miles. This is a map measurement, not a storm forecast.`;
      setTool(null);
    }
  } else if (toolMode === "track") {
    const marker = L.circleMarker(event.latlng, {
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: "#38a7ff",
      fillOpacity: 1
    }).addTo(map);

    marker.bindPopup(`Track point ${trackPoints.length + 1}`);
    marks.push(marker);
    trackPoints.push(event.latlng);

    if (toolLine) map.removeLayer(toolLine);
    if (trackPoints.length > 1) {
      toolLine = L.polyline(trackPoints, {
        color: "#38a7ff",
        weight: 3,
        dashArray: "8 6"
      }).addTo(map);
    }

    const total = trackPoints.slice(1).reduce(
      (sum, point, index) =>
        sum + distanceMiles(trackPoints[index], point), 0
    );

    document.getElementById("toolInfo").textContent =
      `${trackPoints.length} manually selected points · ${total.toFixed(2)} miles along the plotted line. No automatic storm detection or movement speed is calculated.`;
  }
});

document.getElementById("measureBtn").addEventListener("click", () => {
  setTool("measure");
  marks.forEach(mark => map.removeLayer(mark));
  marks = [];
  if (measureLine) map.removeLayer(measureLine);
  measureLine = null;
});

document.getElementById("trackBtn").addEventListener("click", () => {
  setTool("track");
  marks.forEach(mark => map.removeLayer(mark));
  marks = [];
  trackPoints = [];
  if (toolLine) map.removeLayer(toolLine);
  toolLine = null;
});

document.getElementById("clearBtn").addEventListener("click", clearMarks);

satelliteToggle.addEventListener("change", event => {
  if (event.target.checked) satelliteLayer.addTo(map);
  else map.removeLayer(satelliteLayer);
});

alertsToggle.addEventListener("change", event => {
  if (event.target.checked) alertLayer.addTo(map);
  else map.removeLayer(alertLayer);
});

async function loadMapAlerts() {
  try {
    const center = map.getCenter();
    const response = await fetch(
      `https://api.weather.gov/alerts/active?point=${center.lat},${center.lng}`,
      { headers: { "Accept": "application/geo+json" } }
    );
    if (!response.ok) throw new Error("Alert request failed");
    const data = await response.json();
    alertLayer.clearLayers();
    alertLayer.addData(data);
  } catch (error) {
    console.warn("Could not load alert polygons:", error);
  }
}

document.getElementById("alertsBtn").addEventListener("click", loadMapAlerts);
map.on("moveend", loadMapAlerts);
loadMapAlerts();

document.getElementById("locateBtn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    document.getElementById("mapStatus").textContent =
      "Location is not available in this browser.";
    return;
  }

  navigator.geolocation.getCurrentPosition(
    position => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      map.setView([lat, lon], 10);
      weather.update(lat, lon);
    },
    () => {
      document.getElementById("mapStatus").textContent =
        "Location permission was not granted.";
    }
  );
});

document.getElementById("fullscreenBtn").addEventListener("click", () => {
  const target = document.querySelector(".map-area");
  if (!document.fullscreenElement) target.requestFullscreen?.();
  else document.exitFullscreen?.();
});

document.getElementById("spcBtn").addEventListener("click", () => {
  window.open("https://www.spc.noaa.gov/", "_blank", "noopener");
});

document.getElementById("systemStatus").textContent = "SYSTEM READY";
