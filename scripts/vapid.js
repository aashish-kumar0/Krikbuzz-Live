import { generateVAPIDKeys } from "web-push";
import { appendFile, readFile } from "node:fs/promises";
const email = process.argv[2];
if (!/^\S+@\S+\.\S+$/.test(email || "") || /[\r\n]/.test(email))
  throw Error("Pass a contact email as the first argument");
const current = await readFile(".env", "utf8").catch((e) => {
  if (e.code === "ENOENT") return "";
  throw e;
});
if (/^VAPID_\w+=.+/m.test(current))
  throw Error("Existing VAPID configuration found. Keep those keys.");
const { publicKey, privateKey } = generateVAPIDKeys();
await appendFile(
  ".env",
  "\nVAPID_SUBJECT=mailto:" +
    email +
    "\nVAPID_PUBLIC_KEY=" +
    publicKey +
    "\nVAPID_PRIVATE_KEY=" +
    privateKey +
    "\n",
  { mode: 0o600 },
);
console.log("VAPID settings saved to the ignored .env file.");
