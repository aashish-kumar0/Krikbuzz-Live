import { database } from "../src/db/connection.js";
const db = database();
const row = await db("matches").where({ id: "demo" }).first();
await db.destroy();
if (!row?.head || Date.now() > Number(row.due) + 4000) process.exitCode = 1;
