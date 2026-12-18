export const AUTO_MODEL_ID: "auto";

export function isAutoSentinelSafe(models: import("../types").VeniceModel[]): boolean;

export function chooseAutoModel(
  models: import("../types").VeniceModel[],
  context: {
    imageCount?: number;
    needsCodeOrReasoning?: boolean;
    lessRestrictive?: boolean;
  }
): import("../types").AutoRouteResult;
