import knex from "knex";
import { config } from "../config.js";
import * as initial from "./migrations/001.js";
export function database() {
  const migrations = {
    migrationSource: {
      getMigrations: async () => ["001"],
      getMigrationName: (id) => id,
      getMigration: async () => initial,
    },
  };
  return knex(
    config.DATABASE_URL
      ? {
          client: "pg",
          connection: config.DATABASE_URL,
          pool: { min: 0, max: 6 },
          migrations,
        }
      : {
          client: "sqlite3",
          connection: { filename: config.DB },
          useNullAsDefault: true,
          pool: {
            min: 1,
            max: 1,
            afterCreate(conn, done) {
              conn.exec(
                "PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;",
                (err) => done(err, conn),
              );
            },
          },
          migrations,
        },
  );
}
export async function migrate(db) {
  await db.migrate.latest();
  for (const id of config.ids)
    await db("matches").insert({ id }).onConflict("id").ignore();
}
