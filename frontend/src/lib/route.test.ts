import { describe, expect, it } from "vitest";
import { parseCaso, parseSat, routeOf } from "./route";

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

describe("parseSat", () => {
  it("lee un NORAD válido", () => {
    expect(parseSat("?sat=25544")).toBe(25544);
    expect(parseSat("?caso=gannon-2024&sat=20580")).toBe(20580);
  });
  it("ignora valores inválidos", () => {
    expect(parseSat("")).toBeNull();
    expect(parseSat("?sat=abc")).toBeNull();
    expect(parseSat("?sat=-1")).toBeNull();
  });
});
