// ============================================================
// 1. SETTINGS
// ============================================================
const SAVE_NAME = "game-picker";
const FAVOURITE_CHANCE = 3; // a favourite is 3 times as likely to win
const SPIN_TIME = 4500;     // milliseconds
const TILES_IN_REEL = 44;
const WINNING_TILE = 38;    // which tile the reel stops on

const COLORS = ["#7fd29a", "#f2b544", "#e98a6b", "#79c3d6", "#e9e2cf", "#cbd85f", "#eda0ae", "#9dbbee"];

// Change these to the games you and your friends play
const START_GAMES = [
  { name: "Minecraft", min: 1, max: 8, minutes: 90, favourite: false },
  { name: "Rocket League", min: 1, max: 4, minutes: 30, favourite: false },
  { name: "Among Us", min: 4, max: 15, minutes: 30, favourite: false },
  { name: "Valorant", min: 1, max: 5, minutes: 45, favourite: false },
  { name: "CS2", min: 1, max: 5, minutes: 45, favourite: false },
  { name: "It Takes Two", min: 2, max: 2, minutes: 120, favourite: false },
  { name: "Lethal Company", min: 1, max: 4, minutes: 60, favourite: false },
  { name: "Fortnite", min: 1, max: 4, minutes: 45, favourite: false },
  { name: "Phasmophobia", min: 1, max: 4, minutes: 20, favourite: false },
  { name: "Overwatch", min: 1, max: 5, minutes: 45, favourite: false },
  { name: "League of Legends", min: 1, max: 5, minutes: 45, favourite: false },
  { name: "Apex Legends", min: 1, max: 3, minutes: 30, favourite: false },
  { name: "GTA Online", min: 1, max: 30, minutes: 90, favourite: false },
  { name: "R.E.P.O.", min: 1, max: 6, minutes: 60, favourite: false },
  { name: "PEAK", min: 1, max: 4, minutes: 60, favourite: false },
  { name: "Stardew Valley", min: 1, max: 8, minutes: 90, favourite: false },
  { name: "Gartic Phone", min: 4, max: 30, minutes: 30, favourite: false },
];

// ============================================================
// 2. DATA: everything the app remembers
// ============================================================
let games = loadGames();
let skipped = [];       // games someone said "not tonight" to
let lastWinner = null;
let spinning = false;
let sharedGames = [];   // games from a link a friend sent

// Saved lists and links can contain anything, so make sure a game is usable
function cleanGame(raw) {
  const limit = (value, low, high, backup) => {
    const number = Math.round(Number(value)) || backup;
    return Math.min(high, Math.max(low, number));
  };
  const min = limit(raw.min, 1, 99, 1);
  return {
    name: String(raw.name || "").trim().slice(0, 40),
    min: min,
    max: limit(raw.max ?? raw.maxPlayers, min, 99, 4),
    minutes: limit(raw.minutes, 5, 600, 60),
    favourite: raw.favourite === true,
    wins: limit(raw.wins, 0, 99999, 0),
  };
}

function cleanList(list) {
  return list.slice(0, 100).map(cleanGame).filter((game) => game.name !== "");
}

function loadGames() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_NAME));
    return cleanList(saved || START_GAMES);
  } catch (error) {
    return cleanList(START_GAMES);
  }
}

function saveGames() {
  try {
    localStorage.setItem(SAVE_NAME, JSON.stringify(games));
  } catch (error) {
    console.warn("Could not save your games", error);
  }
}

// ============================================================
// 3. FIND THINGS ON THE PAGE
// ============================================================
const find = (id) => document.getElementById(id);

const players = find("players");
const reel = document.querySelector(".reel");
const strip = find("strip");
const winnerText = find("winner");
const infoText = find("info");
const spinButton = find("spin");
const skipButton = find("skip");
const list = find("list");
const newName = find("newName");
const newMin = find("newMin");
const newMax = find("newMax");
const newMinutes = find("newMinutes");
const toast = find("toast");
const customTime = find("customTime");
const customMinutes = find("customMinutes");

// ============================================================
// 4. RULES: which games can win?
// ============================================================
function playerCount() {
  return Math.max(1, Number(players.value) || 1);
}

function timeLimit() {
  return Number(document.querySelector('input[name="time"]:checked').value);
}

// Enough room for everyone, enough people to play, and short enough
function fits(game) {
  return game.max >= playerCount() && game.min <= playerCount() && game.minutes <= timeLimit();
}

function possibleGames() {
  return games.filter((game) => fits(game) && !skipped.includes(game));
}

function randomFrom(array) {
  return array[Math.floor(Math.random() * array.length)];
}

// Like a raffle: every game gets 1 ticket, favourites get more
function chooseWinner() {
  let options = possibleGames();
  if (options.length > 1) {
    options = options.filter((game) => game !== lastWinner);
  }
  const tickets = [];
  for (const game of options) {
    const amount = game.favourite ? FAVOURITE_CHANCE : 1;
    for (let i = 0; i < amount; i++) {
      tickets.push(game);
    }
  }
  return randomFrom(tickets);
}

// ============================================================
// 4b. PICTURES from the RAWG games database
// ============================================================
const RAWG_KEY = "7ce62d74418b4fb1b70db6fe54fc47c2";
const IMAGE_SAVE_NAME = "game-picker-images";
let images = loadImages(); // { "minecraft": "https://...jpg", "my own game": null }
let loadingImages = false;

function loadImages() {
  try {
    return JSON.parse(localStorage.getItem(IMAGE_SAVE_NAME)) || {};
  } catch (error) {
    return {};
  }
}

function saveImages() {
  try {
    localStorage.setItem(IMAGE_SAVE_NAME, JSON.stringify(images));
  } catch (error) {
    console.warn("Could not save the pictures", error);
  }
}

// Short names people use, and the full name RAWG knows the game by
const NICKNAMES = {
  "cs2": "Counter-Strike 2",
  "lol": "League of Legends",
  "gta online": "Grand Theft Auto V",
};

// Ask RAWG for the best match, and return its picture (or null if there is none)
async function fetchImage(name) {
  const search = NICKNAMES[name.toLowerCase()] || name;
  const url = "https://api.rawg.io/api/games?key=" + RAWG_KEY + "&page_size=5&search_precise=true&search=" + encodeURIComponent(search);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("RAWG answered with status " + response.status);
  }
  const data = await response.json();

  // "R.E.P.O." and "repo" both become "repo"
  const simple = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const withPicture = data.results.filter((game) => game.background_image);
  const exact = withPicture.find((game) => simple(game.name) === simple(search));
  const best = exact || withPicture[0];
  return best ? best.background_image : null;
}

// Look up every game we don't have a picture for yet, all at the same time
async function loadMissingImages() {
  if (loadingImages || RAWG_KEY === "PASTE_YOUR_KEY_HERE") {
    return;
  }
  const missing = games.filter((game) => !(game.name.toLowerCase() in images));
  if (missing.length === 0) {
    return;
  }
  loadingImages = true;

  // Start every lookup at once, then wait until all of them are done
  await Promise.all(missing.map(async (game) => {
    try {
      images[game.name.toLowerCase()] = await fetchImage(game.name);
    } catch (error) {
      console.warn("Could not get a picture for " + game.name, error);
    }
  }));

  loadingImages = false;
  saveImages();
  // Only redraw the reel if it isn't spinning or showing a winner
  if (!spinning && !reel.classList.contains("done")) {
    drawWaitingReel();
  }

  // Someone may have added a game while we were busy: look that one up too
  const addedMeanwhile = games.some((game) => !(game.name.toLowerCase() in images) && !missing.includes(game));
  if (addedMeanwhile) {
    loadMissingImages();
  }
}

// ============================================================
// 5. DRAWING
// ============================================================
function make(tag, className, text = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// Turn a name into a number. The same name always gives the same number
function numberFromName(name) {
  let total = 0;
  for (let i = 0; i < name.length; i++) {
    total = total * 31 + name.charCodeAt(i);
    total = total % 1000000; // keeps the number from growing too big
  }
  return total;
}

// The same name always gets the same colour, even if the list changes
function colorOf(game) {
  return COLORS[numberFromName(game.name.toLowerCase()) % COLORS.length];
}

function describe(game) {
  const people = game.min === game.max ? game.max : game.min + "-" + game.max;
  return people + (game.max === 1 ? " player, " : " players, ") + game.minutes + " min";
}

function makeTile(game) {
  const tile = make("div", "tile", game.name);
  tile.style.backgroundColor = colorOf(game);

  // Long words like "Phasmophobia" don't fit at full size
  const longestWord = Math.max(...game.name.split(" ").map((word) => word.length));
  if (longestWord > 10) {
    tile.classList.add("long-name");
  }

  const image = images[game.name.toLowerCase()];
  if (image) {
    tile.style.backgroundImage = 'url("' + image + '")';
    tile.classList.add("has-image");
  }
  return tile;
}

// How far to move the strip so that a tile is under the marker
function positionOf(tileNumber) {
  const style = getComputedStyle(document.documentElement);
  const tile = parseFloat(style.getPropertyValue("--tile"));
  const gap = parseFloat(style.getPropertyValue("--gap"));
  return -(tileNumber * (tile + gap) + tile / 2);
}

function moveStrip(x) {
  strip.style.transform = "translateX(" + x + "px)";
}

// Fill the reel with games before anyone has pressed Spin
function drawWaitingReel() {
  const options = possibleGames();
  reel.classList.remove("done");
  strip.replaceChildren();
  for (let i = 0; i < 24 && options.length > 0; i++) {
    strip.append(makeTile(options[i % options.length]));
  }
  moveStrip(positionOf(12));

  if (games.length === 0) {
    winnerText.textContent = "No games yet";
    infoText.textContent = "Add your first one below.";
  } else if (options.length === 0) {
    winnerText.textContent = "Nothing fits";
    infoText.textContent = skipped.some(fits)
      ? "You've skipped everything that fits. Bring one back below."
      : "Try more time or a different number of players.";
  } else {
    winnerText.textContent = "Ready when you are";
    infoText.textContent = options.length === 1 ? "1 game fits tonight." : options.length + " games fit tonight.";
  }
  spinButton.textContent = "Spin";
  spinButton.disabled = options.length === 0;
  skipButton.hidden = true;
}

function makeRow(game) {
  const isSkipped = skipped.includes(game);
  const row = make("li", fits(game) && !isSkipped ? "" : "no-match");

  const swatch = make("div", "swatch");
  swatch.style.background = colorOf(game);

  // "1 time" but "2 times"
  let word = "times";
  if (game.wins === 1) {
    word = "time";
  }

  const details = make("div", "details");
  details.append(make("strong", "", game.name), make("span", "", describe(game) + ", won " + game.wins + " " + word + (isSkipped ? ", not tonight" : "")));

  const star = make("button", "star", game.favourite ? "★" : "☆");
  star.title = "Favourites win more often";
  star.setAttribute("aria-label", "Favourite " + game.name);
  star.setAttribute("aria-pressed", game.favourite);
  star.addEventListener("click", () => toggleFavourite(game));

  const last = make("button", isSkipped ? "plain" : "remove", isSkipped ? "Bring back" : "Remove");
  last.setAttribute("aria-label", last.textContent + " " + game.name);
  last.addEventListener("click", () => (isSkipped ? bringBack(game) : removeGame(game)));

  row.append(swatch, details, star, last);
  return row;
}

function drawList() {
  list.replaceChildren(...games.map(makeRow));
  find("count").textContent = possibleGames().length + " of " + games.length + " fit tonight";
  find("share").disabled = games.length === 0;
}

// Everything that changes the games or the choices ends here
function update() {
  saveGames();
  drawList();
  drawWaitingReel();
  loadMissingImages();
}

// ============================================================
// 6. THE SPIN
// ============================================================
async function spin() {
  if (spinning || possibleGames().length === 0) {
    return;
  }
  const winner = chooseWinner();
  const options = possibleGames();
  setSpinning(true);

  // Fill the reel with random games, and put the winner where it will stop
  reel.classList.remove("done");
  const tiles = [];
  for (let i = 0; i < TILES_IN_REEL; i++) {
    tiles.push(makeTile(i === WINNING_TILE ? winner : randomFrom(options)));
  }
  strip.replaceChildren(...tiles);

  // Stop a little off centre, so it feels like it could have gone either way
  const stop = positionOf(WINNING_TILE) + (Math.random() - 0.5) * 110;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!calm) {
    const animation = strip.animate(
      [{ transform: "translateX(" + positionOf(3) + "px)" }, { transform: "translateX(" + stop + "px)" }],
      { duration: SPIN_TIME, easing: "cubic-bezier(0.1, 0.75, 0.12, 1)", fill: "forwards" }
    );
    await animation.finished;
    animation.cancel();
  }
  moveStrip(stop);

  tiles[WINNING_TILE].classList.add("won");
  reel.classList.add("done");
  lastWinner = winner;
  winner.wins = winner.wins + 1;
  saveGames();
  drawList();
  setSpinning(false);
  winnerText.textContent = winner.name;
  infoText.textContent = describe(winner);
  spinButton.textContent = "Spin again";
  skipButton.hidden = false;
}

// Nothing can be changed while the reel is moving
function setSpinning(value) {
  spinning = value;
  for (const element of document.querySelectorAll("button, input")) {
    element.disabled = value;
  }
  if (value) {
    winnerText.textContent = "Spinning...";
    infoText.textContent = "No take-backs.";
    skipButton.hidden = true;
  } else {
    spinButton.focus({ preventScroll: true });
  }
}

// ============================================================
// 7. CHANGING THE LIST
// ============================================================
function skipWinner() {
  skipped.push(lastWinner);
  update();
  spin();
}

function bringBack(game) {
  skipped = skipped.filter((other) => other !== game);
  update();
}

function toggleFavourite(game) {
  game.favourite = !game.favourite;
  saveGames();
  drawList();
  // The row was redrawn, so put the keyboard focus back on its star
  list.children[games.indexOf(game)].querySelector(".star").focus();
}

function removeGame(game) {
  const place = games.indexOf(game);
  games.splice(place, 1);
  update();
  showToast("Removed " + game.name, () => {
    games.splice(place, 0, game);
    update();
  });
}

function hasGame(name) {
  return games.some((game) => game.name.toLowerCase() === name.toLowerCase());
}

function addGame(event) {
  event.preventDefault(); // stops the page from reloading
  const game = cleanGame({
    name: newName.value,
    min: newMin.value,
    max: newMax.value,
    minutes: newMinutes.value,
  });
  if (game.name === "") {
    return;
  }
  if (hasGame(game.name)) {
    showToast(game.name + " is already on the list");
    return;
  }
  games.unshift(game);
  update();
  showToast("Added " + game.name);
  newName.value = "";
  newName.focus();
}

// Max players can't be lower than min players
function checkPlayers() {
  const wrong = Number(newMax.value) < Number(newMin.value);
  newMax.setCustomValidity(wrong ? "Max players must be at least min players." : "");
}

// ============================================================
// 8. SHARING: the whole list is packed into the link
// ============================================================
function makeLink() {
  const small = games.map((game) => [game.name, game.min, game.max, game.minutes]);
  return location.href.split("#")[0] + "#list=" + encodeURIComponent(JSON.stringify(small));
}

async function shareList() {
  const link = makeLink();
  try {
    await navigator.clipboard.writeText(link);
    showToast("Link copied. Send it to your friends!");
  } catch (error) {
    prompt("Copy this link:", link);
  }
}

// Did someone open a link with a list in it?
function readLink() {
  if (!location.hash.startsWith("#list=")) {
    return;
  }
  try {
    const small = JSON.parse(decodeURIComponent(location.hash.slice(6)));
    const all = cleanList(small.map(([name, min, max, minutes]) => ({ name, min, max, minutes })));
    sharedGames = all.filter((game) => !hasGame(game.name));
  } catch (error) {
    showToast("That link didn't work. Ask for a new one.");
    closeShared();
    return;
  }
  if (sharedGames.length === 0) {
    showToast("You already have every game from that link");
    closeShared();
    return;
  }
  const amount = sharedGames.length === 1 ? "1 game" : sharedGames.length + " games";
  find("sharedText").textContent = "A friend shared a list with " + amount + " you don't have.";
  find("shared").hidden = false;
}

function addShared() {
  for (const game of sharedGames) {
    if (!hasGame(game.name)) {
      games.push(game);
    }
  }
  closeShared();
  update();
  showToast("Added your friend's games");
}

function closeShared() {
  sharedGames = [];
  find("shared").hidden = true;
  history.replaceState(null, "", location.href.split("#")[0]);
}

// ============================================================
// 9. SMALL MESSAGES
// ============================================================
let toastTimer;

function showToast(text, undoAction) {
  find("toastText").textContent = text;
  find("undo").hidden = !undoAction;
  find("undo").onclick = () => {
    undoAction();
    toast.hidden = true;
  };
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 6000);
}

// ============================================================
// 10. START
// ============================================================
// Custom time: typing in the box picks it and sets how many minutes it means
function useCustomTime() {
  const minutes = Math.min(600, Math.max(5, Math.round(Number(customMinutes.value)) || 45));
  customTime.value = minutes;
  customTime.checked = true;
  update();
}

function changePlayers(amount) {
  players.value = Math.min(99, Math.max(1, playerCount() + amount));
  update();
}

find("fewer").addEventListener("click", () => changePlayers(-1));
find("more").addEventListener("click", () => changePlayers(1));
players.addEventListener("input", update);
players.addEventListener("change", () => changePlayers(0));
document.querySelector(".times").addEventListener("change", update);
spinButton.addEventListener("click", spin);
skipButton.addEventListener("click", skipWinner);
find("form").addEventListener("submit", addGame);
newMin.addEventListener("input", checkPlayers);
newMax.addEventListener("input", checkPlayers);
find("share").addEventListener("click", shareList);
find("addShared").addEventListener("click", addShared);
find("ignoreShared").addEventListener("click", closeShared);
window.addEventListener("hashchange", readLink);
customMinutes.addEventListener("focus", useCustomTime);
customMinutes.addEventListener("input", useCustomTime);
customMinutes.addEventListener("change", () => (customMinutes.value = customTime.value));

update();
readLink();