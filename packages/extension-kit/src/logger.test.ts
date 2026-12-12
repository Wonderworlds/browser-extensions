import { describe, expect, mock, test } from "bun:test";
import { createLogger } from "./logger";

const makeSink = () => ({ debug: mock(), info: mock(), warn: mock(), error: mock() });

describe("createLogger", () => {
  test("prefixes messages with the scope", () => {
    const sink = makeSink();
    createLogger("popup", { sink }).info("ready", 1);
    expect(sink.info).toHaveBeenCalledWith("[popup]", "ready", 1);
  });

  test("drops messages below minLevel", () => {
    const sink = makeSink();
    const log = createLogger("bg", { sink, minLevel: "warn" });
    log.debug("x");
    log.info("x");
    log.warn("y");
    expect(sink.debug).not.toHaveBeenCalled();
    expect(sink.info).not.toHaveBeenCalled();
    expect(sink.warn).toHaveBeenCalledTimes(1);
  });

  test("child loggers nest the scope and keep options", () => {
    const sink = makeSink();
    createLogger("bg", { sink, minLevel: "error" }).child("alarms").error("boom");
    createLogger("bg", { sink, minLevel: "error" }).child("alarms").warn("ignored");
    expect(sink.error).toHaveBeenCalledWith("[bg:alarms]", "boom");
    expect(sink.warn).not.toHaveBeenCalled();
  });
});
