import { Button, Form, Input, Spinner } from "nano-ux";
import * as React from "react";
import { useForm } from "react-hook-form";
import useSWRMutation from "swr/mutation";

import {
  type AssistantMessage,
  AssistantQuestionSchema,
  type AssistantRequest,
  AssistantRequestSchema,
  answerLimit,
  conversationTtlSeconds,
  historyLimit,
  questionLimit,
} from "types/Assistant.ts";

import { readAssistantEvents } from "#web/components/assistantStream.ts";
import { ENV } from "#web/env.ts";

type AssistantProps = {
  className?: string;
};

type Question = { message: string };
type Transcript = { messages: AssistantMessage[]; expiresAt: number };
const unavailable = "The assistant is unavailable. Try again later.";

export const Assistant = ({ className }: AssistantProps) => {
  const [conversation, setConversation] = React.useState<Transcript | null>(null);
  const messages = conversation ? conversation.messages : [];
  const [pending, setPending] = React.useState("");
  const [reply, setReply] = React.useState("");
  const active = React.useRef(false);
  const transcript = React.useRef<HTMLDivElement>(null);
  const form = useForm<Question>({ mode: "onTouched", reValidateMode: "onChange", defaultValues: { message: "" } });

  const {
    setFocus,
    setError,
    clearErrors,
    resetField,
    formState: { errors, isSubmitting },
  } = form;

  React.useEffect(() => {
    setFocus("message");
  }, [setFocus]);

  React.useEffect(() => {
    if (transcript.current && (conversation || pending || reply)) {
      transcript.current.scrollTop = transcript.current.scrollHeight;
    }
  }, [conversation, pending, reply]);

  React.useEffect(() => {
    if (!conversation) return;

    const timer = window.setTimeout(() => {
      setConversation((current) => (current === conversation ? null : current));
    }, conversation.expiresAt - Date.now());

    return () => window.clearTimeout(timer);
  }, [conversation]);

  const mutation = useSWRMutation("/assistant/chat", async (path, { arg }: { arg: AssistantRequest }) => {
    if (!ENV) throw new Error(unavailable);

    const response = await fetch(new URL(path, ENV.API_URL), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(AssistantRequestSchema.parse(arg)),
    });

    if (!response.ok) {
      if (response.status === 401) throw new Error("Your session expired. Reload the page to sign in.");

      if (response.status === 429) throw new Error("Too many questions. Wait and try again later.");

      throw new Error(unavailable);
    }

    if (!response.body) throw new Error(unavailable);

    let text = "";

    for await (const event of readAssistantEvents(response.body)) {
      if (event.type === "text") {
        text += event.text;

        if (text.length > answerLimit) throw new Error(unavailable);

        setReply(text);
      }

      if (event.type === "error") throw new Error(unavailable);

      if (event.type === "done" && text.trim()) {
        const result = { text };
        return result;
      }
    }

    throw new Error(unavailable);
  });

  const handleSubmit = async ({ message }: Question) => {
    if (active.current) return;

    const parsed = AssistantQuestionSchema.safeParse({ message });

    if (!parsed.success) {
      setError("message", { message: `Enter a question with up to ${questionLimit} characters.` });
      return;
    }

    const question = parsed.data.message;

    active.current = true;
    clearErrors();
    setPending(question);
    setReply("");

    try {
      const { text } = await mutation.trigger({ message: question });
      const completedAt = Date.now();

      setConversation((current) => {
        const previous = current && current.expiresAt > completedAt ? current.messages : [];

        const exchange: AssistantMessage[] = [
          { role: "user", content: question },
          { role: "assistant", content: text },
        ];

        const result = {
          messages: [...previous, ...exchange].slice(-historyLimit),
          expiresAt: completedAt + conversationTtlSeconds * 1000,
        };

        return result;
      });

      resetField("message");
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : unavailable });
    } finally {
      active.current = false;
      setPending("");
      setReply("");
      setFocus("message");
    }
  };

  const content = (
    <section className={className} aria-label="XYZ assistant">
      <div
        ref={transcript}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-layer p-4 sm:p-6"
        role="log"
        aria-label="Messages"
        aria-live="polite"
      >
        {!conversation && !pending && <p className="text-sm text-fg-muted">Ask about the XYZ API or local setup.</p>}
        {messages.map((turn, index) => (
          <article
            key={`${index}:${turn.role}`}
            className="w-fit max-w-[90%] rounded-xl bg-surface px-4 py-3 shadow-sm data-[own=true]:ml-auto data-[own=true]:bg-success-surface sm:max-w-[80%]"
            data-own={turn.role === "user"}
          >
            <strong className="text-xs font-semibold">{turn.role === "user" ? "You" : "XYZ assistant"}</strong>
            <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap text-fg">{turn.content}</p>
          </article>
        ))}
        {!!pending && (
          <p className="ml-auto w-fit max-w-[90%] rounded-xl bg-success-surface px-4 py-3 text-sm break-words whitespace-pre-wrap">
            {pending}
          </p>
        )}
        {!!pending && (
          <div aria-live="off" aria-busy="true">
            {!reply && <Spinner centered={false} size="sm" label="Preparing reply" />}
            {!!reply && <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{reply}</p>}
          </div>
        )}
      </div>
      <Form className="flex items-center gap-3 bg-layer p-3 sm:px-4" form={form} onSubmit={handleSubmit}>
        <Input
          className="min-w-0 flex-1 text-base"
          name="message"
          aria-label="Question"
          aria-invalid={!!errors.message}
          aria-describedby="assistant-message-error"
          error=""
          type="text"
          placeholder="Ask about XYZ"
          required
          maxLength={questionLimit}
          autoComplete="off"
          readOnly={isSubmitting}
          rules={{
            required: `Enter a question with up to ${questionLimit} characters.`,
            maxLength: { value: questionLimit, message: `Use up to ${questionLimit} characters.` },
          }}
        />
        <Button type="submit" disabled={isSubmitting}>
          Send
        </Button>
      </Form>
      {errors.message && (
        <p id="assistant-message-error" className="px-4 py-2 text-sm text-danger" role="alert">
          {errors.message.message}
        </p>
      )}
      {errors.root && (
        <p className="px-4 py-2 text-sm text-danger" role="alert">
          {errors.root.message}
        </p>
      )}
    </section>
  );

  return content;
};
