import { database, migrate } from "../src/db/connection.js";
const db = database();
try {
  await migrate(db);
} finally {
  await db.destroy();
}
