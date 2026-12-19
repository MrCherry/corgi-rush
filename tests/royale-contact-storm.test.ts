import { beforeAll } from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { testStormRounds } from "./royale-contact-storm";

beforeAll(async () => {
  await R.init();
});

testStormRounds(2);
