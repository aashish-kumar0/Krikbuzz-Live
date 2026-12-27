// Existing SQLite installs keep account IDs, token digests and the original tables.
import { deliveryRow } from "../delivery-row.js";
export async function up(db) {
  const legacy = await db.schema.hasTable("users");
  if (!legacy) {
    await db.schema.createTable("users", (t) => {
      t.increments("id");
      t.string("email").unique().notNullable();
      t.string("name").notNullable();
      t.string("salt").notNullable();
      t.binary("hash").notNullable();
      t.enu("role", ["admin", "fan"]).notNullable().defaultTo("fan");
    });
    await db.schema.createTable("sessions", (t) => {
      t.string("token").primary();
      t.integer("user").references("users.id");
      t.bigInteger("expires").notNullable().index();
    });
  }
  await db.schema.createTable("matches", (t) => {
    t.string("id").primary();
    t.integer("head").defaultTo(0).notNullable();
    t.bigInteger("due").defaultTo(0).notNullable();
    t.text("summary");
  });
  await db("matches").insert({ id: "demo" });
  const match = (t) => t.string("match").notNullable().references("matches.id");
  const fan = (t) => t.integer("fan").notNullable().references("users.id");
  await db.schema.createTable("deliveries", (t) => {
    match(t);
    for (const field of ["seq", "innings", "ov", "bat_runs", "extras"])
      t.integer(field).notNullable();
    t.string("batter");
    t.string("bowler");
    t.boolean("legal");
    t.boolean("wicket");
    t.bigInteger("created");
    t.text("snapshot").notNullable();
    t.primary(["match", "seq"]);
    t.index(["match", "innings", "seq"]);
  });
  await db.schema.createTable("predictions", (t) => {
    match(t);
    fan(t);
    t.integer("innings");
    t.integer("ov");
    t.enu("bucket", ["0-5", "6-10", "11+"]).notNullable();
    t.integer("points");
    t.primary(["match", "innings", "ov", "fan"]);
    t.index(["match", "fan", "innings", "ov"]);
  });
  await db.schema.createTable("standings", (t) => {
    match(t);
    fan(t);
    t.integer("points").defaultTo(0);
    t.integer("played").defaultTo(0);
    t.primary(["match", "fan"]);
    t.index(["match", "points", "fan"]);
  });
  await db.schema.createTable("messages", (t) => {
    t.increments("id");
    match(t);
    fan(t);
    t.text("text");
    t.bigInteger("time");
    t.index(["match", "id"]);
  });
  await db.schema.createTable("subscriptions", (t) => {
    match(t);
    fan(t);
    t.string("digest").primary();
    t.text("payload");
  });
  if (legacy) {
    let head = 0;
    while (true) {
      const batch = await db("balls")
        .where("seq", ">", head)
        .orderBy("seq")
        .limit(48);
      if (!batch.length) break;
      await db("deliveries").insert(
        batch.map((r) => deliveryRow("demo", JSON.parse(r.data))),
      );
      head = batch.at(-1).seq;
    }
    await db("matches").update({ head });
    await db.raw(
      `INSERT INTO predictions (match,fan,innings,ov,bucket,points) SELECT 'demo',user,innings,ov,bucket,points FROM picks`,
    );
    await db.raw(
      `INSERT INTO standings (match,fan,points,played) SELECT 'demo',user,coalesce(sum(points),0),count(points) FROM picks GROUP BY user`,
    );
    await db.raw(
      `INSERT INTO messages (match,fan,text,time) SELECT 'demo',user,text,time FROM chat ORDER BY id`,
    );
  }
}
export async function down() {
  throw Error("Restore a pre-migration backup to downgrade safely");
}
