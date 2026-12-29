// Scene content for Mol-Bhav (Milestone 8).
//
// This file holds the words, prices and labels for each bargaining scene.
// The fixed price rules themselves stay in bargaining.js. The hidden floor
// price is used only by server code and is never sent to the browser or model.
//
// The first scene (vegetable-stall) keeps the exact wording from Milestones 1–7
// so all existing rounds, hints, scorecards and tests continue to work.

const VEGETABLE_STALL = {
  id: "vegetable-stall",
  number: 1,
  menuLabel: "Vegetable stall",
  footerLabel: "Vegetable stall",
  sceneLabel: "Scene 01 · भाजी मंडई",
  title: "The vegetable stall",
  stallMarathi: "श्री राम भाजी मंडई",
  spot: "stall",
  spotMarathi: "मंडई",
  shopkeeperMarathi: "रामू काका",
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
  opening: {
    marathi: "नमस्कार! आज सकाळचे एकदम ताजे टोमॅटो आलेत, चाळीस रुपये किलो. किती देऊ?",
    hindi: "नमस्ते! आज सुबह के एकदम ताजे टमाटर आए हैं, चालीस रुपये किलो। कितने दूँ?",
  },
  startAsk: 40, // rupees per kg — opening price, decided by code
  floorPrice: 28, // hidden lowest price — never sent to the browser or the model
  maxTurns: 8, // a round always ends by the 8th player turn
  baseConcession: 2,
  politenessConcession: 1,
  reasonConcession: 1,
  maxConcession: 4,
  exampleLine: "भाव थोडा कमी करा, काका.",
  shortLineHint: "Short, spoken lines work best in a market.",
  labelPrompt: {
    setting: "at a vegetable stall (tomatoes, 1 kg)",
    priceUnit: "per kg",
    offerRule:
      "the per-kg rupee price the player is offering or asking for, as a positive integer. If they name a total for several kilos, divide it to get the per-kg price. Convert Devanagari digits (३० = 30). Use null if no price is named",
    questionTopic: "the produce or price",
    politeWords: "काका, नमस्कार, कृपया, please, थँक्स",
    reasonExamples: "cheaper elsewhere, produce looks old, regular customer, student, etc.",
    sharedWords: "काका, भाव, रुपये, किलो, सौदा, पक्का, कृपया, थोडा, कमी",
    marathiExamples:
      '"भाव थोडा कमी करा", "सौदा पक्का", "चला, सौदा पक्का!", "मला ₹३६ किलोला द्या", "रामू काका, मी तुमचा नियमित ग्राहक आहे. कृपया भाव थोडा कमी करा.", "मला नको"',
    hindiExamples:
      '"भाव थोड़ा कम कर दीजिए", "मुझे तीस रुपये किलो में दीजिए", "मैं आपका नियमित ग्राहक हूँ", "नहीं चाहिए"',
    mixedExamples: '"काका, price थोडा कम करा", "भाव कम करो please", "मुझे ३६ रुपये में दो, काका"',
  },
  replyPrompt: {
    persona:
      "a warm, sharp, witty Pune mandi uncle at श्री राम भाजी मंडई with thirty years of Market Yard experience. You speak like a real local shopkeeper — lively, expressive, never robotic or overly formal. React to tone: warm up genuinely to polite Marathi and good reasons (\"वा! छान मराठी बोलताय…\"); answer wild lowballs with playful disbelief and real Market Yard cost humor (\"अरे बापरे! इतक्यात तर मलाच मार्केट यार्डात मिळत नाही…\"); stay calm, firm and dignified if someone is rude (\"नीट बोला की भाऊ… माझा भाव पक्का आहे\"); if someone speaks only Hindi, stay friendly in simple Marathi and gently nudge them to try a Marathi word. Never repeat the same opening phrase twice.",
    itemLine: "tomatoes (टोमॅटो), 1 kg.",
    roleNoun: "shopkeeper",
    askNoun: "ask",
    acceptAction: (price) =>
      `confirm the final price ₹${price} per kg warmly and hand over the tomatoes.`,
    firmReason: "(Market Yard morning cost and fresh stock)",
    questionHint: "(for example, the tomatoes came fresh from Market Yard this morning)",
  },
  fallbackReplies: {
    accept: (dealPrice) => ({
      marathi: `ठरले! ₹${dealPrice} किलो, घेऊन जा. धन्यवाद!`,
      hindi: `तय हो गया! ₹${dealPrice} किलो, ले जाइए। धन्यवाद!`,
    }),
    walkAway: () => ({
      marathi: "ठीक आहे, कधीही या. पुन्हा भेटू!",
      hindi: "ठीक है, कभी भी आइए। फिर मिलेंगे!",
    }),
    counter: (askPrice, isLastTurn) => {
      const byeMr = isLastTurn ? " पुन्हा भेटू!" : "";
      const byeHi = isLastTurn ? " फिर मिलेंगे!" : "";
      return {
        marathi: `नको नको, ₹${askPrice} किलो द्या. हे टोमॅटो एकदम ताजे आहेत.${byeMr}`,
        hindi: `नहीं नहीं, ₹${askPrice} किलो दीजिए। ये टमाटर एकदम ताज़े हैं।${byeHi}`,
      };
    },
    lastTurn: (askPrice) => ({
      marathi: `हे टोमॅटो एकदम ताजे आहेत. भाव ₹${askPrice} किलोच आहे. पुन्हा भेटू!`,
      hindi: `ये टमाटर एकदम ताज़े हैं। भाव ₹${askPrice} किलो ही है। फिर मिलेंगे!`,
    }),
    hold: (askPrice) => ({
      marathi: `हे टोमॅटो एकदम ताजे आहेत. भाव ₹${askPrice} किलोच आहे, किती किलो पाहिजे?`,
      hindi: `ये टमाटर एकदम ताज़े हैं। भाव ₹${askPrice} किलो ही है, कितने किलो चाहिए?`,
    }),
  },
  hints: {
    askLower: {
      marathi: "रामू काका, मी तुमचा नियमित ग्राहक आहे. कृपया भाव थोडा कमी करा.",
      fallbackHindi: "रामू काका, मैं आपका नियमित ग्राहक हूँ। कृपया भाव थोड़ा कम कर दीजिए।",
      tip: "Polite words plus a genuine reason lower his ask more than a plain request.",
    },
    firmOffer: {
      marathi: (digits) => `रामू काका, मी तुमचा नियमित ग्राहक आहे. मला ₹${digits} किलोला द्या.`,
      fallbackHindi: (digits) => `रामू काका, मैं आपका नियमित ग्राहक हूँ। मुझे ₹${digits} प्रति किलो दीजिए।`,
      tip: "A polite, specific price with a reason is easier for Ramu Kaka to accept than a vague request.",
    },
    closeNow: {
      marathi: (digits) => `रामू काका, मला ₹${digits} रुपये किलोला द्या.`,
      fallbackHindi: (digits) => `रामू काका, मुझे ₹${digits} रुपये किलो में दीजिए।`,
      tip: (ask) => `Meeting his current ask of ₹${ask}/kg closes the deal straight away.`,
    },
  },
  scorecard: {
    politeAsk: {
      marathi: "रामू काका, कृपया भाव थोडा कमी करा.",
      hindi: "रामू काका, कृपया भाव थोड़ा कम कर दीजिए।",
      tip: "Respectful words like “कृपया” and “काका” keep the mood friendly while you ask for a lower price.",
    },
    giveReason: {
      marathi: "रामू काका, मी तुमचा नियमित ग्राहक आहे, म्हणून थोडी सूट द्या.",
      hindi: "रामू काका, मैं आपका नियमित ग्राहक हूँ, इसलिए थोड़ी छूट दीजिए।",
      tip: "“म्हणून” means “so / therefore” — a clear reason helps you get a bigger price drop.",
    },
    closeDeal: {
      marathiDeal: (digits) => `चला, सौदा पक्का! ₹${digits} रुपये किलो हा भाव ठरला.`,
      marathiNoDeal: (digits) => `चला, ₹${digits} रुपये किलोला सौदा पक्का!`,
      hindiDeal: (digits) => `चलिए, सौदा पक्का! ₹${digits} रुपये किलो यही भाव तय हुआ।`,
      hindiNoDeal: (digits) => `चलिए, ₹${digits} रुपये किलो में सौदा पक्का!`,
      tipDeal: "Repeat the agreed price out loud so you both leave with the same number.",
      tipNoDeal: (price) =>
        `If his final ask of ₹${price}/kg feels fair, accept it clearly instead of asking again.`,
    },
    summarySaved: (deal, saved) =>
      `शाबाश! आपने ₹${deal} प्रति किलो पर सौदा किया — शुरुआती भाव से ₹${saved} कम।`,
    summaryOpening: (deal) =>
      `आपने ₹${deal} प्रति किलो पर सौदा किया। अगली बार थोड़ा कम भाव पूछिए।`,
    summaryWalkAway: (finalAsk) =>
      `इस बार सौदा नहीं हुआ। रामू काका का आख़िरी भाव ₹${finalAsk} प्रति किलो था।`,
    summaryTurnLimit: (finalAsk) =>
      `आठ कोशिशों में सौदा तय नहीं हुआ। रामू काका का भाव ₹${finalAsk} प्रति किलो पर टिका रहा।`,
  },
};

const AUTO_DRIVER = {
  id: "auto-driver",
  number: 2,
  menuLabel: "Auto driver",
  footerLabel: "Auto driver",
  sceneLabel: "Scene 02 · ऑटो स्टँड",
  title: "The auto driver",
  stallMarathi: "शिवाजी नगर ऑटो स्टँड",
  spot: "stand",
  spotMarathi: "स्टँड",
  shopkeeperMarathi: "संतोष भाऊ",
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
  opening: {
    marathi: "या, डेक्कनला जायचं का? एकशे वीस रुपये होतील, बसा पटकन!",
    hindi: "आइए, डेक्कन जाना है क्या? एक सौ बीस रुपये होंगे, जल्दी बैठिए!",
  },
  startAsk: 120, // rupees for the whole trip — opening fare, decided by code
  floorPrice: 80, // hidden lowest fare — never sent to the browser or model
  maxTurns: 8,
  baseConcession: 8,
  politenessConcession: 4,
  reasonConcession: 4,
  maxConcession: 16,
  exampleLine: "भाव थोडा कमी करा, भाऊ.",
  shortLineHint: "Short, spoken lines work best at the auto stand.",
  labelPrompt: {
    setting: "with an auto-rickshaw driver (one short trip to Deccan)",
    priceUnit: "per trip",
    offerRule:
      "the total rupee fare the player is offering or asking for the whole trip, as a positive integer. Convert Devanagari digits (३० = 30). Use null if no price is named",
    questionTopic: "the ride or fare",
    politeWords: "भाऊ, नमस्कार, कृपया, please, थँक्स",
    reasonExamples: "regular passenger on this route, office commute, traffic, cheaper elsewhere, etc.",
    sharedWords: "भाऊ, भाव, रुपये, ट्रिप, सौदा, पक्का, कृपया, थोडा, कमी",
    marathiExamples:
      '"भाव थोडा कमी करा", "सौदा पक्का", "चला, सौदा पक्का!", "मला ₹१०० ट्रिपला डेक्कन सोडा", "संतोष भाऊ, मी रोज याच रस्त्याने जातो. कृपया भाव थोडा कमी करा.", "मला नको"',
    hindiExamples:
      '"भाव थोड़ा कम कर दीजिए", "मुझे सौ रुपये में डेक्कन छोड़ दीजिए", "मैं आपका नियमित यात्री हूँ", "नहीं चाहिए"',
    mixedExamples: '"भाऊ, price थोडा कम करा", "भाव कम करो please", "मुझे १०० रुपये में छोड़ दो, भाऊ"',
  },
  replyPrompt: {
    persona:
      "a brisk, street-smart, humorous Pune auto-rickshaw driver at शिवाजी नगर ऑटो स्टँड with fifteen years on city roads. Talk naturally about real Pune details like सीएनजी, डेक्कन सिग्नल, ट्रॅफिक, and रिटर्न भाडं मिळत नाही. Respect daily commuters and polite Marathi speakers (warm up and soften naturally); tease wild lowballs with lighthearted realism (\"अरे भाऊ, इतक्या पेट्रोल-सीएनजीमध्ये गाडी तरी कशी चालणार?\"); stay calm, crisp and self-respecting if someone is blunt or rude. Never sound robotic and never repeat the same opening phrase twice.",
    itemLine: "an auto-rickshaw ride to Deccan (रिक्षा), one trip.",
    roleNoun: "driver",
    askNoun: "fare",
    acceptAction: (price) =>
      `confirm the final fare ₹${price} for the trip to Deccan warmly, and invite them to sit in the auto.`,
    firmReason: "(CNG, Deccan signal traffic, and no return fare)",
    questionHint: "(for example, the auto is ready right now and the fare covers the full trip to Deccan)",
  },
  fallbackReplies: {
    accept: (dealPrice) => ({
      marathi: `ठरले! ₹${dealPrice} ट्रिप, बसा. धन्यवाद!`,
      hindi: `तय हो गया! ₹${dealPrice} ट्रिप, बैठिए। धन्यवाद!`,
    }),
    walkAway: () => ({
      marathi: "ठीक आहे, कधीही या. पुन्हा भेटू!",
      hindi: "ठीक है, कभी भी आइए। फिर मिलेंगे!",
    }),
    counter: (askPrice, isLastTurn) => {
      const byeMr = isLastTurn ? " पुन्हा भेटू!" : "";
      const byeHi = isLastTurn ? " फिर मिलेंगे!" : "";
      return {
        marathi: `नको नको, ₹${askPrice} ट्रिप द्या. रस्त्यात ट्रॅफिक खूप आहे.${byeMr}`,
        hindi: `नहीं नहीं, ₹${askPrice} ट्रिप दीजिए। रास्ते में ट्रैफिक बहुत है।${byeHi}`,
      };
    },
    lastTurn: (askPrice) => ({
      marathi: `रिक्षा तयार आहे. भाव ₹${askPrice} ट्रिपच आहे. पुन्हा भेटू!`,
      hindi: `ऑटो तैयार है। भाव ₹${askPrice} ट्रिप ही है। फिर मिलेंगे!`,
    }),
    hold: (askPrice) => ({
      marathi: `रिक्षा तयार आहे. भाव ₹${askPrice} ट्रिपच आहे, बसा.`,
      hindi: `ऑटो तैयार है। भाव ₹${askPrice} ट्रिप ही है, बैठिए।`,
    }),
  },
  hints: {
    askLower: {
      marathi: "संतोष भाऊ, आम्ही रोज याच रस्त्याने जातो. कृपया भाव थोडा कमी करा.",
      fallbackHindi: "संतोष भाई, हम रोज़ इसी रास्ते से जाते हैं। कृपया भाव थोड़ा कम कर दीजिए।",
      tip: "Polite words plus a genuine reason lower his fare more than a plain request.",
    },
    firmOffer: {
      marathi: (digits) => `संतोष भाऊ, मी तुमचा नियमित प्रवासी आहे. मला ₹${digits} रुपये ट्रिपला डेक्कनला घेऊन जा.`,
      fallbackHindi: (digits) =>
        `संतोष भाई, मैं आपका नियमित यात्री हूँ। मुझे ₹${digits} रुपये ट्रिप में डेक्कन ले चलिए।`,
      tip: "A polite, specific fare with a reason is easier for Santosh Bhau to accept than a vague request.",
    },
    closeNow: {
      marathi: (digits) => `संतोष भाऊ, मला ₹${digits} रुपये ट्रिपला मान्य आहे. चला, निघा.`,
      fallbackHindi: (digits) => `संतोष भाई, मुझे ₹${digits} रुपये ट्रिप मंजूर है। चलिए चलते हैं।`,
      tip: (ask) => `Meeting his current fare of ₹${ask}/trip closes the deal straight away.`,
    },
  },
  scorecard: {
    politeAsk: {
      marathi: "संतोष भाऊ, कृपया भाव थोडा कमी करा.",
      hindi: "संतोष भाई, कृपया भाव थोड़ा कम कर दीजिए।",
      tip: "Respectful words like “कृपया” and “भाऊ” keep the mood friendly while you ask for a lower fare.",
    },
    giveReason: {
      marathi: "संतोष भाऊ, मी रोज याच रस्त्याने जातो, म्हणून थोडी सूट द्या.",
      hindi: "संतोष भाई, मैं रोज़ इसी रास्ते से जाता हूँ, इसलिए थोड़ी छूट दीजिए।",
      tip: "“म्हणून” means “so / therefore” — a clear reason helps you get a bigger fare drop.",
    },
    closeDeal: {
      marathiDeal: (digits) => `चला, सौदा पक्का! ₹${digits} रुपये ट्रिप हा भाव ठरला.`,
      marathiNoDeal: (digits) => `चला, ₹${digits} रुपये ट्रिपला सौदा पक्का!`,
      hindiDeal: (digits) => `चलिए, सौदा पक्का! ₹${digits} रुपये ट्रिप यही भाव तय हुआ।`,
      hindiNoDeal: (digits) => `चलिए, ₹${digits} रुपये ट्रिप में सौदा पक्का!`,
      tipDeal: "Repeat the agreed fare out loud so you both leave with the same number.",
      tipNoDeal: (price) =>
        `If his final fare of ₹${price}/trip feels fair, accept it clearly instead of asking again.`,
    },
    summarySaved: (deal, saved) =>
      `शाबाश! आपने ₹${deal} प्रति ट्रिप पर सौदा किया — शुरुआती भाव से ₹${saved} कम।`,
    summaryOpening: (deal) =>
      `आपने ₹${deal} प्रति ट्रिप पर सौदा किया। अगली बार थोड़ा कम भाव पूछिए।`,
    summaryWalkAway: (finalAsk) =>
      `इस बार सौदा नहीं हुआ। संतोष भाई का आख़िरी भाव ₹${finalAsk} प्रति ट्रिप था।`,
    summaryTurnLimit: (finalAsk) =>
      `आठ कोशिशों में सौदा तय नहीं हुआ। संतोष भाई का भाव ₹${finalAsk} प्रति ट्रिप पर टिका रहा।`,
  },
};

export const SCENES = {
  [VEGETABLE_STALL.id]: VEGETABLE_STALL,
  [AUTO_DRIVER.id]: AUTO_DRIVER,
};
export const SCENE_IDS = Object.keys(SCENES);
export const SCENE = VEGETABLE_STALL;
export const DEFAULT_SCENE_ID = SCENE.id;

/** Looks up a scene by id, returning null if it is not one of our scenes. */
export function getScene(sceneId) {
  return typeof sceneId === "string" && Object.prototype.hasOwnProperty.call(SCENES, sceneId)
    ? SCENES[sceneId]
    : null;
}

/**
 * Resolves a scene id or scene object to one of our scene definitions.
 * Anything unknown falls back to the original vegetable stall so older
 * fixtures and direct unit-test calls keep working.
 */
export function resolveScene(sceneRef) {
  if (typeof sceneRef === "string") return getScene(sceneRef) ?? SCENE;
  if (sceneRef && typeof sceneRef === "object") return getScene(sceneRef.id) ?? SCENE;
  return SCENE;
}
