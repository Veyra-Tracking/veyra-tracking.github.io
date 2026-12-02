
const Weather = (() => {
  const $ = id => document.getElementById(id);
  let currentPoint = { lat: 33.544, lon: -84.233 };

  async function getJSON(url) {
    const response = await fetch(url, {
      headers: { "Accept": "application/geo+json" }
    });
    if (!response.ok) throw new Error(`Weather service error (${response.status})`);
    return response.json();
  }

  async function forecast(lat, lon) {
    currentPoint = { lat, lon };
    $("weatherInfo").textContent = "Loading forecast…";

    try {
      const point = await getJSON(
        `https://api.weather.gov/points/${lat},${lon}`
      );
      const forecastUrl = point.properties.forecast;
      const result = await getJSON(forecastUrl);
      const periods = result.properties.periods.slice(0, 4);

      $("weatherInfo").innerHTML = periods.map(period => `
        <div class="alert-item">
          <strong>${period.name}</strong>
          ${period.temperature}°${period.temperatureUnit}
          · ${period.shortForecast}
          <br><span class="muted">
            Wind: ${period.windSpeed} ${period.windDirection}
            · Rain chance: ${period.probabilityOfPrecipitation?.value ?? "N/A"}%
          </span>
        </div>
      `).join("");
    } catch (error) {
      $("weatherInfo").textContent =
        "Forecast unavailable for this location. NWS forecasts cover the United States.";
    }
  }

  async function alerts(lat, lon) {
    $("alertList").textContent = "Checking active alerts…";
    try {
      const data = await getJSON(
        `https://api.weather.gov/alerts/active?point=${lat},${lon}`
      );
      const features = data.features || [];

      if (!features.length) {
        $("alertList").textContent = "No active NWS alerts for this point.";
        return;
      }

      $("alertList").innerHTML = features.map(item => {
        const p = item.properties;
        return `
          <div class="alert-item">
            <strong>${p.event || "Weather alert"}</strong>
            ${p.headline || p.description?.slice(0, 180) || ""}
            <br><span class="muted">
              Severity: ${p.severity || "Not specified"}
            </span>
          </div>`;
      }).join("");
    } catch {
      $("alertList").textContent = "Could not retrieve NWS alerts.";
    }
  }

  async function searchPlace(query, map) {
    if (!query.trim()) return;
    $("mapStatus").textContent = "Searching…";

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
      const response = await fetch(url, {
        headers: { "Accept": "application/json" }
      });
      const results = await response.json();

      if (!results.length) {
        $("mapStatus").textContent = "Place not found";
        return;
      }

      const place = results[0];
      const lat = Number(place.lat);
      const lon = Number(place.lon);
      map.setView([lat, lon], 9);
      forecast(lat, lon);
      alerts(lat, lon);
      $("mapStatus").textContent = place.display_name;
    } catch {
      $("mapStatus").textContent = "Place search failed";
    }
  }

  function init(map) {
    $("searchBtn").addEventListener("click", () =>
      searchPlace($("searchInput").value, map)
    );

    $("searchInput").addEventListener("keydown", e => {
      if (e.key === "Enter") searchPlace(e.target.value, map);
    });

    $("alertsBtn").addEventListener("click", () =>
      alerts(currentPoint.lat, currentPoint.lon)
    );

    forecast(currentPoint.lat, currentPoint.lon);
    alerts(currentPoint.lat, currentPoint.lon);

    return {
      update: (lat, lon) => {
        forecast(lat, lon);
        alerts(lat, lon);
      }
    };
  }

  return { init };
})();
