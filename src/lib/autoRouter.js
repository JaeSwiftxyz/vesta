// Vesta's own local router for the "Auto" model option. This runs entirely
// on the device, synchronously, against the model list Vesta already fetched
// from Venice (GET /models). It makes no network call of its own and does
// not use Venice's Decisions API.
//
// Why this exists: Venice's public chat API does not expose the website's
// own Auto router (the "default"/"app_default" style ids resolve to a
// single concrete model on Venice's side). This file is Vesta's replacement
// for Phase 1, covering text and vision routing only. See the Phase 1 plan
// for what is intentionally out of scope (image generation/editing, a
// price ceiling for anything other than text, and the Decisions API).

// The reserved model id value meaning "let Auto pick a model". Chosen
// because real Venice model ids are lowercase slugs with hyphens and
// Venice has never documented a model literally named "auto", but callers
// must still call isAutoSentinelSafe() before trusting that assumption,
// since Venice's catalog can change at any time.
export const AUTO_MODEL_ID = "auto";

// Returns false if any model Venice actually reports is literally named
// "auto", which would collide with the sentinel value Vesta uses to mean
// "Auto is selected". Callers should fall back to treating Auto as
// unavailable (and tell the user plainly) rather than silently picking the
// wrong thing if this ever returns false.
export function isAutoSentinelSafe(models) {
  return !(Array.isArray(models) ? models : []).some((model) => model?.id === AUTO_MODEL_ID);
}

function isPrivateTier(model) {
  return model?.privacy === "private";
}

function isVisionCapable(model) {
  return Boolean(model?.supportsVision);
}

function supportsMultipleImages(model) {
  return Boolean(model?.capabilities?.supportsMultipleImages);
}

// Code/reasoning eligibility uses only Venice's own documented capability
// booleans (optimizedForCode, supportsReasoning). No keyword guessing, no
// invented trait meanings, matching the Phase 1 decision to route only on
// explicit capability fields plus the existing isUncensored heuristic.
function isCodeOrReasoningCapable(model) {
  const caps = model?.capabilities || {};
  return Boolean(caps.optimizedForCode || caps.supportsReasoning);
}

function isLessRestrictive(model) {
  return Boolean(model?.uncensored);
}

function rate(model, field) {
  const value = model?.pricing?.[field];
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

// Cheapest input rate first, output rate as a tiebreaker. Models with
// missing/invalid pricing sort last, never first, so Auto never prefers an
// "unknown cost" model over one with a known, real price.
function byCheapest(a, b) {
  const inputDelta = rate(a, "inputPerMillionUsd") - rate(b, "inputPerMillionUsd");
  if (inputDelta !== 0) return inputDelta;
  return rate(a, "outputPerMillionUsd") - rate(b, "outputPerMillionUsd");
}

/**
 * Resolve Auto to one concrete Venice model id.
 *
 * @param {Array} models - The normalized Venice model list (VeniceModel[]).
 * @param {{
 *   imageCount?: number,
 *   needsCodeOrReasoning?: boolean,
 *   lessRestrictive?: boolean,
 * }} context - imageCount is the total image count across the whole
 *   conversation plus any pending attachment, not just the newest message,
 *   since Venice keeps history images only for models with
 *   supportsMultipleImages. needsCodeOrReasoning and lessRestrictive are
 *   explicit user toggles, both default to false, never guessed from text.
 * @returns {{ modelId: string | null, reason: string }}
 */
export function chooseAutoModel(models, context) {
  const list = Array.isArray(models) ? models : [];
  const imageCount = Number.isFinite(context?.imageCount) ? context.imageCount : 0;
  const needsCodeOrReasoning = Boolean(context?.needsCodeOrReasoning);
  const lessRestrictive = Boolean(context?.lessRestrictive);

  let eligible = list.filter(isPrivateTier);
  if (!eligible.length) {
    return {
      modelId: null,
      reason: "Auto could not find a model that fits this request. Venice did not report any private model for this account. Pick a model yourself.",
    };
  }

  if (imageCount > 0) {
    const vision = eligible.filter(isVisionCapable);
    if (!vision.length) {
      return {
        modelId: null,
        reason:
          "Auto could not find a model that fits this request. Venice did not report a private model that can read images. Pick a model yourself, or remove the images.",
      };
    }
    if (imageCount >= 2) {
      const multiImage = vision.filter(supportsMultipleImages);
      eligible = multiImage.length ? multiImage : vision;
    } else {
      eligible = vision;
    }
  }

  if (needsCodeOrReasoning) {
    const focused = eligible.filter(isCodeOrReasoningCapable);
    if (!focused.length) {
      return {
        modelId: null,
        reason:
          "Auto could not find a model that fits this request. Venice did not report a private model suited to code or reasoning. Turn off that option, or pick a model yourself.",
      };
    }
    eligible = focused;
  }

  if (lessRestrictive) {
    const relaxed = eligible.filter(isLessRestrictive);
    if (!relaxed.length) {
      return {
        modelId: null,
        reason:
          "Auto could not find a model that fits this request. Venice did not report a private, less-restrictive model. Turn off that option, or pick a model yourself.",
      };
    }
    eligible = relaxed;
  }

  const [chosen] = [...eligible].sort(byCheapest);
  if (!chosen) {
    return { modelId: null, reason: "Auto could not find a model that fits this request. Pick a model yourself." };
  }
  return {
    modelId: chosen.id,
    reason: `Auto picked ${chosen.id}, the least expensive private model that fits this request.`,
  };
}
