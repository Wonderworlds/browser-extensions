import {
  defineExtensionMessaging,
  type ExtensionMessagingConfig,
  type ExtensionSendMessageArgs,
  type ProtocolWithReturn,
  type RemoveListenerCallback,
} from "@webext-core/messaging";
import { type Browser, browser } from "wxt/browser";
import type { z } from "zod";

/** One message of a protocol: the schema of what is sent and of what is answered. */
export interface MessageSchema<
  TInput extends z.ZodType = z.ZodType,
  TOutput extends z.ZodType = z.ZodType,
> {
  input: TInput;
  output: TOutput;
}

export type ProtocolSchemas = Record<string, MessageSchema>;

export type MessageSender = Browser.runtime.MessageSender;

export type MessageHandler<M extends MessageSchema> = (
  data: z.output<M["input"]>,
  sender: MessageSender,
) => z.input<M["output"]> | Promise<z.input<M["output"]>>;

export interface ValidatedMessenger<S extends ProtocolSchemas> {
  /** Sends a message; the payload is validated before it leaves this context. */
  sendMessage<K extends keyof S & string>(
    type: K,
    data: z.input<S[K]["input"]>,
    ...args: ExtensionSendMessageArgs
  ): Promise<z.output<S[K]["output"]>>;
  /**
   * Registers the single handler for `type`. Incoming data and the handler's answer are both
   * validated, and messages from other extensions are rejected.
   */
  onMessage<K extends keyof S & string>(
    type: K,
    handler: MessageHandler<S[K]>,
  ): RemoveListenerCallback;
  removeAllListeners(): void;
}

export class UntrustedSenderError extends Error {
  constructor(senderId: string | undefined) {
    super(`Rejected message from untrusted sender "${senderId ?? "unknown"}"`);
    this.name = "UntrustedSenderError";
  }
}

/** A message is trusted only if it comes from this very extension. */
export function isTrustedSender(sender: MessageSender, extensionId: string): boolean {
  return sender.id === extensionId;
}

export interface DefineMessagingOptions extends ExtensionMessagingConfig {
  /**
   * Decides whether an incoming message may be handled.
   * Defaults to accepting only messages sent by this extension.
   */
  isTrusted?: (sender: MessageSender) => boolean;
}

/**
 * Defines a typed, runtime-validated message protocol from zod schemas.
 *
 * @example
 * export const messaging = defineMessaging({
 *   getCount: { input: z.undefined(), output: z.number().int() },
 * });
 * messaging.onMessage("getCount", () => 42);          // background
 * const count = await messaging.sendMessage("getCount", undefined); // popup
 */
export function defineMessaging<S extends ProtocolSchemas>(
  schemas: S,
  {
    isTrusted = (sender) => isTrustedSender(sender, browser.runtime.id),
    ...config
  }: DefineMessagingOptions = {},
): ValidatedMessenger<S> {
  // Untyped at this boundary on purpose: zod validation is what guarantees the types.
  const messenger =
    defineExtensionMessaging<Record<string, ProtocolWithReturn<unknown, unknown>>>(config);
  const schemaOf = (type: string): MessageSchema => {
    const schema = schemas[type];
    if (!schema) {
      throw new Error(`Unknown message type "${type}"`);
    }
    return schema;
  };

  return {
    async sendMessage(type, data, ...args) {
      const schema = schemaOf(type);
      const payload = schema.input.parse(data);
      const answer = await messenger.sendMessage(type, payload, ...args);
      return schema.output.parse(answer) as z.output<S[typeof type]["output"]>;
    },

    onMessage(type, handler) {
      const schema = schemaOf(type);
      return messenger.onMessage(type, async ({ data, sender }) => {
        if (!isTrusted(sender)) {
          throw new UntrustedSenderError(sender.id);
        }
        const input = schema.input.parse(data) as z.output<S[typeof type]["input"]>;
        const answer = await handler(input, sender);
        return schema.output.parse(answer);
      });
    },

    removeAllListeners: messenger.removeAllListeners,
  };
}
