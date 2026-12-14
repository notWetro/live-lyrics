import { describe, expect, it } from "vitest";
import { formatClock, formatRemaining, parseTargetTime, secondsUntil } from "@/domain/countdown";
import { entrySlides } from "@/domain/slides";

describe("countdown", () => {
  it("parses 24-hour and AM/PM times", () => {
    expect(parseTargetTime("10:00")).toBe("10:00");
    expect(parseTargetTime("9.30")).toBe("09:30");
    expect(parseTargetTime("10:00 PM")).toBe("22:00");
    expect(parseTargetTime("12:15 am")).toBe("00:15");
    expect(parseTargetTime("12pm")).toBe("12:00");
    expect(parseTargetTime("25:00")).toBeNull();
    expect(parseTargetTime("13:00 pm")).toBeNull();
  });
  it("counts down to the target and stops at zero", () => {
    const now = new Date(2026, 0, 1, 9, 55, 30);
    expect(secondsUntil("10:00", now)).toBe(270);
    expect(formatRemaining(270)).toBe("4:30");
    expect(formatRemaining(3723)).toBe("1:02:03");
    expect(secondsUntil("09:00", now)).toBe(0);
  });
  it("formats clocks as 24h or AM/PM", () => {
    expect(formatClock(14, 5, "24h")).toBe("14:05");
    expect(formatClock(14, 5, "12h")).toBe("2:05 PM");
    expect(formatClock(0, 0, "12h", 9)).toBe("12:00:09 AM");
  });
  it("gives a countdown entry one slide carrying its settings", () => {
    const slides = entrySlides({ id: "e", type: "countdown", title: "Start", target: "10:00", position: "bottom-right" }, {});
    expect(slides).toHaveLength(1);
    expect(slides[0]?.countdown).toEqual({ target: "10:00", position: "bottom-right" });
  });
});
