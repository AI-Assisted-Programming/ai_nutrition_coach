"use server";

import { OpenAI } from "openai";

const client = new OpenAI({
  baseURL: "https://api.tokenfactory.nebius.com/v1/",
  apiKey: process.env.NEBIUS_API_KEY,
});

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatSession {
  id: string;
  title: string;
  previewImage: string | null;
  thumbnail: string | null;
  history: ChatMessage[];
  createdAt: number;
}

export async function analyzeFood(formData: FormData) {
  const file = formData.get("image") as File;
  if (!file || file.size === 0) {
    return { error: "No image provided" };
  }

  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const base64Image = buffer.toString("base64");

  try {
    const response = await client.chat.completions.create({
      model: "openbmb/MiniCPM-V-4_5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "You are a professional nutritionist. Analyze the food in this image and provide feedback on how good or bad this food is for health. Mention key nutrients and give a brief verdict.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${file.type};base64,${base64Image}`,
              },
            },
          ],
        },
      ],
      max_tokens: 500,
    });

    return { feedback: response.choices[0].message.content };
  } catch (error: any) {
    console.error("Error calling Nebius AI:", error);
    return { error: error.message || "Failed to analyze image" };
  }
}

export async function chatWithAI(chatHistory: ChatMessage[]) {
  try {
    const response = await client.chat.completions.create({
      model: "Qwen/Qwen3-235B-A22B-Instruct-2507",
      messages: chatHistory,
      max_tokens: 500,
      temperature: 1,
    });

    return { feedback: response.choices[0].message.content };
  } catch (error: any) {
    console.error("Error calling Nebius AI for chat:", error);
    return { error: error.message || "Failed to get chat response" };
  }
}
