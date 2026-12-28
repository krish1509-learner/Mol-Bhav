// Scene display metadata for the browser (Milestone 8).
//
// The server sends the active scene with every conversation. These fallbacks
// keep the original vegetable-stall wording for older mocked rounds and give
// the scene picker its labels before the first request comes back. The hidden
// floor price is never part of this file or the server's public scene.

export const DEFAULT_SCENE_ID = "vegetable-stall";

const SCENE_FALLBACKS = {
  "vegetable-stall": {
    id: "vegetable-stall",
    number: 1,
    menuLabel: "Vegetable stall",
    shortMarathi: "भाजी मंडई",
    footerLabel: "Vegetable stall",
    sceneLabel: "Scene 01 · भाजी मंडई",
    title: "The vegetable stall",
    stallName: "श्री राम भाजी मंडई",
    spot: "stall",
    spotMarathi: "मंडई",
    shopkeeperName: "रामू काका",
    shopkeeperHindi: "रामू काका",
    shopkeeperEnglish: "Ramu Kaka",
    avatar: "रामू",
    role: "Vegetable seller",
    item: {
      marathi: "टोमॅटो",
      hindi: "टमाटर",
      english: "Tomatoes",
      unitMarathi: "किलो",
      unitHindi: "किलो",
      unitEnglish: "kg",
    },
    startAsk: 40,
    maxTurns: 8,
    exampleLine: "भाव थोडा कमी करा, काका.",
  },
  "auto-driver": {
    id: "auto-driver",
    number: 2,
    menuLabel: "Auto driver",
    shortMarathi: "ऑटो स्टँड",
    footerLabel: "Auto driver",
    sceneLabel: "Scene 02 · ऑटो स्टँड",
    title: "The auto driver",
    stallName: "शिवाजी नगर ऑटो स्टँड",
    spot: "stand",
    spotMarathi: "स्टँड",
    shopkeeperName: "संतोष भाऊ",
    shopkeeperHindi: "संतोष भाई",
    shopkeeperEnglish: "Santosh Bhau",
    avatar: "संतोष",
    role: "Auto driver",
    item: {
      marathi: "रिक्षा",
      hindi: "ऑटो",
      english: "Auto ride",
      unitMarathi: "ट्रिप",
      unitHindi: "ट्रिप",
      unitEnglish: "trip",
    },
    startAsk: 120,
    maxTurns: 8,
    exampleLine: "भाव थोडा कमी करा, भाऊ.",
  },
};

export const SCENE_CHOICES = Object.values(SCENE_FALLBACKS).map((scene) => ({
  id: scene.id,
  number: scene.number,
  menuLabel: scene.menuLabel,
  shortMarathi: scene.shortMarathi,
  startAsk: scene.startAsk,
}));

const STARTERS = {
  "vegetable-stall": [
    {
      id: "greet",
      marathi: "नमस्कार काका! टोमॅटो किती रुपये किलो?",
      hindi: "नमस्ते काका! टमाटर कितने रुपये किलो?",
    },
    {
      id: "bargain",
      marathi: "भाव थोडा कमी करा, काका.",
      hindi: "भाव थोड़ा कम कर दीजिए, काका।",
    },
    {
      id: "offer",
      marathi: "तीस रुपये किलोला द्याल का?",
      hindi: "तीस रुपये किलो में देंगे क्या?",
    },
  ],
  "auto-driver": [
    {
      id: "greet",
      marathi: "नमस्कार भाऊ! डेक्कनला किती रुपये?",
      hindi: "नमस्ते भाई! डेक्कन कितने रुपये में?",
    },
    {
      id: "bargain",
      marathi: "भाव थोडा कमी करा, भाऊ.",
      hindi: "भाव थोड़ा कम कर दीजिए, भाई।",
    },
    {
      id: "offer",
      marathi: "शंभर रुपये ट्रिपला चालतील का?",
      hindi: "सौ रुपये में ट्रिप चलेगी क्या?",
    },
  ],
};

function pickText(value, fallback) {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function pickNumber(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Merges a server scene with safe fallbacks for its scene id. */
export function normalizeScene(scene) {
  const source = scene && typeof scene === "object" ? scene : {};
  const id =
    typeof source.id === "string" && Object.prototype.hasOwnProperty.call(SCENE_FALLBACKS, source.id)
      ? source.id
      : DEFAULT_SCENE_ID;
  const base = SCENE_FALLBACKS[id];
  const sourceItem = source.item && typeof source.item === "object" ? source.item : {};

  return {
    id,
    number: pickNumber(source.number, base.number),
    menuLabel: pickText(source.menuLabel, base.menuLabel),
    shortMarathi: base.shortMarathi,
    footerLabel: pickText(source.footerLabel, base.footerLabel),
    sceneLabel: pickText(source.sceneLabel, base.sceneLabel),
    title: pickText(source.title, base.title),
    stallName: pickText(source.stallName, base.stallName),
    spot: pickText(source.spot, base.spot),
    spotMarathi: pickText(source.spotMarathi, base.spotMarathi),
    shopkeeperName: pickText(source.shopkeeperName, base.shopkeeperName),
    shopkeeperHindi: pickText(source.shopkeeperHindi, base.shopkeeperHindi),
    shopkeeperEnglish: pickText(source.shopkeeperEnglish, base.shopkeeperEnglish),
    avatar: pickText(source.avatar, base.avatar),
    role: pickText(source.role, base.role),
    item: {
      marathi: pickText(sourceItem.marathi, base.item.marathi),
      hindi: pickText(sourceItem.hindi, base.item.hindi),
      english: pickText(sourceItem.english, base.item.english),
      unitMarathi: pickText(sourceItem.unitMarathi, base.item.unitMarathi),
      unitHindi: pickText(sourceItem.unitHindi, base.item.unitHindi),
      unitEnglish: pickText(sourceItem.unitEnglish, base.item.unitEnglish),
    },
    startAsk: pickNumber(source.startAsk, base.startAsk),
    maxTurns: pickNumber(source.maxTurns, base.maxTurns),
    exampleLine: pickText(source.exampleLine, base.exampleLine),
  };
}

/** Metadata for a scene id before a conversation exists (loading / errors). */
export function sceneMetaForId(sceneId) {
  return normalizeScene({ id: sceneId });
}

/** Starter lines for the selected scene. */
export function startersForScene(sceneId) {
  return STARTERS[sceneId] ?? STARTERS[DEFAULT_SCENE_ID];
}

/**
 * Small copy helper so the same JSX reads naturally for both scenes.
 * The vegetable-stall strings are kept exact for Milestones 1–7.
 */
export function copyForScene(scene) {
  const automatic = scene.id === "auto-driver";
  const unit = scene.item.unitEnglish;
  return {
    isAuto: automatic,
    unit,
    perUnit: `per ${unit}`,
    askWord: automatic ? "fare" : "ask",
    priceWord: automatic ? "fare" : "price",
    agentWord: automatic ? "driver" : "shopkeeper",
    openingAsk: automatic ? "opening fare" : "opening ask",
    atPlace: automatic ? "At the auto stand" : "At the stall",
    openingPlace: automatic ? "Opening the auto stand" : "Opening the stall",
    todayAt: automatic ? "Today at the auto stand" : "Today at the stall",
    ledgerTitle: automatic ? "Auto stand ledger" : "Stall ledger",
    liveBadge: automatic ? "AI driver live" : "AI shopkeeper live",
    bargainTitle: automatic ? "Today’s fare" : "Today’s bargain",
    samePlace: automatic ? "Same stand" : "Same stall",
    itemGlyph: automatic ? "रि" : "टो",
    itemSubline: `${scene.item.english} · 1 ${scene.item.unitMarathi} (${unit})`,
  };
}
