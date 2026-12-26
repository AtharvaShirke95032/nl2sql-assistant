// scripts/test-llm.js
import { ai, MODEL } from "../src/llm.js";

const response = await ai.models.generateContent({
  model: MODEL,
  contents: "Say hello in one short sentence.",
});

console.log(`Model: ${MODEL}`);
console.log(response.text);