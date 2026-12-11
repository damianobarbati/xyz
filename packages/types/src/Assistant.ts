import { z } from "zod";

export const questionLimit = 2000;
export const answerLimit = 8000;
export const historyLimit = 6;
export const conversationTtlSeconds = 30 * 60;

export const AssistantQuestionSchema = z.object({ message: z.string().trim().min(1).max(questionLimit) });

export const AssistantMessageSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: AssistantQuestionSchema.shape.message }),
  z.object({ role: z.literal("assistant"), content: z.string().min(1).max(answerLimit) }),
]);

export const AssistantRequestSchema = AssistantQuestionSchema.strict();

export const AssistantEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string().min(1).max(answerLimit) }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("error"), code: z.literal("ASSISTANT_UNAVAILABLE"), message: z.string() }),
]);

export type AssistantRequest = z.infer<typeof AssistantRequestSchema>;
export type AssistantMessage = z.infer<typeof AssistantMessageSchema>;
export type AssistantEvent = z.infer<typeof AssistantEventSchema>;
