const explicitLabel = /(?:^|[^\p{L}\p{N}])(?:uncensored|abliterated)(?=$|[^\p{L}\p{N}])/iu;
const restrictedLabel = /\b(?:not|non)[\s_-]+(?:uncensored|abliterated)\b/i;
const uncensoredTraits = new Set(["uncensored", "most_uncensored", "abliterated"]);

export function isUncensored(model) {
  return model.uncensored === true || model.abliterated === true ||
    (model.traits ?? []).some(trait => uncensoredTraits.has(trait)) ||
    [model.id, model.name].some(label => explicitLabel.test(label || "") && !restrictedLabel.test(label || ""));
}
