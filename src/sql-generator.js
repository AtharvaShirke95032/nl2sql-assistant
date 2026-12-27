// src/sql-generator.js
import { Type, FunctionCallingConfigMode } from "@google/genai";
import { generateWithRetry, MODEL } from "./llm.js";

// ---------- Form A: return a SQL query ----------
const generateSqlTool = {
  name: "generate_sql",
  description: "Return one read-only PostgreSQL SELECT query that answers the user's question.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      sql: {
        type: Type.STRING,
        description: "A single PostgreSQL SELECT statement. Plain SQL only: no markdown, no comments.",
      },
      explanation: {
        type: Type.STRING,
        description: "One or two plain-English sentences describing what the query does.",
      },
      assumptions: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          "Each item is ONE short, final sentence describing a choice the SQL actually makes (e.g. 'Excluded cancelled orders.'). Must match the SQL exactly. No reasoning or questions. Empty list if none.",
      },
    },
    required: ["sql", "explanation", "assumptions"],
  },
};

// ---------- Form B: refuse ----------
const refuseTool = {
  name: "refuse",
  description:
    "Use when the question cannot or should not be answered with a read-only query on this database.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description:
          "Short reason for the user. If the question is ambiguous, ask one short clarifying question instead.",
      },
    },
    required: ["reason"],
  },
};

// ---------- The rules (system instruction) ----------
function buildSystemPrompt(schemaText) {
  return `You translate questions about a PostgreSQL database into SQL.

DATABASE SCHEMA:
${schemaText}

RULES:
1. Write exactly ONE SELECT statement (a WITH ... SELECT is fine). Never write INSERT, UPDATE, DELETE, DROP, ALTER, CREATE, TRUNCATE, GRANT, SET or any other statement.
2. Use only the tables and columns listed in the schema. Never invent names.
3. For columns that list allowed values ("one of: ..."), use those exact values. If the user's word differs (e.g. "completed" or "gadgets"), map it to the closest allowed value and record that in assumptions.
4. To match names, ignore case and spaces on both sides, e.g. REPLACE(name, ' ', '') ILIKE '%iphone18%'.
5. Record every choice the user did not state in assumptions, as short final sentences that match what the SQL actually does. Decide first, then describe the decision; never think out loud.
6. If a query returns a list of rows, add LIMIT 100 or less.
7. Call refuse when: the question asks to change data, the answer is not in this database, or the question is too ambiguous to answer sensibly. For ambiguous questions, put one short clarifying question in reason, offering only options that this schema can actually answer.
8. For date ranges, use a half-open range: order_date >= '2025-01-01' AND order_date < '2026-01-01'.`;
}

// ---------- Main function ----------
export async function generateSql(question, schemaText,previousAttempts=[]) {
  let contents = question;
  if (previousAttempts.length > 0) {
    const history = previousAttempts
      .map((a, i) => `Attempt ${i + 1}:\nSQL: ${a.sql}\nError: ${a.error}`)
      .join("\n\n");
    contents = `${question}

Your previous SQL failed. Read the errors and write a corrected query.

${history}`;
  }
  const response = await generateWithRetry({
    model: MODEL,
    contents,
    config: {
      systemInstruction: buildSystemPrompt(schemaText),
      tools: [{ functionDeclarations: [generateSqlTool, refuseTool] }],
      toolConfig: {
        functionCallingConfig: { mode: FunctionCallingConfigMode.ANY },  // must call a function
      },
    },
  });

  const call = response.functionCalls?.[0];
  if (!call) {
    throw new Error("The model did not return a function call.");
  }

  if (call.name === "refuse") {
    return { type: "refuse", reason: call.args.reason };
  }

  if (call.name === "generate_sql") {
    return {
      type: "sql",
      sql: call.args.sql,
      explanation: call.args.explanation,
      assumptions: call.args.assumptions ?? [],
    };
  }

  throw new Error(`The model called an unknown function: ${call.name}`);
}