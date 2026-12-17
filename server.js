const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const app = express();
const web_files = express.static(path.join(__dirname, "public"));
app.use(web_files);

const server = http.createServer(app);
const websocket = new WebSocketServer({ server });

const USERS_FILE = path.join(__dirname, "data", "users.json");

fs.mkdir(path.join(__dirname, "data"), function (error) {
    fs.mkdir(path.join(__dirname, "data", "accounts"), function (error) {
        try {
            fs.readFileSync(USERS_FILE);
        } catch (error) {
            fs.writeFileSync(USERS_FILE, "[]");
        }
    });
});

function readUsers() {
    return JSON.parse(fs.readFileSync(USERS_FILE));
}

function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function findUser(username) {
    for (let user of readUsers()) {
        if (user.username.toLowerCase() === username.toLowerCase()) return user;
    }
    return null;
}

function accountFile(username) {
    return path.join(__dirname, "data", "accounts", username.toLowerCase() + ".json");
}

function loadAccount(username) {
    return JSON.parse(fs.readFileSync(accountFile(username)));
}

function saveAccount(account) {
    fs.writeFileSync(accountFile(account.username), JSON.stringify(account, null, 2));
}

async function readBody(req) {
    let body = "";
    for await (const chunk of req) {
        body += chunk;
    }
    if (body === "") return {};
    return JSON.parse(body);
}

function sendData(res, object) {
    res.send(JSON.stringify(object));
}

const WIN_REWARD = 50;
const COLORS = ["#e53935", "#fdd835", "#43a047", "#8e24aa", "#fb8c00", "#ec407a"];
const SYMBOLS = ["", "★", "♥", "♦", "♠", "♣", "☾", "✿",
    "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
    "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"];
const CHEATS = ["undo", "bomb", "clear", "freeze"];

const STORE = [
    { id: "board_ocean", name: "Ocean Board", type: "aesthetic", category: "board", price: 100, desc: "Teal board color" },
    { id: "board_midnight", name: "Midnight Board", type: "aesthetic", category: "board", price: 150, desc: "Dark purple board" },
    { id: "board_gold", name: "Gold Board", type: "aesthetic", category: "board", price: 250, desc: "Gold board color" },
    { id: "bg_sunset", name: "Sunset Background", type: "aesthetic", category: "background", price: 100, desc: "Orange background" },
    { id: "bg_space", name: "Space Background", type: "aesthetic", category: "background", price: 150, desc: "Dark blue background" },
    { id: "chip_glow", name: "Glowing Chips", type: "aesthetic", category: "chips", price: 120, desc: "Your chips glow" },
    { id: "undo", name: "Undo", type: "cheat", price: 60, desc: "Take back your last move (and the computer's reply)" },
    { id: "bomb", name: "Bomb", type: "cheat", price: 80, desc: "Blow up one of the computer's chips" },
    { id: "clear", name: "Clear Column", type: "cheat", price: 100, desc: "Empty an entire column" },
    { id: "freeze", name: "Freeze", type: "cheat", price: 50, desc: "Freeze a column for the next 4 turns" }
];

function findItem(id) {
    for (let item of STORE) {
        if (item.id === id) return item;
    }
    return null;
}

function leaderboard() {
    let list = [];
    for (let user of readUsers()) {
        let account = loadAccount(user.username);
        let row = { username: account.username, wins: account.wins, losses: account.losses };
        let spot = 0;
        while (spot < list.length && list[spot].wins >= row.wins) spot++;
        list.splice(spot, 0, row);
    }
    for (let i = 0; i < list.length; i++) {
        if (i > 0 && list[i].wins === list[i - 1].wins) list[i].rank = list[i - 1].rank;
        else list[i].rank = i + 1;
    }
    return list;
}

function accountInfo(account) {
    for (let row of leaderboard()) {
        if (row.username === account.username) account.rank = row.rank;
    }
    return account;
}

let tokens = {};

function makeToken(username) {
    let token = Math.random().toString(16) + Math.random().toString(16);
    tokens[token] = username;
    return token;
}

function checkLogin(req, res, next) {
    let username = tokens[req.query.token];
    if (!username) {
        sendData(res, { error: "Not logged in", loggedOut: true });
        return;
    }
    req.username = username;
    next();
}

app.post("/api/create", async function (req, res) {
    let body = await readBody(req);
    let username = String(body.username || "");
    let password = String(body.password || "");

    if (username === "" || password === "") {
        sendData(res, { error: "Username and password are required." });
        return;
    }
    if (username.match(/^[A-Za-z0-9_]{3,16}$/) === null) {
        sendData(res, { error: "Username must be 3-16 letters, numbers or underscores (no spaces)." });
        return;
    }
    if (!COLORS.includes(body.chipColor)) {
        sendData(res, { error: "Please pick a chip color." });
        return;
    }
    if (!SYMBOLS.includes(body.chipSymbol)) {
        sendData(res, { error: "Please pick a chip symbol." });
        return;
    }
    if (findUser(username) !== null) {
        sendData(res, { error: "That username is already taken." });
        return;
    }

    let account = {
        username: username,
        chipColor: body.chipColor,
        chipSymbol: body.chipSymbol,
        wins: 0,
        losses: 0,
        draws: 0,
        coins: 0,
        owned: [],
        enabled: [],
        cheats: { undo: 0, bomb: 0, clear: 0, freeze: 0 }
    };
    saveAccount(account);

    let users = readUsers();
    users.push({ username: username, password: password });
    saveUsers(users);

    sendData(res, { token: makeToken(username), account: accountInfo(account) });
});

app.post("/api/login", async function (req, res) {
    let body = await readBody(req);
    let user = findUser(String(body.username || ""));

    if (user === null || user.password !== body.password) {
        sendData(res, { error: "Incorrect username or password." });
        return;
    }
    sendData(res, { token: makeToken(user.username), account: accountInfo(loadAccount(user.username)) });
});

app.post("/api/logout", checkLogin, function (req, res) {
    try {
        leaveGame(req.username);
        saveAccount(loadAccount(req.username));
        delete tokens[req.query.token];
        sendData(res, { ok: true });
    } catch (error) {
        sendData(res, { error: "Could not save account data." });
    }
});

app.get("/api/account", checkLogin, function (req, res) {
    sendData(res, accountInfo(loadAccount(req.username)));
});

app.post("/api/account/style", checkLogin, async function (req, res) {
    let body = await readBody(req);
    let account = loadAccount(req.username);
    if (COLORS.includes(body.chipColor)) account.chipColor = body.chipColor;
    if (SYMBOLS.includes(body.chipSymbol)) account.chipSymbol = body.chipSymbol;
    saveAccount(account);
    sendData(res, accountInfo(account));
});

app.get("/api/leaderboard", checkLogin, function (req, res) {
    sendData(res, leaderboard());
});

app.get("/api/store", checkLogin, function (req, res) {
    sendData(res, STORE);
});

app.post("/api/store/buy", checkLogin, async function (req, res) {
    let body = await readBody(req);
    let item = findItem(body.itemId);
    let account = loadAccount(req.username);

    if (item === null) {
        sendData(res, { error: "Unknown item." });
        return;
    }
    if (item.type === "aesthetic" && account.owned.includes(item.id)) {
        sendData(res, { error: "You already own " + item.name + "." });
        return;
    }
    if (account.coins < item.price) {
        sendData(res, { error: "Not enough coins! " + item.name + " costs " + item.price + " and you have " + account.coins + "." });
        return;
    }

    account.coins = account.coins - item.price;
    if (item.type === "aesthetic") account.owned.push(item.id);
    else account.cheats[item.id] = account.cheats[item.id] + 1;
    saveAccount(account);
    sendData(res, accountInfo(account));
});

app.post("/api/inventory/toggle", checkLogin, async function (req, res) {
    let body = await readBody(req);
    let item = findItem(body.itemId);
    let account = loadAccount(req.username);

    if (item === null || !account.owned.includes(item.id)) {
        sendData(res, { error: "You don't own that item." });
        return;
    }

    if (account.enabled.includes(item.id)) {
        account.enabled.splice(account.enabled.indexOf(item.id), 1);
    } else {
        let keep = [];
        for (let id of account.enabled) {
            if (findItem(id).category !== item.category) keep.push(id);
        }
        keep.push(item.id);
        account.enabled = keep;
    }
    saveAccount(account);
    sendData(res, accountInfo(account));
});

const ROWS = 6;
const COLS = 7;
const QUIET_LIMIT = 5;

let games = [];
let activeGame = {};

function copy(thing) {
    return JSON.parse(JSON.stringify(thing));
}

function dropRow(board, col) {
    for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r][col] === 0) return r;
    }
    return -1;
}

function findWin(board, p) {
    let directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            for (let d of directions) {
                let cells = [];
                for (let k = 0; k < 4; k++) {
                    let rr = r + d[0] * k;
                    let cc = c + d[1] * k;
                    if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[rr][cc] !== p) break;
                    cells.push([rr, cc]);
                }
                if (cells.length === 4) return cells;
            }
        }
    }
    return null;
}

function boardFull(board) {
    for (let c = 0; c < COLS; c++) {
        if (board[0][c] === 0) return false;
    }
    return true;
}

function playableCols(game) {
    let cols = [];
    for (let c = 0; c < COLS; c++) {
        if (dropRow(game.board, c) !== -1 && game.frozen[c] === 0) cols.push(c);
    }
    if (cols.length === 0 && !boardFull(game.board)) {
        game.frozen = [0, 0, 0, 0, 0, 0, 0];
        return playableCols(game);
    }
    return cols;
}

function addEvent(game, event) {
    event.board = copy(game.board);
    event.frozen = copy(game.frozen);
    game.events.push(event);
}

function createGame(mode, player1, player2) {
    let game = {
        mode: mode,
        status: mode === "cpu" ? "active" : "waiting",
        players: [player1, player2],
        board: [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]],
        turn: 1,
        frozen: [0, 0, 0, 0, 0, 0, 0],
        history: [],
        events: [],
        winner: null,
        winCells: null,
        reason: null,
        quiet: [0, 0],
        sockets: [null, null]
    };
    games.push(game);
    activeGame[player1] = game;
    return game;
}

function removeGame(game) {
    let spot = games.indexOf(game);
    if (spot !== -1) games.splice(spot, 1);
}

function playerNumber(game, username) {
    if (game.players[0] === username) return 1;
    if (game.players[1] === username) return 2;
    return 0;
}

function playerInfo(name, otherColor) {
    if (name === "CPU") {
        let color = otherColor === COLORS[1] ? COLORS[0] : COLORS[1];
        return { name: "Computer", color: color, symbol: "C", glow: false };
    }
    let account = loadAccount(name);
    let color = account.chipColor;
    if (color === otherColor) {
        color = COLORS[0] === otherColor ? COLORS[1] : COLORS[0];
    }
    return { name: account.username, color: color, symbol: account.chipSymbol, glow: account.enabled.includes("chip_glow") };
}

function finishGame(game, winner, reason) {
    game.status = "over";
    game.winner = winner;
    game.reason = reason;
    for (let i = 0; i < 2; i++) {
        let name = game.players[i];
        if (name === null || name === "CPU") continue;
        let account = loadAccount(name);
        if (winner === 0) {
            account.draws++;
        } else if (winner === i + 1) {
            account.wins++;
            account.coins = account.coins + WIN_REWARD;
        } else {
            account.losses++;
        }
        saveAccount(account);
    }
    addEvent(game, { type: "end" });
    setTimeout(function () { removeGame(game); }, 600000);
}

function checkForWinner(game, justMoved) {
    let other = justMoved === 1 ? 2 : 1;
    for (let p of [justMoved, other]) {
        let cells = findWin(game.board, p);
        if (cells !== null) {
            game.winCells = cells;
            finishGame(game, p, "connect4");
            return true;
        }
    }
    if (boardFull(game.board)) {
        finishGame(game, 0, "draw");
        return true;
    }
    return false;
}

function dropChip(game, p, col) {
    let row = dropRow(game.board, col);
    game.board[row][col] = p;
    game.history.push({ row: row, col: col, p: p });

    for (let c = 0; c < COLS; c++) {
        if (game.frozen[c] > 0) game.frozen[c]--;
    }
    addEvent(game, { type: "drop", row: row, col: col, p: p });

    if (!checkForWinner(game, p)) {
        game.turn = p === 1 ? 2 : 1;
    }
}

function computerMove(game) {
    let cols = playableCols(game);

    function winningColumn(p) {
        for (let c of cols) {
            let test = copy(game.board);
            test[dropRow(test, c)][c] = p;
            if (findWin(test, p) !== null) return c;
        }
        return -1;
    }

    let col = winningColumn(2);
    if (col === -1 && Math.random() < 0.5) col = winningColumn(1);
    if (col === -1) col = cols[Math.floor(Math.random() * cols.length)];
    dropChip(game, 2, col);
}

function gameView(game, username) {
    let me = playerNumber(game, username);
    let view = {
        mode: game.mode,
        status: game.status,
        me: me,
        turn: game.turn,
        board: game.board,
        frozen: game.frozen,
        winner: game.winner,
        winCells: game.winCells,
        reason: game.reason,
        events: game.events,
        players: null,
        opponentLagging: false
    };
    if (game.status !== "waiting") {
        let p1 = playerInfo(game.players[0], null);
        let p2 = playerInfo(game.players[1], p1.color);
        view.players = [p1, p2];
    }
    if (game.mode === "pvp" && game.status === "active") {
        let opponent = me === 1 ? 1 : 0;
        view.opponentLagging = game.quiet[opponent] >= 2;
    }
    return view;
}

function sendState(game) {
    for (let i = 0; i < 2; i++) {
        let socket = game.sockets[i];
        if (socket !== null && socket.readyState === 1) {
            socket.send(JSON.stringify({ type: "state", game: gameView(game, game.players[i]) }));
        }
    }
}

function leaveGame(username) {
    let game = activeGame[username];
    delete activeGame[username];
    if (!game) return;

    if (game.status === "waiting") {
        removeGame(game);
    } else if (game.status === "active") {
        let me = playerNumber(game, username);
        finishGame(game, me === 1 ? 2 : 1, "forfeit");
        sendState(game);
    }
}

function disruptGame(game) {
    if (game.status !== "active") return;
    game.status = "disrupted";
    game.reason = "disconnect";
    addEvent(game, { type: "end" });
    sendState(game);
    setTimeout(function () { removeGame(game); }, 600000);
}

setInterval(function () {
    let waitingToRemove = [];
    for (let game of games) {
        if (game.mode !== "pvp") continue;
        if (game.status === "active") {
            game.quiet[0]++;
            game.quiet[1]++;
            if (game.quiet[0] >= QUIET_LIMIT || game.quiet[1] >= QUIET_LIMIT) disruptGame(game);
        } else if (game.status === "waiting") {
            game.quiet[0]++;
            if (game.quiet[0] >= QUIET_LIMIT) waitingToRemove.push(game);
        }
    }
    for (let game of waitingToRemove) {
        delete activeGame[game.players[0]];
        removeGame(game);
    }
}, 2000);

function myCpuGame(req, res) {
    let game = activeGame[req.username];
    if (!game || game.mode !== "cpu") {
        sendData(res, { error: "You are not in a Computer Battle." });
        return null;
    }
    return game;
}

app.post("/api/cpu/start", checkLogin, function (req, res) {
    leaveGame(req.username);
    let game = createGame("cpu", req.username, "CPU");
    sendData(res, gameView(game, req.username));
});

app.post("/api/cpu/move", checkLogin, async function (req, res) {
    let body = await readBody(req);
    let game = myCpuGame(req, res);
    if (game === null) return;
    let col = parseInt(body.col);

    if (game.status !== "active" || game.turn !== 1) {
        sendData(res, { error: "It's not your turn." });
        return;
    }
    if (!playableCols(game).includes(col)) {
        sendData(res, { error: "You can't drop a chip there." });
        return;
    }
    dropChip(game, 1, col);
    if (game.status === "active") computerMove(game);
    sendData(res, gameView(game, req.username));
});

app.post("/api/cpu/cheat", checkLogin, async function (req, res) {
    let body = await readBody(req);
    let game = myCpuGame(req, res);
    if (game === null) return;
    let type = body.type;
    let col = parseInt(body.col);
    let row = parseInt(body.row);
    let account = loadAccount(req.username);

    if (game.status !== "active" || game.turn !== 1) {
        sendData(res, { error: "Wait for your turn." });
        return;
    }
    if (!CHEATS.includes(type) || account.cheats[type] <= 0) {
        sendData(res, { error: "You don't have that item." });
        return;
    }

    if (type === "undo") {
        let hasMyMove = false;
        for (let m of game.history) {
            if (m.p === 1) hasMyMove = true;
        }
        if (!hasMyMove) {
            sendData(res, { error: "Nothing to undo yet." });
            return;
        }
        let removed = [];
        while (game.history.length > 0) {
            let m = game.history.pop();
            removed.push([m.row, m.col]);
            game.board[m.row][m.col] = 0;
            if (m.p === 1) break;
        }
        addEvent(game, { type: "undo", cells: removed });
    } else if (type === "bomb") {
        if (!(row >= 0 && row < ROWS && col >= 0 && col < COLS) || game.board[row][col] !== 2) {
            sendData(res, { error: "Pick one of the computer's chips." });
            return;
        }
        for (let r = row; r > 0; r--) {
            game.board[r][col] = game.board[r - 1][col];
        }
        game.board[0][col] = 0;
        forgetColumn(game, col);
        addEvent(game, { type: "bomb", row: row, col: col });
    } else if (type === "clear") {
        if (!(col >= 0 && col < COLS) || game.board[ROWS - 1][col] === 0) {
            sendData(res, { error: "Pick a column that has chips in it." });
            return;
        }
        let cells = [];
        for (let r = 0; r < ROWS; r++) {
            if (game.board[r][col] !== 0) cells.push([r, col]);
            game.board[r][col] = 0;
        }
        forgetColumn(game, col);
        addEvent(game, { type: "clear", col: col, cells: cells });
    } else if (type === "freeze") {
        if (!(col >= 0 && col < COLS) || game.frozen[col] > 0) {
            sendData(res, { error: "Pick a column that isn't already frozen." });
            return;
        }
        game.frozen[col] = 4;
        addEvent(game, { type: "freeze", col: col });
    }

    account.cheats[type]--;
    saveAccount(account);
    if (type === "bomb") checkForWinner(game, 1);
    sendData(res, gameView(game, req.username));
});

function forgetColumn(game, col) {
    let keep = [];
    for (let m of game.history) {
        if (m.col !== col) keep.push(m);
    }
    game.history = keep;
}

app.post("/api/cpu/leave", checkLogin, function (req, res) {
    leaveGame(req.username);
    sendData(res, { ok: true });
});

websocket.on("connection", function (socket) {
    socket.on("message", function (data) {
        const msg = JSON.parse(data.toString());
        let username = tokens[msg.token];
        if (!username) {
            socket.send(JSON.stringify({ type: "error", message: "Not logged in" }));
            return;
        }
        socket.username = username;
        let game = activeGame[username];

        if (msg.type === "join") {
            leaveGame(username);
            let waiting = null;
            for (let g of games) {
                if (g.status === "waiting" && g.players[0] !== username) waiting = g;
            }
            if (waiting !== null) {
                waiting.players[1] = username;
                waiting.status = "active";
                waiting.quiet = [0, 0];
                waiting.sockets[1] = socket;
                activeGame[username] = waiting;
                sendState(waiting);
            } else {
                let newGame = createGame("pvp", username, null);
                newGame.sockets[0] = socket;
                sendState(newGame);
            }
        } else if (msg.type === "ping") {
            if (game) game.quiet[playerNumber(game, username) - 1] = 0;
            socket.send(JSON.stringify({ type: "pong" }));
        } else if (msg.type === "move") {
            if (!game || game.mode !== "pvp") return;
            let me = playerNumber(game, username);
            let col = parseInt(msg.col);
            game.quiet[me - 1] = 0;
            if (game.status !== "active" || game.turn !== me) {
                socket.send(JSON.stringify({ type: "error", message: "It's not your turn." }));
                return;
            }
            if (!playableCols(game).includes(col)) {
                socket.send(JSON.stringify({ type: "error", message: "You can't drop a chip there." }));
                return;
            }
            dropChip(game, me, col);
            sendState(game);
        } else if (msg.type === "leave") {
            leaveGame(username);
        }
    });

    socket.on("close", function () {
        let game = activeGame[socket.username];
        if (!game || game.sockets.indexOf(socket) === -1) return;
        if (game.status === "waiting") {
            delete activeGame[socket.username];
            removeGame(game);
        } else {
            disruptGame(game);
        }
    });
});

server.listen(process.env.PORT || 3000, function () {
    console.log("Listening on port 3000...");
});
