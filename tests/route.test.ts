import { expect, test } from "bun:test";
import { Route } from "../src/royale/online/route";

test("changes paths on sustained delay and ignores a single spike or small differences", () => {
  const route = new Route();
  function sample(seq: number, rtc: number, ws: number) {
    route.rtc.record(seq, rtc);
    route.ws.record(seq, ws);
    return route.choose(seq, true);
  }
  expect(sample(1, 10, 40)?.direct).toBe(true);
  sample(2, 10, 40);
  expect(sample(3, 120, 40)?.direct).toBe(true);
  expect(sample(4, 110, 40)).toEqual({ direct: false, ms: 40 });
  sample(5, 37, 40);
  expect(sample(6, 37, 40)?.direct).toBe(false);
  sample(7, 15, 40);
  expect(sample(8, 15, 40)).toEqual({ direct: true, ms: 15 });
  expect(route.choose(8, false)).toEqual({ direct: false, ms: 40 });
});

test("stops using a silent channel even if it still reports open", () => {
  const route = new Route();
  route.rtc.record(1, 2);
  for (let seq = 1; seq <= 4; seq++) route.ws.record(seq, 30);
  expect(route.choose(4, true)).toEqual({ direct: false, ms: 30 });
  expect(route.choose(7, true)).toBeNull();
});
