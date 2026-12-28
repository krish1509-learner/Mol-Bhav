import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

import { closeDatabase, query } from "../src/db.js";
import {
  claimConversationTurn,
  getConversationSession,
  releaseConversationTurn,
  saveConversationTurn,
} from "../src/conversationStore.js";
import { getConversation, startConversation } from "../src/conversation.js";
import { migrate } from "../scripts/migrate.js";

const hasDatabase = Boolean(process.env.DATABASE_URL?.trim());
const conversationIds = new Set();

before(async () => {
  if (hasDatabase) await migrate();
});

after(async () => {
  if (hasDatabase) {
    for (const id of conversationIds) {
      await query("DELETE FROM conversations WHERE id = $1", [id]);
    }
    await closeDatabase();
  }
});

async function createTrackedConversation(sceneId) {
  const conversation = await startConversation(sceneId);
  conversationIds.add(conversation.id);
  return conversation;
}

test("conversation storage reports missing or invalid database configuration instead of using memory", async () => {
  const previousUrl = process.env.DATABASE_URL;
  try {
    for (const databaseUrl of [undefined, "not-a-postgres-url"]) {
      if (databaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = databaseUrl;

      await assert.rejects(startConversation("vegetable-stall"), (error) => {
        assert.equal(error.code, "DATABASE_UNAVAILABLE");
        assert.equal(error.status, 503);
        return true;
      });
    }
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});

test("conversation and ordered messages survive closing and reopening the database pool", {
  skip: !hasDatabase,
}, async () => {
  const created = await createTrackedConversation("vegetable-stall");
  assert.equal(created.messages.length, 1);
  assert.equal(created.messages[0].id, "m1");

  await closeDatabase();
  const loaded = await getConversation(created.id);
  assert.equal(loaded.scene.id, "vegetable-stall");
  assert.deepEqual(loaded.messages.map((message) => message.id), ["m1"]);

  const session = await getConversationSession(created.id);
  assert.deepEqual(session.history, [
    { role: "assistant", content: created.messages[0].marathi },
  ]);
});

test("conversations for different scenes remain isolated and expire after their TTL", {
  skip: !hasDatabase,
}, async () => {
  const vegetable = await createTrackedConversation("vegetable-stall");
  const auto = await createTrackedConversation("auto-driver");

  assert.notEqual(vegetable.id, auto.id);
  assert.equal((await getConversation(vegetable.id)).scene.id, "vegetable-stall");
  assert.equal((await getConversation(auto.id)).scene.id, "auto-driver");

  await query(
    "UPDATE conversations SET expires_at = now() - interval '1 second' WHERE id = $1",
    [vegetable.id],
  );
  assert.equal(await getConversation(vegetable.id), null);
  assert.ok(await getConversation(auto.id));
});

test("only one concurrent request can claim a conversation turn", {
  skip: !hasDatabase,
}, async () => {
  const conversation = await createTrackedConversation("vegetable-stall");
  const tokens = [randomUUID(), randomUUID()];
  const claims = await Promise.all(
    tokens.map((token) => claimConversationTurn(conversation.id, token)),
  );
  assert.equal(claims.filter(Boolean).length, 1);

  const claimedToken = tokens[claims.findIndex(Boolean)];
  const session = claims.find(Boolean);
  const now = Date.now();
  const playerMessage = {
    id: `m${session.nextMessageNumber}`,
    role: "player",
    text: "किंमत कमी करा",
    createdAt: now,
  };
  const shopkeeperMessage = {
    id: `m${session.nextMessageNumber + 1}`,
    role: "shopkeeper",
    marathi: "ठीक आहे.",
    hindi: "ठीक है।",
    createdAt: now,
    autoPlay: true,
  };
  const turns = [{
    turn: 1,
    playerText: playerMessage.text,
    labels: { politeness: "polite", language: "marathi" },
    decision: { action: "counter", askPrice: session.askPrice - 1 },
  }];

  assert.equal(
    await saveConversationTurn({
      id: session.id,
      token: claimedToken,
      askPrice: session.askPrice - 1,
      dealPrice: null,
      turnNumber: 1,
      status: "active",
      endReason: null,
      nextMessageNumber: session.nextMessageNumber + 2,
      turns,
      messages: [playerMessage, shopkeeperMessage],
      updatedAt: now,
    }),
    true,
  );

  await closeDatabase();
  const persisted = await getConversationSession(conversation.id);
  assert.deepEqual(persisted.messages.map((message) => message.id), ["m1", "m2", "m3"]);
  assert.deepEqual(persisted.history.slice(-2), [
    { role: "user", content: playerMessage.text },
    { role: "assistant", content: shopkeeperMessage.marathi },
  ]);
  assert.deepEqual(persisted.turns, turns);

  await releaseConversationTurn(conversation.id, claimedToken);
});
