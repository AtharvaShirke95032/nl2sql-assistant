import { readonlyPool } from "../src/db.js";
import { getSchema, formatSchema } from "../src/schema.js";

const schema = await getSchema(readonlyPool);
console.log(formatSchema(schema));
await readonlyPool.end();