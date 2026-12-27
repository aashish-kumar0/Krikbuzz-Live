import { database } from "./src/db/connection.js";
const db = database();
try {
  const email = process.argv[2]?.toLowerCase();
  if (!email || !(await db("users").where({ email }).update({ role: "admin" })))
    throw Error("Sign up first and provide the registered email.");
  console.log("Account promoted.");
} finally {
  await db.destroy();
}
