
import express from "express";
import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load environment variables from the ai folder
dotenv.config({
  path: path.resolve(__dirname, "..", ".env")
});

const app = express();
const PORT = process.env.PORT || 3000;

// Serve the main VEYRA dashboard from the parent folder
app.use(express.static(path.resolve(__dirname, "..")));
app.use(express.json({ limit: "10mb" }));

// Connect to Groq
const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1"
});

const EEVEE_INSTRUCTIONS = `
You are EEVEE, the weather intelligence assistant for VEYRA TRACKING.

Your personality:
- Friendly, calm, and knowledgeable.
- Explain weather in understandable language.
- Be concise but informative.

Your abilities:
- Interpret uploaded radar screenshots.
- Analyze captured VEYRA radar maps.
- Explain precipitation, radar colors, legends, and timestamps.
- Explain weather alerts and observations supplied to you.

Weather accuracy rules:
- Never invent weather observations or alerts.
- Never claim a storm is moving based on one radar image.
- Distinguish observations from estimates.
- State when an image is unclear or missing a legend.
- Never present yourself as an official warning service.
`;

app.post("/api/eevee", async (req, res) => {
  try {
    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({
        error: "Missing GROQ_API_KEY in server configuration."
      });
    }

    const {
      message,
      imageDataUrl,
      radarContext,
      history
    } = req.body ?? {};

    if (
      typeof message !== "string" ||
      message.trim().length === 0 ||
      message.length > 4000
    ) {
      return res.status(400).json({
        error: "Invalid message."
      });
    }

    // Validate uploaded image
    if (imageDataUrl !== undefined) {
      const validImage =
        typeof imageDataUrl === "string" &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl);

      if (!validImage || imageDataUrl.length > 8_500_000) {
        return res.status(400).json({
          error: "Invalid or oversized image."
        });
      }
    }

    // Keep only valid recent conversation messages
    const safeHistory = Array.isArray(history)
      ? history
          .filter(item =>
            item &&
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
          )
          .slice(-10)
          .map(item => ({
            role: item.role,
            content: item.content.slice(0, 4000)
          }))
      : [];

    const messages = [
      {
        role: "system",
        content: EEVEE_INSTRUCTIONS
      },
      ...safeHistory
    ];

    // Find the latest user message
    let lastUserIndex = -1;

    for (let i = messages.length - 1; i >= 1; i--) {
      if (messages[i].role === "user") {
        lastUserIndex = i;
        break;
      }
    }

    if (lastUserIndex === -1) {
      return res.status(400).json({
        error: "No user message found."
      });
    }

    // Add radar context
    const radarInfo =
      typeof radarContext === "string"
        ? radarContext.slice(0, 3000)
        : "No radar context available.";

    const latestText = messages[lastUserIndex].content;

    const content = [
      {
        type: "text",
        text: `${latestText}\n\nRadar context:\n${radarInfo}`
      }
    ];

    // Attach image if supplied
    if (imageDataUrl) {
      content.push({
        type: "image_url",
        image_url: {
          url: imageDataUrl
        }
      });
    }

    messages[lastUserIndex].content = content;

    // Send request to Groq
    const completion = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL || "SET_YOUR_GROQ_MODEL",
      messages,
      temperature: 0.4,
      max_completion_tokens: 700
    });

    const answer =
      completion.choices[0]?.message?.content ||
      "I couldn't generate a response.";

    return res.json({ answer });

  } catch (error) {
    console.error("EEVEE error:", error);

    return res.status(500).json({
      error: "EEVEE couldn't connect to Groq. Please try again."
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`VEYRA + EEVEE running at http://localhost:${PORT}`);
});
