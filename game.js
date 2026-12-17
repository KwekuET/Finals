var boardEl = document.getElementById("board");
var statusEl = document.getElementById("gameStatus");
var hoverChip = document.getElementById("hoverChip");
var banner = document.getElementById("banner");
var cheatBar = document.getElementById("cheatBar");
var playersEl = document.getElementById("gamePlayers");

const ROWS = 6;
const COLS = 7;
const CELL = 64;
const PAD = 10;

let gameMode = null;
let gameCount = 0;
let inGame = false;
let gameState = null;
let seenEvents = 0;
let gameFinished = false;
let busy = false;
let hoverCol = 3;
let targeting = null;
let flashCount = 0;

let pvpSocket = null;
let pingTimer = null;
let quietChecks = 0;

let updateList = [];
let updating = false;

async function startGame(mode) {
    await leaveCurrentGame();
    gameCount++;
    gameMode = mode;
    inGame = true;
    gameState = null;
    seenEvents = 0;
    gameFinished = false;
    busy = false;
    targeting = null;
    updateList = [];
    updating = false;

    banner.classList.add("hidden");
    playersEl.innerHTML = "";
    cheatBar.classList.add("hidden");
    applyUpgrades();
    drawBoard([[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]], [0, 0, 0, 0, 0, 0, 0], null);
    moveHover(3);
    hoverChip.classList.add("off");
    showScreen("game");
    setStatus("Starting game...");

    if (mode === "cpu") {
        let data = await api("POST", "/api/cpu/start");
        if (data === null || data.error) {
            setStatus("Can't reach the server. Check your internet connection.", true);
            inGame = false;
            return;
        }
        newGameInfo(data);
    } else {
        connectPvP();
    }
}

function gameInProgress() {
    return inGame && !gameFinished && gameState !== null && gameState.status === "active";
}

async function leaveCurrentGame() {
    if (!inGame) return;
    if (gameMode === "pvp") {
        if (!gameFinished) sendToServer({ type: "leave" });
        stopPvP();
    } else if (!gameFinished) {
        await api("POST", "/api/cpu/leave");
    }
    inGame = false;
    gameState = null;
}

function stopGame() {
    stopPvP();
    inGame = false;
    gameState = null;
}

function connectPvP() {
    let url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
    pvpSocket = new WebSocket(url);
    quietChecks = 0;

    pvpSocket.onopen = function () {
        sendToServer({ type: "join" });
    };

    pvpSocket.onmessage = function (event) {
        quietChecks = 0;
        const msg = JSON.parse(event.data);
        if (msg.type === "state") {
            newGameInfo(msg.game);
        } else if (msg.type === "pong") {
            if (statusEl.classList.contains("warn")) updateStatus();
        } else if (msg.type === "error") {
            busy = false;
            setStatus(msg.message, true);
        }
    };

    pvpSocket.onclose = function () {
        if (inGame && !gameFinished) connectionLost();
    };

    pingTimer = setInterval(checkConnection, 2000);
}

function sendToServer(msg) {
    msg.token = token;
    if (pvpSocket !== null && pvpSocket.readyState === WebSocket.OPEN) {
        pvpSocket.send(JSON.stringify(msg));
    }
}

function checkConnection() {
    sendToServer({ type: "ping" });
    quietChecks++;
    if (quietChecks >= 6) {
        connectionLost();
    } else if (quietChecks >= 2) {
        setStatus("Connection lost... trying to reconnect", true);
    }
}

function connectionLost() {
    if (gameFinished) return;
    gameFinished = true;
    stopPvP();
    showResult({ status: "disrupted" });
}

function stopPvP() {
    clearInterval(pingTimer);
    pingTimer = null;
    if (pvpSocket !== null) {
        pvpSocket.onclose = null;
        pvpSocket.close();
        pvpSocket = null;
    }
}

function newGameInfo(view) {
    updateList.push(view);
    if (!updating) showNextUpdate();
}

function showNextUpdate() {
    if (updateList.length === 0) {
        updating = false;
        return;
    }
    updating = true;
    let view = updateList.shift();
    showUpdate(view, showNextUpdate);
}

function showUpdate(view, done) {
    if (!inGame || gameFinished) {
        done();
        return;
    }
    if (view.status === "waiting") {
        gameState = view;
        setStatus("Waiting for another player to join... (on another device or browser, " +
            "log in to a different account and pick Live PvP Battle)");
        done();
        return;
    }

    let firstUpdate = gameState === null || gameState.players === null;
    gameState = view;
    if (firstUpdate) showPlayers();
    playEvents(view, gameCount, done);
}

function playEvents(view, thisGame, done) {
    if (thisGame !== gameCount) return;
    if (seenEvents >= view.events.length) {
        busy = false;
        drawBoard(view.board, view.frozen, view.winCells);
        updateStatus();
        if ((view.status === "over" || view.status === "disrupted") && !gameFinished) {
            gameFinished = true;
            stopPvP();
            showResult(view);
            refreshAccount();
        }
        done();
        return;
    }
    let event = view.events[seenEvents];
    busy = true;
    animateEvent(event, function () {
        if (thisGame !== gameCount) return;
        seenEvents++;
        if (event.type !== "end") drawBoard(event.board, event.frozen, null);
        playEvents(view, thisGame, done);
    });
}

function chipHtml(player, extraClass, id) {
    let glow = player.glow ? " glow" : "";
    let idText = id ? ' id="' + id + '"' : "";
    return '<div class="chip' + glow + " " + extraClass + '"' + idText + ' style="background-color: ' +
        player.color + '"><b>' + player.symbol + "</b></div>";
}

function getCell(row, col) {
    return document.getElementById("cell-" + row + "-" + col);
}

function isWinCell(winCells, row, col) {
    if (winCells === null) return false;
    for (let cell of winCells) {
        if (cell[0] === row && cell[1] === col) return true;
    }
    return false;
}

function drawBoard(board, frozen, winCells) {
    let html = "";
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            html += '<div class="cell" id="cell-' + r + "-" + c + '" onclick="cellClicked(' + r + ", " + c +
                ')" onmouseover="moveHover(' + c + ')"><div class="hole"></div>';
            if (board[r][c] !== 0) {
                let win = isWinCell(winCells, r, c) ? "win" : "";
                html += chipHtml(gameState.players[board[r][c] - 1], win);
            }
            html += "</div>";
        }
    }
    for (let c = 0; c < COLS; c++) {
        if (frozen[c] > 0) {
            html += '<div class="ice" style="left: ' + (PAD + c * CELL) + 'px" onclick="cellClicked(0, ' + c +
                ')" onmouseover="moveHover(' + c + ')"><b>Frozen (' + frozen[c] + ")</b></div>";
        }
    }
    boardEl.innerHTML = html;
}

function showPlayers() {
    let html = "";
    for (let i = 0; i < 2; i++) {
        let p = gameState.players[i];
        let you = gameState.me === i + 1 ? " (you)" : "";
        html += '<div class="player" id="player' + (i + 1) + '"><div class="chip mini" style="background-color: ' +
            p.color + '"><b>' + p.symbol + "</b></div><b>" + p.name + you + "</b></div>";
    }
    playersEl.innerHTML = html;

    let me = gameState.players[gameState.me - 1];
    hoverChip.style.backgroundColor = me.color;
    hoverChip.innerHTML = "<b>" + me.symbol + "</b>";
    if (me.glow) hoverChip.classList.add("glow");
    else hoverChip.classList.remove("glow");
}

function setStatus(text, warning) {
    statusEl.textContent = text;
    if (warning) statusEl.classList.add("warn");
    else statusEl.classList.remove("warn");
}

function updateStatus() {
    if (gameState === null || gameState.status !== "active" || gameFinished) return;
    let myTurn = gameState.turn === gameState.me;

    document.getElementById("player1").classList.remove("turn");
    document.getElementById("player2").classList.remove("turn");
    document.getElementById("player" + gameState.turn).classList.add("turn");

    let text;
    if (targeting === "bomb") text = "Bomb: click one of the computer's chips to blow it up";
    else if (targeting === "clear") text = "Clear Column: click a column to clear it";
    else if (targeting === "freeze") text = "Freeze: click a column to freeze it";
    else if (myTurn) text = "Your turn!";
    else if (gameMode === "cpu") text = "Computer is thinking...";
    else text = "Opponent's turn...";
    if (gameState.opponentLagging) text += " (opponent's connection is slow...)";
    setStatus(text);

    if (myTurn && targeting === null) hoverChip.classList.remove("off");
    else hoverChip.classList.add("off");
    showCheatBar();
}

function moveHover(col) {
    if (col < 0) col = 0;
    if (col > COLS - 1) col = COLS - 1;
    hoverCol = col;
    hoverChip.style.left = (PAD + col * CELL + 6) + "px";
}

function cellClicked(row, col) {
    if (targeting !== null) pickTarget(row, col);
    else dropMyChip(col);
}

async function dropMyChip(col) {
    if (gameState === null || gameState.status !== "active" || busy || gameFinished) return;
    if (gameState.turn !== gameState.me) {
        setStatus("Wait for your turn!", true);
        return;
    }
    if (gameState.board[0][col] !== 0 || gameState.frozen[col] > 0) {
        refuseColumn(col);
        return;
    }

    busy = true;
    hoverChip.classList.add("off");
    if (gameMode === "pvp") {
        if (pvpSocket === null || pvpSocket.readyState !== WebSocket.OPEN) {
            busy = false;
            setStatus("Connection lost - your move wasn't sent.", true);
            return;
        }
        sendToServer({ type: "move", col: col });
        return;
    }

    let data = await api("POST", "/api/cpu/move", { col: col });
    if (data === null) {
        busy = false;
        setStatus("Connection lost - your move wasn't sent. Try again.", true);
        return;
    }
    if (data.error) {
        busy = false;
        setStatus(data.error, true);
        return;
    }
    newGameInfo(data);
}

window.addEventListener("keydown", function (event) {
    if (!inGame || document.getElementById("screen-game").classList.contains("hidden")) return;
    let key = event.key.toLowerCase();

    if (key === "escape" && targeting !== null) {
        cancelCheat();
    } else if (key === "arrowleft" || key === "a") {
        moveHover(hoverCol - 1);
    } else if (key === "arrowright" || key === "d") {
        moveHover(hoverCol + 1);
    } else if (key === "arrowdown" || key === "s" ||
        ((key === "enter" || key === " ") && event.target === document.body)) {
        if (targeting === "bomb") return;
        cellClicked(0, hoverCol);
    }
});

function showCheatBar() {
    if (gameMode !== "cpu" || gameState === null || gameState.status !== "active") {
        cheatBar.classList.add("hidden");
        return;
    }
    cheatBar.classList.remove("hidden");

    if (targeting !== null) {
        cheatBar.innerHTML = '<button class="btn btn-red" onclick="cancelCheat()">Cancel ' + itemName(targeting) + "</button>";
        return;
    }
    let myTurn = gameState.turn === gameState.me && !busy;
    let html = "";
    for (let id of CHEATS) {
        let count = account.cheats[id];
        let disabled = (count === 0 || !myTurn) ? " disabled" : "";
        html += '<button class="btn btn-alt" onclick="useCheat(\'' + id + '\')"' + disabled + ">" +
            itemName(id) + " (" + count + ")</button>";
    }
    cheatBar.innerHTML = html;
}

function useCheat(type) {
    if (type === "undo") {
        sendCheat("undo", null, null);
        return;
    }
    targeting = type;
    boardEl.classList.add("targeting");
    updateStatus();
}

function cancelCheat() {
    targeting = null;
    boardEl.classList.remove("targeting");
    updateStatus();
}

function pickTarget(row, col) {
    let type = targeting;
    cancelCheat();
    sendCheat(type, row, col);
}

async function sendCheat(type, row, col) {
    if (busy) return;
    busy = true;
    let data = await api("POST", "/api/cpu/cheat", { type: type, row: row, col: col });
    if (data === null) {
        busy = false;
        setStatus("Connection lost - try again.", true);
        return;
    }
    if (data.error) {
        busy = false;
        updateStatus();
        alert(data.error);
        return;
    }
    account.cheats[type]--;
    newGameInfo(data);
}

function slideChip(chip, fromY, time) {
    chip.style.transform = "translate(0px, " + fromY + "px)";
    setTimeout(function () {
        chip.style.transition = "transform " + time + "ms ease-in";
        chip.style.transform = "translate(0px, 0px)";
    }, 30);
}

function animateEvent(event, done) {
    if (event.type === "drop") {
        let pause = event.p === gameState.me ? 0 : 350;
        setTimeout(function () {
            getCell(event.row, event.col).innerHTML += chipHtml(gameState.players[event.p - 1], "", "falling");
            let chip = document.getElementById("falling");
            let time = 300 + event.row * 60;
            slideChip(chip, -((event.row + 1) * CELL + PAD), time);
            setTimeout(done, time + 80);
        }, pause);
    } else if (event.type === "undo") {
        for (let cell of event.cells) {
            let chip = getCell(cell[0], cell[1]).querySelector(".chip");
            if (chip !== null) chip.classList.add("float-away");
        }
        setTimeout(done, 650);
    } else if (event.type === "bomb") {
        boardEl.innerHTML += '<div class="boom" style="left: ' + (PAD + event.col * CELL) + "px; top: " +
            (PAD + event.row * CELL) + 'px"></div>';
        getCell(event.row, event.col).querySelector(".chip").classList.add("explode");
        setTimeout(function () {
            drawBoard(event.board, event.frozen, null);
            for (let r = 1; r <= event.row; r++) {
                let chip = getCell(r, event.col).querySelector(".chip");
                if (chip !== null) slideChip(chip, -CELL, 300);
            }
            setTimeout(done, 350);
        }, 650);
    } else if (event.type === "clear") {
        let delay = 0;
        for (let i = event.cells.length - 1; i >= 0; i--) {
            let cell = event.cells[i];
            let chip = getCell(cell[0], cell[1]).querySelector(".chip");
            chip.style.animationDelay = delay + "ms";
            chip.classList.add("spin-away");
            setTimeout(function () { chip.style.display = "none"; }, delay + 580);
            delay += 100;
        }
        setTimeout(done, 600 + delay);
    } else if (event.type === "freeze") {
        boardEl.innerHTML += '<div class="ice grow" style="left: ' + (PAD + event.col * CELL) + 'px"></div>';
        setTimeout(done, 800);
    } else {
        done();
    }
}

function refuseColumn(col) {
    flashCount++;
    let id = "flash" + flashCount;
    let text = gameState.frozen[col] > 0 ? "Frozen!" : "Full!";
    boardEl.innerHTML += '<div class="flash" id="' + id + '" style="left: ' + (PAD + col * CELL) + 'px"><b>' + text + "</b></div>";
    setTimeout(function () {
        let flash = document.getElementById(id);
        if (flash !== null) flash.style.display = "none";
    }, 700);

    boardEl.classList.add("shake");
    hoverChip.classList.add("no");
    setTimeout(function () {
        boardEl.classList.remove("shake");
        hoverChip.classList.remove("no");
    }, 400);
}

function showResult(view) {
    let title;
    let detail;
    let lost = false;

    if (view.status === "disrupted") {
        title = "Connection Lost";
        detail = "This game was cancelled and doesn't count for anyone.";
    } else if (view.winner === 0) {
        title = "It's a Draw!";
        detail = "The board is full.";
    } else if (view.winner === view.me) {
        title = "You Win!";
        detail = (view.reason === "forfeit" ? "Your opponent left the game. " : "") + "+50 coins";
    } else {
        title = "You Lose";
        lost = true;
        if (view.reason === "forfeit") detail = "You left the game (forfeit).";
        else if (gameMode === "cpu") detail = "The computer connected four.";
        else detail = "Your opponent connected four.";
    }

    banner.innerHTML = "<h2>" + title + "</h2><p>" + detail + "</p>" +
        '<button class="btn" onclick="startGame(\'' + gameMode + '\')">Play Again</button> ' +
        '<button class="btn btn-alt" onclick="goMenu()">Main Menu</button>';
    banner.className = "banner slide-in";
    if (lost) banner.classList.add("lose");

    hoverChip.classList.add("off");
    cheatBar.classList.add("hidden");
    setStatus(title, lost);
}
