export const WHATSAPP_BUDGET_MESSAGE_COST_INR = 0.15;

export type WhatsAppBudgetState = "normal" | "warning" | "paused";

export function whatsappBudgetState(input: {
  used: number;
  warningLimit: number;
  pauseLimit: number;
  nextMessageCost?: number;
}): WhatsAppBudgetState {
  const used = Math.max(0, Number(input.used) || 0);
  const warningLimit = Math.max(0, Number(input.warningLimit) || 0);
  const pauseLimit = Math.max(0, Number(input.pauseLimit) || 0);
  const nextMessageCost = Math.max(
    0,
    Number(input.nextMessageCost ?? WHATSAPP_BUDGET_MESSAGE_COST_INR) || 0,
  );

  if (used + nextMessageCost > pauseLimit) return "paused";
  if (warningLimit > 0 && used >= warningLimit) return "warning";
  return "normal";
}

export function whatsappBudgetPercent(used: number, pauseLimit: number) {
  const limit = Number(pauseLimit);
  if (!Number.isFinite(limit) || limit <= 0) return 100;
  return Math.min(100, Math.max(0, (Number(used) / limit) * 100));
}
