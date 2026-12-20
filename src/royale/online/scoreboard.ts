import { names } from "../appearance";
import { icon, type Icon } from "../icons";
import type { Scores, Standing, Total } from "./protocol";

const periods = [
  ["last", "Last match"],
  ["session", "Session"],
  ["allTime", "All time"],
] as const;
type Period = keyof Scores;

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const twoDigits = (n: number) => String(n).padStart(2, "0");
  return twoDigits(Math.floor(seconds / 60)) + ":" + twoDigits(seconds % 60);
}

function getOutcome(row: Standing): [Icon, string] {
  switch (row.cause) {
    case null:
      return row.place === 1 ? ["crown", "Winner"] : ["down", "Out"];
    case -1:
      return ["storm", "Storm"];
    case -2:
      return ["cat", "House cat"];
    case -3:
      return ["chute", "Hard landing"];
    case -4:
      return ["down", "Fall"];
    default:
      return ["bite", row.killer ?? names[row.cause]];
  }
}

function addPlayer(
  tr: HTMLTableRowElement,
  rank: number,
  row: Standing | Total,
) {
  tr.classList.toggle("my-place", row.you);
  tr.insertCell().textContent = String(rank);
  const player = tr.insertCell();
  const name = document.createElement("bdi");
  name.textContent = row.name || ("slot" in row ? names[row.slot] : "");
  player.title = name.textContent;
  player.append(name);

  if (row.you || ("bot" in row && row.bot)) {
    const tag = document.createElement("small");
    tag.textContent = row.you ? "You" : "Bot";
    player.append(tag);
  }
}

function addResult(body: HTMLTableSectionElement, row: Standing) {
  const tr = body.insertRow();
  addPlayer(tr, row.place, row);
  tr.insertCell().textContent = formatTime(row.survived);
  tr.insertCell().textContent = String(row.kos);
  tr.insertCell().textContent = String(row.damage);

  const [image, label] = getOutcome(row);
  const cell = tr.insertCell();
  cell.className = "outcome";
  cell.title = label;
  cell.innerHTML = icon(image);
  const caption = document.createElement("bdi");
  caption.textContent = label;
  cell.append(caption);
}

function addTotal(body: HTMLTableSectionElement, row: Total, rank: number) {
  const tr = body.insertRow();
  addPlayer(tr, rank, row);
  for (const value of [
    row.games,
    row.wins,
    row.average.toFixed(1),
    row.kos,
    row.damage,
  ])
    tr.insertCell().textContent = String(value);
}

function buildTable(scores: Scores, period: Period) {
  const table = document.createElement("table");
  table.setAttribute(
    "aria-label",
    periods.find(([key]) => period === key)![1] + " standings",
  );
  const fields =
    period === "last"
      ? ["#", "Player", "Survived", "KOs", "Damage", "Eliminated by"]
      : ["#", "Player", "Games", "Wins", "Avg. place", "KOs", "Damage"];
  const header = table.createTHead().insertRow();
  for (const field of fields) {
    const th = document.createElement("th");
    th.textContent = field;
    header.append(th);
  }

  const body = table.createTBody();
  if (period === "last") scores.last.forEach((row) => addResult(body, row));
  else scores[period].forEach((row, i) => addTotal(body, row, i + 1));
  return table;
}

export function showBoard(panel: HTMLElement, scores: Scores) {
  const choices = document.createElement("div");
  choices.className = "score-tabs";
  const scroller = document.createElement("div");
  scroller.className = "standings-scroll";

  function select(period: Period) {
    for (const child of choices.children)
      child.setAttribute(
        "aria-pressed",
        String(child.getAttribute("data-period") === period),
      );
    scroller.dataset.period = period;
    scroller.replaceChildren(buildTable(scores, period));
    scroller.scrollTop = 0;
    if (!scores[period].length) {
      const empty = document.createElement("p");
      empty.textContent = "Finish an online match to see your results.";
      scroller.append(empty);
    }
  }

  for (const [period, label] of periods) {
    const button = document.createElement("button");
    button.textContent = label;
    button.dataset.period = period;
    button.onclick = () => select(period);
    choices.append(button);
  }
  panel.replaceChildren(choices, scroller);
  select(scores.last.length ? "last" : "allTime");
}
