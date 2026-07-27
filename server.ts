import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));

// Initialize Gemini Client
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;
if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// API Health Check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", aiConfigured: Boolean(apiKey) });
});

// AI Ingredient & Receipt Analysis Route
app.post("/api/analyze-ingredient", async (req, res) => {
  try {
    const { imageBase64, mimeType, textPrompt } = req.body;

    if (!ai) {
      // Fallback response if GEMINI_API_KEY is not configured yet
      return res.json({
        success: true,
        isMockFallback: true,
        data: {
          itemName: textPrompt || "신선한 양파 1망",
          category: "채소",
          quantity: "3개 (소분용 2개 나눔)",
          storageMethod: "실온",
          estimatedShelfLifeDays: 14,
          storageTips: "통풍이 잘 되고 서늘한 곳에 양파망이나 신문지에 싸서 보관하세요.",
          recommendedShareQuantity: "2개",
          carbonReductionKg: 0.8,
          costSavedWon: 2500
        }
      });
    }

    const systemInstruction = `당신은 대한민국 대학가 1인 가구를 위한 자원순환 및 식재료 관리 전문 AI 가이드입니다.
사용자가 식재료 사진, 영수증 사진, 또는 식재료 이름을 제공하면 해당 품목을 정확히 인식하고 1인 가구가 알뜰하게 소분/나눔할 수 있도록 보관 정보 및 추천 소비기한(D-Day)을 추론해 주세요.

규칙:
1. 한국어로 친절하게 답변하세요.
2. 식재료의 명칭(itemName), 카테고리(category: 채소, 과일, 육류/해산물, 가공식품, 양념/소스, 기타), 수량(quantity), 보관방법(storageMethod: 실온, 냉장, 냉동 중 하나), 예상 소비기한(estimatedShelfLifeDays: 정수 일수)을 정확히 계산하세요.
3. 1인 가구를 위한 스마트 보관 팁(storageTips)과 나눔 추천 수량(recommendedShareQuantity)을 제안하세요.
4. 해당 품목의 절약 예상 금액(costSavedWon: 원 단위 정수) 및 탄소 감축 효과(carbonReductionKg: 소수점 1자리 kg)를 계산해 주세요.`;

    const contentsParts: any[] = [];

    if (imageBase64) {
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");
      contentsParts.push({
        inlineData: {
          data: cleanBase64,
          mimeType: mimeType || "image/jpeg",
        },
      });
      contentsParts.push({
        text: textPrompt || "이 사진 속에 있는 식재료 또는 영수증 항목을 분석하여 1인 가구 소분 및 보관 정보를 JSON으로 추출해주세요.",
      });
    } else {
      contentsParts.push({
        text: `다음 식재료/품목 정보를 분석하여 JSON으로 반환해주세요: "${textPrompt || "대파 1단"}"`,
      });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: { parts: contentsParts },
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            itemName: { type: Type.STRING, description: "식재료 이름 (예: 양파, 계란 10구)" },
            category: { type: Type.STRING, description: "채소 | 과일 | 육류/해산물 | 가공식품 | 양념/소스 | 기타" },
            quantity: { type: Type.STRING, description: "인식된 전체 수량 및 단위 (예: 1망 / 6개입)" },
            storageMethod: { type: Type.STRING, description: "실온 | 냉장 | 냉동" },
            estimatedShelfLifeDays: { type: Type.INTEGER, description: "추천 소비기한 D-Day (일수)" },
            storageTips: { type: Type.STRING, description: "1인 가구를 위한 꿀팁 보관 노하우" },
            recommendedShareQuantity: { type: Type.STRING, description: "소분 나눔 권장 수량 (예: 3개 중 2개 나눔 추천)" },
            carbonReductionKg: { type: Type.NUMBER, description: "음식물 쓰레기 감소에 따른 예상 탄소 절감량 (kg)" },
            costSavedWon: { type: Type.INTEGER, description: "소분/나눔 시 절약되는 예상 식비 (원)" },
          },
          required: ["itemName", "category", "quantity", "storageMethod", "estimatedShelfLifeDays", "storageTips"],
        },
      },
    });

    const textOutput = response.text || "{}";
    const parsedData = JSON.parse(textOutput);

    return res.json({
      success: true,
      data: parsedData,
    });
  } catch (err: any) {
    console.error("Gemini API error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "AI 분석 중 오류가 발생했습니다.",
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SobunSobun App running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
