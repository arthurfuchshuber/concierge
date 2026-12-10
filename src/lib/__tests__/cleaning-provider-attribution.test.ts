import { describe, expect, it } from "vitest";
import { resolveCleaningProviderId } from "../cleaning-provider-attribution";

describe("cleaning value goes to the linked provider, not to who clicked Finalizar", () => {
  it("office staff finished a cleaning on Esther's property: it counts for Esther", () => {
    expect(
      resolveCleaningProviderId({ assignedProviderId: null, propertyProviderId: "esther", doneByProviderId: null }),
    ).toBe("esther");
  });
  it("a one-off assignment wins over the property's default provider", () => {
    expect(
      resolveCleaningProviderId({ assignedProviderId: "maria", propertyProviderId: "esther", doneByProviderId: "esther" }),
    ).toBe("maria");
  });
  it("the property's provider wins over a different provider who clicked", () => {
    expect(
      resolveCleaningProviderId({ assignedProviderId: null, propertyProviderId: "esther", doneByProviderId: "maria" }),
    ).toBe("esther");
  });
  it("with no link at all, a registered provider who finished it keeps it", () => {
    expect(
      resolveCleaningProviderId({ assignedProviderId: null, propertyProviderId: null, doneByProviderId: "esther" }),
    ).toBe("esther");
  });
  it("no link and finished by staff: no provider", () => {
    expect(
      resolveCleaningProviderId({ assignedProviderId: null, propertyProviderId: null, doneByProviderId: null }),
    ).toBeNull();
  });
});
