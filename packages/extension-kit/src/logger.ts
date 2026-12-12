export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface Logger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  /** Returns a logger whose prefix is `parent:child`. */
  child(scope: string): Logger;
}

export interface LoggerOptions {
  /** Messages below this level are dropped. Defaults to `debug` in dev and `warn` in production. */
  minLevel?: LogLevel;
  /** Output target, injectable for tests. Defaults to `console`. */
  sink?: Pick<Console, LogLevel>;
}

const isProduction = (): boolean => {
  const env = import.meta.env as { PROD?: boolean | string } | undefined;
  return env?.PROD === true || env?.PROD === "true";
};

/**
 * Creates a scoped logger: `createLogger("background").info("ready")` prints `[background] ready`.
 * Use it instead of `console.*` so production builds stay quiet.
 */
export function createLogger(scope: string, options: LoggerOptions = {}): Logger {
  const minLevel = options.minLevel ?? (isProduction() ? "warn" : "debug");
  const sink = options.sink ?? console;
  const prefix = `[${scope}]`;

  const emit =
    (level: LogLevel) =>
    (...args: unknown[]): void => {
      if (LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[minLevel]) {
        sink[level](prefix, ...args);
      }
    };

  return {
    debug: emit("debug"),
    info: emit("info"),
    warn: emit("warn"),
    error: emit("error"),
    child: (child) => createLogger(`${scope}:${child}`, { minLevel, sink }),
  };
}
