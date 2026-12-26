// src/llm.js
import { GoogleGenAI } from "@google/genai";

// One client for the whole app, using the key from .env
export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Which Gemini model to use (changeable in .env)
export const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";