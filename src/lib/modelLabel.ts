import { formatRate } from "./pricing";
import type { VeniceModel } from "../types";

export function modelDetails(model: VeniceModel): string {
  const price = `${formatRate(model.pricing.inputPerMillionUsd)} in / ${formatRate(model.pricing.outputPerMillionUsd)} out`;
  const tags = [
    model.supportsVision ? "[vision]" : "",
    model.uncensored ? "[uncensored]" : "",
  ].filter(Boolean);
  return tags.length ? `${price}  ${tags.join(" ")}` : price;
}

export function modelOptionLabel(model: VeniceModel): string {
  return `${model.id} - ${modelDetails(model)}`;
}
