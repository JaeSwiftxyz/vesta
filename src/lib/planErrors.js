const restrictions = new Set(["PRO_ONLY_MODEL", "MODEL_REQUIRES_PRO", "MODEL_NOT_IN_PLAN"]);

export function isPlanError(payload) {
  return restrictions.has(payload?.error?.code ?? payload?.code ?? payload?.error);
}

export class PlanError extends Error {
  constructor() {
    super("This model requires a paid Venice plan. Choose another model or switch to Auto.");
  }
}
