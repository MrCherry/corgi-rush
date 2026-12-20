export interface Profile {
  name: string;
  coat: number;
  bandana: number;
  sex: "male" | "female";
  ears: "up" | "left" | "right";
}
export interface Room {
  id: string;
  region: number;
  bots: boolean;
  players: Profile[];
  startsAt: number;
}
export interface Round {
  version?: number;
  room: Room;
  slot: number;
  seed: number;
}
export interface RoundResult {
  slot: number;
  kos: number;
  damage: number;
  survived: number;
  cause: number | null;
  bot: boolean;
}
export interface Standing extends RoundResult {
  name: string;
  place: number;
  killer?: string;
  you: boolean;
}
export interface Total {
  key: string;
  name: string;
  games: number;
  wins: number;
  places: number;
  average: number;
  kos: number;
  damage: number;
  you: boolean;
}
export interface RoundSummary {
  room: string;
  round: number;
  last: Standing[];
  seats: { key: number; player: string }[];
}
export interface Scores {
  last: Standing[];
  session: Total[];
  allTime: Total[];
}
export interface Link {
  routes(): { direct: number; relay: number };
  list(): void;
  create(region: number, bots: boolean, seconds?: number): void;
  join(id: string): void;
  restart(): void;
  report(rows: RoundResult[]): void;
  leave(): void;
  close(): void;
  send(to: number, data: ArrayBuffer): void;
  getDirectMask?(): number;
  broadcast(data: ArrayBuffer, reliable?: boolean, recipients?: number): void;
}
export type Latency = { direct: boolean; ms: number } | null;
export interface Callbacks {
  onScores?(scores: Scores): void;
  onIntermission?(delay: number | null, animationMs: number): void;
  latency?(rows: Latency[]): void;
  rooms(rooms: Room[]): void;
  room(room: Room | null, slot: number): void;
  start(round: Round): void;
  packet(from: number, data: ArrayBuffer): void;
  departed(slot: number): void;
  error(message: string): void;
  closed(): void;
}
