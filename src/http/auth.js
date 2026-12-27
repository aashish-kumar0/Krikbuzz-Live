import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { log } from "../metrics.js";
const hash = (token) => createHash("sha256").update(token).digest("hex");
const random = () => randomBytes(32).toString("hex");
const credentials = z.object({
  email: z.string().trim().max(254).email().toLowerCase(),
  password: z
    .string()
    .min(6)
    .max(256)
    .refine((s) => s.trim().length > 0),
});
const register = credentials.extend({ name: z.string().trim().min(1).max(36) });
const cookie = {
  path: "/",
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production" || !!process.env.VERCEL,
};
export async function auth(req, res, next) {
  const header = req.headers.authorization;
  const token =
    header === undefined
      ? req.cookies.krikbuzz
      : /^Bearer ([0-9a-f]{64})$/i.exec(header)?.[1];
  if (token && typeof token === "string") {
    req.digest = hash(token);
    req.user = await req
      .db("sessions")
      .join("users", "users.id", "sessions.user")
      .select("users.id", "name", "email", "role")
      .where("token", req.digest)
      .where("expires", ">", Date.now())
      .first();
  }
  if (!req.user && req.path === "/api/auth/me" && req.method === "GET")
    return res.json({ user: null });
  if (!req.user) return res.status(401).json({ error: "Sign in to continue" });
  next();
}
export function authRoutes(app) {
  app.post(["/api/auth/signup", "/api/auth/login"], async (req, res) => {
    const signup = req.path.endsWith("signup");
    const input = (signup ? register : credentials).safeParse(req.body);
    if (!input.success)
      return res
        .status(400)
        .json({
          error: "Check the email, display name and password (6+ characters).",
        });
    const { email, name, password } = input.data;
    if (
      (await req.bus.limited("account:" + hash(email), 10, 60000)) ||
      (await req.bus.limited("auth:" + req.ip, 100, 60000))
    )
      return res.status(429).json({ error: "Try again later" });
    let user = await req.db("users").where({ email }).first();
    const salt = user?.salt || random();
    const digest = await promisify(scrypt)(password, salt, 64);
    if (signup) {
      const result = await req
        .db("users")
        .insert({ email, name, salt, hash: digest, role: "fan" })
        .onConflict("email")
        .ignore()
        .returning(["id", "role", "name"]);
      if (!result.length)
        return res.status(409).json({ error: "Email already registered" });
      user = result[0];
    } else if (!user || !timingSafeEqual(user.hash, digest)) {
      log("login_rejected");
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const token = random(),
      maxAge = 7 * 86400000;
    await req
      .db("sessions")
      .insert({
        token: hash(token),
        user: user.id,
        expires: Date.now() + maxAge,
      });
    res.cookie("krikbuzz", token, { ...cookie, maxAge });
    res.json({
      token,
      user: { id: user.id, name: user.name, email, role: user.role },
    });
  });
  app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));
  app.post("/api/auth/logout", auth, async (req, res) => {
    await req.db("sessions").where({ token: req.digest }).del();
    res.clearCookie("krikbuzz", cookie).json({ ok: true });
  });
}
