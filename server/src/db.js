import { Pool } from "@neondatabase/serverless";

let pool;

export class DatabaseError extends Error {
  constructor({ message = "Conversation storage is unavailable.", hint = "Please try again shortly.", cause } = {}) {
    super(message, { cause });
    this.name = "DatabaseError";
    this.code = "DATABASE_UNAVAILABLE";
    this.status = 503;
    this.hint = hint;
  }
}

function getPool() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseError({
      message: "Conversation storage is not configured.",
      hint: "Set DATABASE_URL for the server and try again.",
    });
  }

  let connectionUrl;
  try {
    connectionUrl = new URL(connectionString);
  } catch (cause) {
    throw new DatabaseError({
      message: "DATABASE_URL is invalid.",
      hint: "Check the Neon connection string configured for the server.",
      cause,
    });
  }
  if (!["postgres:", "postgresql:"].includes(connectionUrl.protocol) || !connectionUrl.hostname) {
    throw new DatabaseError({
      message: "DATABASE_URL is invalid.",
      hint: "Use a PostgreSQL connection string from Neon.",
    });
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return pool;
}

function normalizeDatabaseError(error) {
  if (error instanceof DatabaseError) return error;

  const code = typeof error?.code === "string" ? error.code : "";
  if (
    code.startsWith("08") ||
    [
      "ECONNRESET",
      "ECONNREFUSED",
      "EHOSTUNREACH",
      "ENOTFOUND",
      "EPIPE",
      "ETIMEDOUT",
      "57P01",
      "57P02",
      "57P03",
      "53300",
    ].includes(code)
  ) {
    return new DatabaseError({ cause: error });
  }
  if (["28P01", "28000", "3D000", "42501", "42P01", "42703"].includes(code)) {
    const schemaError = code === "42P01" || code === "42703";
    return new DatabaseError({
      message: schemaError
        ? "Conversation database schema is not ready."
        : "Conversation storage is not configured correctly.",
      hint: schemaError
        ? "Apply the checked-in migrations before serving traffic."
        : "Check the server-side DATABASE_URL and its database permissions.",
      cause: error,
    });
  }
  return error;
}

export async function query(text, values = []) {
  try {
    return await getPool().query(text, values);
  } catch (error) {
    throw normalizeDatabaseError(error);
  }
}

export async function withTransaction(callback, { readOnly = false } = {}) {
  let client;
  try {
    client = await getPool().connect();
    await client.query(
      readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN",
    );
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("[Database] Transaction rollback failed:", rollbackError?.code ?? "unknown");
      }
    }
    throw normalizeDatabaseError(error);
  } finally {
    client?.release();
  }
}

export async function pingDatabase() {
  const result = await query(
    `SELECT
       to_regclass('public.conversations') IS NOT NULL AS conversations_ready,
       to_regclass('public.messages') IS NOT NULL AS messages_ready`,
  );
  const schemaReady =
    result.rows[0]?.conversations_ready === true && result.rows[0]?.messages_ready === true;
  if (!schemaReady) {
    throw new DatabaseError({
      message: "Conversation database schema is not ready.",
      hint: "Apply the checked-in migrations before serving traffic.",
    });
  }
  return true;
}

export async function closeDatabase() {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
