import { describe, expect, it } from "vitest";
import { parseCaso, routeOf } from "./route";

describe("routeOf", () => {
  it("visor y subrutas van al visor", () => {
    expect(routeOf("/visor")).toBe("visor");
    expect(routeOf("/visor/")).toBe("visor");
    expect(routeOf("/visor/algo")).toBe("visor");
  });
  it("todo lo demás es la landing", () => {
    expect(routeOf("/")).toBe("landing");
    expect(routeOf("/visores")).toBe("landing");
    expect(routeOf("/otra")).toBe("landing");
  });
});

describe("parseCaso", () => {
  it("acepta ids conocidos", () => {
    expect(parseCaso("?caso=gannon-2024")).toBe("gannon-2024");
    expect(parseCaso("?x=1&caso=jul-2012")).toBe("jul-2012");
  });
  it("rechaza ausentes o desconocidos", () => {
    expect(parseCaso("")).toBeNull();
    expect(parseCaso("?caso=")).toBeNull();
    expect(parseCaso("?caso=carrington-1859")).toBeNull();
  });
});
