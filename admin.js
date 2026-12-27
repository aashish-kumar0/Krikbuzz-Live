import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DB || "live.sqlite");
const email = process.argv[2]?.toLowerCase();
if (
  !email ||
  !db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email).changes
)
  throw Error("Sign up first and supply the account email");
console.log("Promoted", email);
