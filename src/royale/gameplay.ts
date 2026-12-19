import R from "@dimforge/rapier3d-compat";
import { Hud } from "./hud";
import { Match, still } from "./match";
import { step } from "./physics";
import { doorsOpen } from "./drop";

export async function prepareGame() {
  await R.init();
  return { Match, still, step, doorsOpen, hud: new Hud() };
}
