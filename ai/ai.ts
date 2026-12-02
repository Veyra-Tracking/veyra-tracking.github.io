
export {};

type ChatRole = "user" | "assistant";

interface ChatMessage {
  role: ChatRole;
  content: string;
}

interface RadarMap {
  getContainer(): HTMLElement;
  getCenter(): { lat: number; lng: number };
  getZoom(): number;
}

declare global {
  interface Window {
    veyraMap?: RadarMap;
    html2canvas?: (
      element: HTMLElement,
      options?: Record<string, unknown>
    ) => Promise<HTMLCanvasElement>;
  }
}

const messages = document.querySelector<HTMLDivElement>(
  "#eevee-messages"
);

const form = document.querySelector<HTMLFormElement>(
  "#eevee-form"
);

const input = document.querySelector<HTMLTextAreaElement>(
  "#eevee-input"
);

const upload = document.querySelector<HTMLInputElement>(
  "#eevee-upload"
);

const liveButton = document.querySelector<HTMLButtonElement>(
  "#eevee-live"
);

const eeveeStatus = document.querySelector<HTMLSpanElement>(
  "#eevee-status"
);

// EEVEE's conversation history
const eeveeHistory: ChatMessage[] = [];

function addMessage(role: ChatRole, text: string) {
  if (!messages) return;

  const bubble = document.createElement("div");
  bubble.className = `eevee-message ${role}`;

  const name = document.createElement("strong");
  name.textContent = role === "assistant" ? "EEVEE" : "YOU";

  const content = document.createElement("p");
  content.textContent = text;

  bubble.append(name, content);
  messages.appendChild(bubble);
  messages.scrollTop = messages.scrollHeight;
}

function setStatus(text: string) {
  if (eeveeStatus) {
    eeveeStatus.textContent = text;
  }
}

function getRadarContext(): string {
  const map = window.veyraMap;

  if (!map) {
    return "The live radar map is not connected.";
  }

  const center = map.getCenter();

  const frameTime =
    document.querySelector("#frameTime")?.textContent?.trim() ??
    "Unknown";

  const mapStatus =
    document.querySelector("#mapStatus")?.textContent?.trim() ??
    "Unknown";

  const coordinates =
    document.querySelector("#coordinates")?.textContent?.trim() ??
    "Unknown";

  return `
Current VEYRA radar information:
Map center: ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}
Zoom: ${map.getZoom()}
Radar frame: ${frameTime}
Map status: ${mapStatus}
Displayed coordinates: ${coordinates}

Do not assume the radar timestamp is current without checking it.
`;
}

async function sendToEevee(
  text: string,
  imageDataUrl?: string
) {
  if (!text.trim() && !imageDataUrl) return;

  const userText = text.trim() || "Analyze this weather image.";

  addMessage(
    "user",
    imageDataUrl ? `${userText} [Image attached]` : userText
  );

  eeveeHistory.push({
    role: "user",
    content: userText
  });

  setStatus("EEVEE is thinking...");

  try {
    const API_URL = window.location.hostname === "localhost"
  ? "http://localhost:3000"
  : "https://veyra-eevee.minecraftmobileexplorer.workers.dev";

  const response = await fetch(`${API_URL}/api/eevee`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: userText,
        imageDataUrl,
        radarContext: getRadarContext(),
        history: eeveeHistory.slice(-10)
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "EEVEE could not respond.");
    }

    const answer = String(
      data.answer || "I couldn't generate a response."
    );

    eeveeHistory.push({
      role: "assistant",
      content: answer
    });

    addMessage("assistant", answer);
    setStatus("Ready");

  } catch (error) {
    console.error("EEVEE:", error);

    addMessage(
      "assistant",
      "I couldn't connect. Check that the VEYRA server is running and your Groq API key is configured."
    );

    setStatus("Connection error");
  }
}

// Normal chat
form?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!input) return;

  const text = input.value.trim();

  if (!text) return;

  input.value = "";

  await sendToEevee(text);
});

// Screenshot uploads
upload?.addEventListener("change", async () => {
  const file = upload.files?.[0];

  if (!file) return;

  const allowedTypes = [
    "image/png",
    "image/jpeg",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    addMessage(
      "assistant",
      "Please upload a PNG, JPG, or WebP image."
    );

    upload.value = "";
    return;
  }

  if (file.size > 6 * 1024 * 1024) {
    addMessage(
      "assistant",
      "That image is too large. Please use an image under 6 MB."
    );

    upload.value = "";
    return;
  }

  const reader = new FileReader();

  reader.onload = async () => {
    const imageDataUrl = String(reader.result);

    await sendToEevee(
      "Analyze this weather screenshot. Explain visible patterns, the legend, and timestamp if readable. Clearly state any uncertainty.",
      imageDataUrl
    );

    upload.value = "";
  };

  reader.onerror = () => {
    addMessage("assistant", "I couldn't read that image.");
    upload.value = "";
  };

  reader.readAsDataURL(file);
});

// Live radar screenshot
liveButton?.addEventListener("click", async () => {
  const map = window.veyraMap;

  if (!map) {
    addMessage(
      "assistant",
      "The live radar map hasn't been connected yet."
    );
    return;
  }

  if (!window.html2canvas) {
    addMessage(
      "assistant",
      "The screenshot library hasn't loaded. Refresh VEYRA and try again."
    );
    return;
  }

  setStatus("Capturing radar...");

  try {
    const canvas = await window.html2canvas(
      map.getContainer(),
      {
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#101827",
        scale: 1,
        logging: false
      }
    );

    const imageDataUrl = canvas.toDataURL(
      "image/jpeg",
      0.85
    );

    await sendToEevee(
      "Analyze the current VEYRA radar screenshot. Describe visible precipitation patterns. Do not claim storm movement from a single frame.",
      imageDataUrl
    );

  } catch (error) {
    console.error("Radar capture:", error);

    addMessage(
      "assistant",
      "I couldn't capture the radar map. External map tiles may block screenshots. Try uploading a screenshot instead."
    );

    setStatus("Capture failed");
  }
});

addMessage(
  "assistant",
  "Hey! I'm EEVEE, VEYRA's weather assistant. Ask me about weather, upload a radar screenshot, or let me analyze the live radar."
);

setStatus("Ready");
