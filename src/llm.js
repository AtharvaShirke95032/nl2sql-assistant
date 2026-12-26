// src/llm.js
import { GoogleGenAI } from "@google/genai";

// One client for the whole app, using the key from .env
export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Which Gemini model to use (changeable in .env)
export const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

// Errors that are temporary on Google's side, so worth retrying
const RETRYABLE_STATUS = new Set([429, 500, 503]);

// Call Gemini, retrying temporary errors with growing waits: 1s, 2s, 4s
export async function generateWithRetry(request, retries = 3) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await ai.models.generateContent(request);
    } catch (err) {
      const canRetry = RETRYABLE_STATUS.has(err.status) && attempt < retries;
      if (!canRetry) throw err;

      const delayMs = 1000 * 2 ** attempt;   // attempt 0 → 1s, 1 → 2s, 2 → 4s
      console.warn(`Gemini returned ${err.status}, retrying in ${delayMs / 1000}s...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}