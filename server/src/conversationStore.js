import { query, withTransaction } from "./db.js";
import { DEFAULT_SCENE_ID, getScene, SCENE } from "./scenes.js";

const MAX_CONVERSATIONS = 200;
const CONVERSATION_TTL_MS = 60 * 60 * 1000;
const TURN_LOCK_MS = 2 * 60 * 1000;

function asDate(value) {
  return value instanceof Date ? value : new Date(value);
}

function messageContent(message) {
  if (message.role === "player") return { text: message.text };
  return {
    marathi: message.marathi,
    hindi: message.hindi,
    autoPlay: Boolean(message.autoPlay),
  };
}

function sessionFromRows(row, messageRows) {
  const messages = messageRows.map((message) => ({
    id: message.id,
    role: message.role,
    ...message.content,
    createdAt: asDate(message.created_at).getTime(),
  }));
  const sceneId = getScene(row.scene_id) ? row.scene_id : DEFAULT_SCENE_ID;

  return {
    id: row.id,
    scene: getScene(sceneId) ?? SCENE,
    createdAt: asDate(row.created_at).getTime(),
    updatedAt: asDate(row.updated_at).getTime(),
    busy: Boolean(row.busy_token && asDate(row.busy_until).getTime() > Date.now()),
    askPrice: row.ask_price,
    dealPrice: row.deal_price,
    turnNumber: row.turn_number,
    status: row.status,
    endReason: row.end_reason,
    nextMessageNumber: row.next_message_number,
    messages,
    history: messages.map((message) =>
      message.role === "player"
        ? { role: "user", content: message.text }
        : { role: "assistant", content: message.marathi },
    ),
    turns: Array.isArray(row.turns) ? row.turns : [],
  };
}

async function insertMessages(client, conversationId, messages) {
  for (const message of messages) {
    const sequence = Number(message.id.slice(1));
    await client.query(
      `INSERT INTO messages (conversation_id, id, sequence, role, content, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        conversationId,
        message.id,
        sequence,
        message.role,
        JSON.stringify(messageContent(message)),
        new Date(message.createdAt),
      ],
    );
  }
}

async function loadConversation(id) {
  return withTransaction(async (client) => {
    const conversationResult = await client.query(
      `SELECT id, scene_id, created_at, updated_at, ask_price, deal_price,
              turn_number, status, end_reason, next_message_number, turns,
              busy_token, busy_until
       FROM conversations
       WHERE id = $1 AND expires_at > now()`,
      [id],
    );
    const row = conversationResult.rows[0];
    if (!row) return null;

    const messageResult = await client.query(
      `SELECT id, role, content, created_at
       FROM messages
       WHERE conversation_id = $1
       ORDER BY sequence ASC`,
      [id],
    );
    return sessionFromRows(row, messageResult.rows);
  }, { readOnly: true });
}

export async function createConversation(session) {
  const expiresAt = new Date(session.createdAt + CONVERSATION_TTL_MS);
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["mol-bhav-conversation-cap"]);
    await client.query("DELETE FROM conversations WHERE expires_at <= now()");

    const countResult = await client.query("SELECT count(*)::int AS count FROM conversations");
    const count = countResult.rows[0].count;
    if (count >= MAX_CONVERSATIONS) {
      await client.query(
        `DELETE FROM conversations
         WHERE id IN (
           SELECT id FROM conversations
           ORDER BY created_at ASC, id ASC
           LIMIT $1
         )`,
        [count - MAX_CONVERSATIONS + 1],
      );
    }

    await client.query(
      `INSERT INTO conversations (
         id, scene_id, created_at, updated_at, expires_at, ask_price, deal_price,
         turn_number, status, end_reason, next_message_number, turns
       )
       VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        session.id,
        session.scene.id,
        new Date(session.createdAt),
        expiresAt,
        session.askPrice,
        session.dealPrice,
        session.turnNumber,
        session.status,
        session.endReason,
        session.nextMessageNumber,
        JSON.stringify(session.turns),
      ],
    );
    await insertMessages(client, session.id, session.messages);
  });
}

export async function getConversationSession(id) {
  await query("DELETE FROM conversations WHERE expires_at <= now()");
  return loadConversation(id);
}

export async function claimConversationTurn(id, token) {
  const result = await query(
    `UPDATE conversations
     SET busy_token = $2,
         busy_until = now() + ($3::int * interval '1 millisecond'),
         updated_at = now(),
         expires_at = now() + interval '1 hour'
     WHERE id = $1
       AND expires_at > now()
       AND status = 'active'
       AND (busy_token IS NULL OR busy_until <= now())
     RETURNING id`,
    [id, token, TURN_LOCK_MS],
  );
  if (result.rowCount === 0) return null;
  return loadConversation(id);
}

export async function saveConversationTurn({
  id,
  token,
  askPrice,
  dealPrice,
  turnNumber,
  status,
  endReason,
  nextMessageNumber,
  turns,
  messages,
  updatedAt,
}) {
  return withTransaction(async (client) => {
    const result = await client.query(
      `UPDATE conversations
       SET ask_price = $3,
           deal_price = $4,
           turn_number = $5,
           status = $6,
           end_reason = $7,
           next_message_number = $8,
           turns = $9::jsonb,
           updated_at = $10::timestamptz,
           expires_at = $10::timestamptz + interval '1 hour',
           busy_token = NULL,
           busy_until = NULL
       WHERE id = $1 AND busy_token = $2 AND expires_at > now()
       RETURNING id`,
      [
        id,
        token,
        askPrice,
        dealPrice,
        turnNumber,
        status,
        endReason,
        nextMessageNumber,
        JSON.stringify(turns),
        new Date(updatedAt),
      ],
    );
    if (result.rowCount === 0) return false;
    await insertMessages(client, id, messages);
    return true;
  });
}

export async function releaseConversationTurn(id, token) {
  await query(
    `UPDATE conversations
     SET busy_token = NULL, busy_until = NULL
     WHERE id = $1 AND busy_token = $2`,
    [id, token],
  );
}
