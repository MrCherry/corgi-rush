import { Group } from "three";
import { CatView } from "./cat-view";
import { loadCatCoats } from "./cat-coat";
import { FlightView } from "./flight-view";
import { BiteCamera, FollowCamera, interiorWeight } from "./camera";
import { Tracks } from "./tracks";
import { Impact } from "./impact";
import { Props } from "./props";
import { Motion, steer } from "./motion";
import type { Match } from "./match";

export class BattleView extends Group {
  readonly rig = new FollowCamera();
  readonly biteCamera = new BiteCamera();
  readonly motion = new Motion();
  readonly flight = new FlightView();
  readonly cats = new CatView();
  readonly tracks = new Tracks();
  readonly hits = new Impact();
  readonly props = new Props();
  readonly steer = steer;
  readonly interiorWeight = interiorWeight;
  readonly coats = loadCatCoats();

  constructor() {
    super();
    this.visible = false;
    this.add(
      this.flight.group,
      this.cats.group,
      this.tracks,
      this.hits,
      this.props,
    );
  }

  start(match: Match) {
    this.visible = true;
    this.cats.start(match.cats);
    this.flight.group.visible = false;
    this.rig.reset();
    this.biteCamera.reset();
    this.props.reset();
    this.hits.reset();
    this.tracks.reset();
  }

  setReducedEffects(low: boolean) {
    this.props.setReducedEffects(low);
    if (low) this.tracks.reset();
  }
}
