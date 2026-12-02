
const Radar = (() => {
  let map;
  let layer;
  let frames = [];
  let current = 0;
  let timer = null;

  const $ = id => document.getElementById(id);

  function showTime() {
    const frame = frames[current];
    if (!frame) return;
    $("frameTime").textContent =
      new Date(frame.time * 1000).toLocaleTimeString([], {
        hour: "2-digit", minute: "2-digit"
      });
    $("frameCount").textContent = `${current + 1} / ${frames.length}`;
    $("timeline").value = current;
  }

  function displayFrame(index) {
    if (!frames.length) return;
    current = Math.max(0, Math.min(index, frames.length - 1));
    const frame = frames[current];
    const tileUrl =
      `https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_0.png`;

    if (layer) map.removeLayer(layer);
    layer = L.tileLayer(tileUrl, {
      opacity: Number($("radarOpacity").value) / 100,
      maxZoom: 7,
      attribution: "Weather data © RainViewer"
    }).addTo(map);

    showTime();
  }

  async function load() {
    $("mapStatus").textContent = "Loading radar frames…";
    try {
      const response = await fetch(
        "https://api.rainviewer.com/public/weather-maps.json",
        { cache: "no-store" }
      );
      if (!response.ok) throw new Error("Radar feed unavailable");
      const data = await response.json();
      frames = data.radar?.past || [];

      if (!frames.length) throw new Error("No past radar frames returned");

      $("timeline").max = frames.length - 1;
      $("timeline").min = 0;
      displayFrame(frames.length - 1);
      $("mapStatus").textContent = "Historical radar loaded";
    } catch (error) {
      $("mapStatus").textContent = error.message;
      $("frameTime").textContent = "Radar unavailable";
    }
  }

  function init(mapInstance) {
    map = mapInstance;

    $("timeline").addEventListener("input", e => {
      displayFrame(Number(e.target.value));
    });

    $("radarOpacity").addEventListener("input", e => {
      if (layer) layer.setOpacity(Number(e.target.value) / 100);
    });

    $("refreshBtn").addEventListener("click", load);

    $("radarToggle").addEventListener("change", e => {
      if (!layer) return;
      if (e.target.checked) layer.addTo(map);
      else map.removeLayer(layer);
    });

    $("playBtn").addEventListener("click", () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
        $("playBtn").textContent = "PLAY";
        return;
      }

      if (!frames.length) return;

      if (current >= frames.length - 1) displayFrame(0);
      $("playBtn").textContent = "PAUSE";

      timer = setInterval(() => {
        if (current >= frames.length - 1) {
          clearInterval(timer);
          timer = null;
          $("playBtn").textContent = "PLAY";
          return;
        }
        displayFrame(current + 1);
      }, Number($("speedSelect").value));
    });

    $("speedSelect").addEventListener("change", () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
      $("playBtn").click();
    });

    load();
  }

  return { init, refresh: load };
})();
