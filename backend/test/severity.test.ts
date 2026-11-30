import { describe, expect, it } from "vitest";
import { severityForIncident } from "../src/shared/severity";

describe("MVP severity rule", () => {
  it("uses the documented category baselines", () => {
    expect(severityForIncident("flooding_drains", 0, false)).toBe("serious");
    expect(severityForIncident("sewage", 0, false)).toBe("serious");
    expect(severityForIncident("polluted_stream", 0, false)).toBe("moderate");
  });

  it("raises severity for three confirmations or a nearby repeat, capped at critical", () => {
    expect(severityForIncident("polluted_stream", 3, false)).toBe("serious");
    expect(severityForIncident("polluted_stream", 0, true)).toBe("serious");
    expect(severityForIncident("sewage", 3, true)).toBe("critical");
    expect(severityForIncident("flooding_drains", 99, false)).toBe("critical");
  });
});
