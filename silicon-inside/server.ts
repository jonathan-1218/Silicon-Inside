import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Google Gen AI
const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// Gemini physics explanation endpoint with caching & graceful fallback
const explanationCache = new Map<string, string>();

function getFallbackExplanation(
  component: string,
  operatingRegion: string,
  selectedRegion: string | null,
  depthLevel: string
): string {
  const compLower = component.toLowerCase();
  const isBJT = compLower.includes("bjt") || compLower.includes("bipolar");
  const isMOSFET = compLower.includes("mosfet");
  let baseText = "";

  if (isMOSFET) {
    if (operatingRegion === "Cutoff") {
      if (depthLevel === "School") {
        baseText = "Gate voltage (V_GS) is below threshold (V_th). No conductive electron channel forms beneath the gate oxide layer, keeping the transistor turned off.";
      } else if (depthLevel === "College") {
        baseText = "V_GS < V_th, so the electric field from the gate is insufficient to invert the P-substrate surface. Drain current remains in subthreshold leakage levels.";
      } else {
        baseText = "Surface potential psi_s is insufficient to achieve strong inversion. Carrier transport is dominated by weak diffusion in subthreshold conduction.";
      }
    } else if (operatingRegion === "Triode") {
      if (depthLevel === "School") {
        baseText = "Gate voltage forms an inverted n-type channel connecting Source and Drain. With low V_DS, the channel acts like a variable voltage-controlled resistor.";
      } else if (depthLevel === "College") {
        baseText = "V_GS >= V_th and V_DS < V_GS - V_th. A continuous conductive electron inversion layer spans between N+ Source and Drain, conducting linear ohmic current.";
      } else {
        baseText = "Linear channel charge density Q_n(x) = C_ox * (V_GS - V_th - V(x)) yields parabolic drift current equations with transconductance g_m = K_n * V_DS.";
      }
    } else {
      // Saturation
      if (depthLevel === "School") {
        baseText = "High drain voltage pinches off the conductive channel near the drain terminal. Drain current reaches a steady plateau independent of small V_DS changes.";
      } else if (depthLevel === "College") {
        baseText = "V_DS >= V_GS - V_th causes channel pinch-off at the drain end. Electrons are swept across the pinch-off depletion region by the strong electric field.";
      } else {
        baseText = "Pinch-off point x_p creates a high-field space-charge velocity saturation region. Channel length modulation lambda * V_DS accounts for finite output resistance.";
      }
    }
  } else if (isBJT) {
    if (operatingRegion === "Cutoff") {
      if (depthLevel === "School") {
        baseText = "Both junctions are reverse-biased, so charge carriers are not injected across the silicon lattice. The transistor acts like an open switch with virtually zero collector current.";
      } else if (depthLevel === "College") {
        baseText = "With base-emitter voltage below cutoff (~0.7V), both depletion regions widen, suppressing carrier drift and diffusion. Only a minuscule reverse saturation leakage current flows.";
      } else {
        baseText = "Quasi-Fermi levels across B-E and B-C junctions prevent carrier injection into the neutral base. Recombination dominates, keeping collector current at intrinsic leakage levels.";
      }
    } else if (operatingRegion === "Saturation") {
      if (depthLevel === "School") {
        baseText = "Both the base-emitter and base-collector junctions are forward-biased, flooding the silicon with electrons and holes. Collector current reaches maximum capacity, acting like a closed switch.";
      } else if (depthLevel === "College") {
        baseText = "Forward bias across both junctions causes minority carrier injection into base and collector regions. V_CE drops to ~0.2V saturation voltage, reducing effective current gain below hFE.";
      } else {
        baseText = "Excess minority carrier storage in the base collapses depletion potential barriers. Device operation is governed by overdrive recombination kinetics rather than field-assisted collection.";
      }
    } else {
      // Active
      if (depthLevel === "School") {
        baseText = "The base-emitter junction is forward-biased, injecting electrons from the emitter into the thin base. Most electrons cross into the collector, amplifying small base current into large collector current.";
      } else if (depthLevel === "College") {
        baseText = "Minority electron injection into the narrow neutral base creates a steep concentration gradient. High injection efficiency allows diffusion current to reach the reverse-biased B-C junction.";
      } else {
        baseText = "Diffusing minority carriers across the p-type base are swept by the high electric field of the reverse-biased B-C depletion layer, yielding high DC current gain (hFE).";
      }
    }
  } else {
    // Diode
    if (operatingRegion === "Forward Bias") {
      if (depthLevel === "School") {
        baseText = "The positive voltage pushes charge carriers toward the P-N junction, shrinking the depletion region barrier. Electric current flows easily across the silicon crystal.";
      } else if (depthLevel === "College") {
        baseText = "Applied forward voltage opposes the internal built-in potential, narrowing the space-charge region width. Diffusion current increases exponentially with applied voltage V_F.";
      } else {
        baseText = "Minority carrier injection across the reduced potential barrier dominates current flow, governed by thermal voltage V_T and the Shockley diode equation.";
      }
    } else if (operatingRegion === "Reverse Bias") {
      if (depthLevel === "School") {
        baseText = "The reverse voltage pulls charge carriers away from the junction, widening the depletion barrier. The diode blocks electric current, allowing only a microscopic leakage current.";
      } else if (depthLevel === "College") {
        baseText = "Applied reverse voltage reinforces the built-in field, expanding the depletion width. Thermally generated minority carriers produce a constant reverse saturation current I_S.";
      } else {
        baseText = "High junction electric field sweeps thermally generated electron-hole pairs across the depletion layer, while junction capacitance decreases with square root of total reverse voltage.";
      }
    } else if (operatingRegion === "Breakdown") {
      if (depthLevel === "School") {
        baseText = "High reverse voltage creates an intense electric field that pulls bound electrons free. Current spikes sharply, requiring current limiting to prevent thermal damage.";
      } else if (depthLevel === "College") {
        baseText = "Reverse voltage exceeds breakdown threshold, causing impact ionization or quantum zener tunneling across the depletion region.";
      } else {
        baseText = "Critical electric field strength (~300 kV/cm) triggers carrier multiplication in the space-charge layer, causing near-zero dynamic impedance.";
      }
    } else {
      // Zero Bias
      if (depthLevel === "School") {
        baseText = "Without applied voltage, charge carriers form a stable depletion region at the P-N boundary. Drift and diffusion forces balance each other perfectly.";
      } else if (depthLevel === "College") {
        baseText = "Built-in potential (~0.7V) creates an internal electric field that balances diffusion and drift currents, resulting in net zero current.";
      } else {
        baseText = "Fermi level remains flat throughout the crystal in thermodynamic equilibrium. Uncompensated donor and acceptor ions maintain the built-in potential barrier.";
      }
    }
  }

  // Add region-specific detail if selected
  if (selectedRegion) {
    if (selectedRegion.includes("Source")) {
      baseText += " Focus on Source: Heavily N+ doped region providing electron carriers to the channel.";
    } else if (selectedRegion.includes("Drain")) {
      baseText += " Focus on Drain: Heavily N+ doped region collecting electrons pulled across the inverted channel.";
    } else if (selectedRegion.includes("Oxide") || selectedRegion.includes("SiO2")) {
      baseText += " Focus on Gate Oxide: Thin silicon dioxide insulating layer creating high field effect capacitance without DC gate current.";
    } else if (selectedRegion.includes("Substrate")) {
      baseText += " Focus on P-Substrate: Bulk p-doped silicon crystal supporting inversion layer formation at its top surface.";
    } else if (selectedRegion.includes("Channel") || selectedRegion.includes("Inversion")) {
      baseText += " Focus on Inversion Channel: Thin layer of minority electrons attracted under the oxide when V_GS exceeds threshold V_th.";
    } else if (selectedRegion.includes("Emitter")) {
      baseText += " Focus on Emitter: Heavily N-doped region supplying primary electron carriers.";
    } else if (selectedRegion.includes("Base")) {
      baseText += " Focus on Base: Thin P-doped region controlling minority carrier diffusion.";
    } else if (selectedRegion.includes("Collector")) {
      baseText += " Focus on Collector: Moderately N-doped region collecting swept carriers.";
    } else if (selectedRegion.includes("Depletion") || selectedRegion.includes("Junction")) {
      baseText += " Focus on Junction: Space-charge layer where internal electric field governs carrier transport.";
    }
  }

  return baseText;
}

app.post("/api/explain", async (req, res) => {
  try {
    const { component, parameters, outputs, operatingRegion, selectedRegion, depthLevel } = req.body;

    // Build cache key based on quantized parameters
    const paramSummary = Object.entries(parameters || {})
      .map(([k, v]) => `${k}:${typeof v === "number" ? Math.round(v * 2) / 2 : v}`)
      .join(";");
    const cacheKey = `${component}_${operatingRegion}_${selectedRegion || "none"}_${depthLevel}_${paramSummary}`;

    if (explanationCache.has(cacheKey)) {
      return res.json({ explanation: explanationCache.get(cacheKey), cached: true });
    }

    const ai = getAiClient();
    if (!ai) {
      const fallback = getFallbackExplanation(component, operatingRegion, selectedRegion, depthLevel);
      return res.json({ explanation: fallback, fallback: true });
    }

    const depthAudience =
      depthLevel === "School"
        ? "high school physics students using simple intuitive analogies and clear concepts"
        : depthLevel === "College"
        ? "undergraduate electrical engineering students focusing on band diagrams, drift/diffusion currents, and carrier concentration"
        : "advanced semiconductor physics students focusing on precise quantum mechanical, quasi-Fermi level, and recombination dynamics";

    const prompt = `You are a semiconductor physics instructor for "Silicon Inside", an interactive 3D semiconductor explorer.
Device: ${component}
Target Level: ${depthLevel} (${depthAudience})
Focused Region: ${selectedRegion ? selectedRegion : "Entire Silicon Structure"}
Operating Region: ${operatingRegion}
Operating Parameters: ${JSON.stringify(parameters)}
Computed Physics Outputs: ${JSON.stringify(outputs)}

Task: Write 2 to 3 sentences explaining what is physically happening inside the silicon crystal lattice right now under these exact conditions (e.g., carrier movement, electric fields, potential barriers, depletion width, or recombination).
CRITICAL CONSTRAINTS:
1. Exactly 2-3 sentences.
2. Pitch explanation precisely for ${depthLevel} level.
3. Plain text strictly without ANY markdown formatting (no bolding, no asterisks, no bullet points, no headers).`;

    let responseText = "";
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
      });
      responseText = response.text || "";
    } catch (err: any) {
      const errMsg = String(err?.message || err);
      if (errMsg.includes("429") || errMsg.includes("quota") || errMsg.includes("RESOURCE_EXHAUSTED")) {
        console.log("[Physics Engine Fallback] Gemini API rate limit reached (429). Serving fallback explanation.");
      } else {
        console.warn("[Physics Engine Fallback] Gemini call failed:", errMsg.slice(0, 150));
      }
      responseText = getFallbackExplanation(component, operatingRegion, selectedRegion, depthLevel);
    }

    // Strip any lingering markdown formatting just in case
    const cleanText = responseText.replace(/[*_#`~]/g, "").trim();

    // Cache the result
    if (cleanText) {
      if (explanationCache.size > 100) {
        // Evict oldest entries
        const firstKey = explanationCache.keys().next().value;
        if (firstKey) explanationCache.delete(firstKey);
      }
      explanationCache.set(cacheKey, cleanText);
    }

    return res.json({ explanation: cleanText });
  } catch (error: any) {
    console.error("Error generating explanation, serving fallback:", error);
    const fallback = getFallbackExplanation(
      req.body?.component || "Semiconductor",
      req.body?.operatingRegion || "Active",
      req.body?.selectedRegion || null,
      req.body?.depthLevel || "School"
    );
    return res.json({ explanation: fallback, fallback: true });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Silicon Inside server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
