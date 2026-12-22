import { readonlyPool } from "../src/db.js";
import { getSchema } from "../src/schema.js";

const schema = await getSchema(readonlyPool);
console.log(JSON.stringify(schema, null, 2));
await readonlyPool.end();