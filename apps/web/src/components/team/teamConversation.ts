import type { OrchestrationV2ThreadProjection } from "@compose/contracts";

export const goalMarker = "\n\nFounder’s goal: ";
export function founderText(text: string) {
  const offset = text.startsWith("You are the Chief of Staff.") ? text.lastIndexOf(goalMarker) : -1;
  return offset < 0 ? text : text.slice(offset + goalMarker.length);
}

export interface ChatLine {
  id: string;
  founder: boolean;
  text: string;
  streaming: boolean;
}

export function chiefConversation(
  projection: Pick<OrchestrationV2ThreadProjection, "messages" | "visibleTurnItems"> | undefined,
) {
  const lines: ChatLine[] = [];
  if (!projection) return lines;
  const messages = new Map(projection.messages.map((m) => [m.id, m]));
  const rendered = new Set<string>();
  for (const { item } of projection.visibleTurnItems) {
    if (item.type !== "user_message" && item.type !== "assistant_message") continue;
    const message = messages.get(item.messageId);
    if (rendered.has(item.messageId)) continue;
    rendered.add(item.messageId);
    if (message?.notification || message?.delegatedCompletion) continue;
    if (
      item.type === "user_message" &&
      (item.createdBy !== "user" ||
        item.senderThreadId ||
        item.linkedSender ||
        item.scheduledTaskId ||
        item.idleCompaction)
    )
      continue;
    const text = item.text || message?.text || "";
    if (!text.trim()) continue;
    lines.push({
      id: item.messageId,
      founder: item.type === "user_message",
      text,
      streaming: item.type === "assistant_message" && item.streaming,
    });
  }
  // A dispatch can arrive on the message stream before its timeline item.
  for (const message of messages.values()) {
    if (
      rendered.has(message.id) ||
      !message.text.trim() ||
      message.notification ||
      message.delegatedCompletion ||
      message.role === "system"
    )
      continue;
    if (
      message.role === "user" &&
      (message.createdBy !== "user" ||
        message.senderThreadId ||
        message.linkedSender ||
        message.scheduledTaskId ||
        message.idleCompaction)
    )
      continue;
    lines.push({
      id: message.id,
      founder: message.role === "user",
      text: message.text,
      streaming: message.streaming,
    });
  }
  return lines;
}

export function chiefMessage(lines: readonly ChatLine[], context: string, text: string) {
  const prior = lines.findLast(
    (line) => line.founder && line.text.startsWith("You are the Chief of Staff."),
  );
  return prior?.text.startsWith(context + goalMarker) ? text : context + goalMarker + text;
}
