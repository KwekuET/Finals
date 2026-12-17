var loginUser = document.getElementById("loginUser");
var loginPass = document.getElementById("loginPass");
var rememberMe = document.getElementById("rememberMe");
var topbar = document.getElementById("topbar");

let token = null;
let account = null;
let storeItems = [];
let newColor = "#e53935";
let accColor = "#e53935";

const COLORS = ["#e53935", "#fdd835", "#43a047", "#8e24aa", "#fb8c00", "#ec407a"];
const SYMBOLS = ["", "★", "♥", "♦", "♠", "♣", "☾", "✿",
    "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
    "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"];
const CHEATS = ["undo", "bomb", "clear", "freeze"];

async function api(method, url, body) {
    let options = { method: method };
    if (body) options.body = JSON.stringify(body);

    try {
        const response = await fetch(url + "?token=" + token, options);
        const data = await response.json();
        if (data.loggedOut && token !== null) {
            alert("Your session has expired. Please log in again.");
            showLogin();
            return null;
        }
        return data;
    } catch (error) {
        return null;
    }
}

function showScreen(name) {
    let screens = document.querySelectorAll(".screen");
    for (let screen of screens) {
        screen.classList.add("hidden");
    }
    document.getElementById("screen-" + name).classList.remove("hidden");

    if (name === "login" || name === "create") topbar.classList.add("hidden");
    else topbar.classList.remove("hidden");
}

function showLogin() {
    stopGame();
    token = null;
    account = null;
    document.body.className = "";
    loginPass.value = "";

    let remember = localStorage.getItem("remember") === "true";
    rememberMe.checked = remember;
    if (remember && localStorage.getItem("username") !== null) loginUser.value = localStorage.getItem("username");
    else loginUser.value = "";
    showScreen("login");
}

function showCreate() {
    document.getElementById("newUser").value = "";
    document.getElementById("newPass").value = "";
    showScreen("create");
}

async function enterGame(newToken, newAccount) {
    token = newToken;
    account = newAccount;
    updateTopbar();
    applyUpgrades();
    showScreen("menu");
    let items = await api("GET", "/api/store");
    if (items !== null) storeItems = items;
}

function updateTopbar() {
    document.getElementById("topUser").textContent = account.username;
    document.getElementById("topCoins").textContent = "Coins: " + account.coins;
    document.getElementById("storeCoins").textContent = account.coins;
}

async function refreshAccount() {
    let data = await api("GET", "/api/account");
    if (data !== null && !data.error) {
        account = data;
        updateTopbar();
        applyUpgrades();
    }
}

function applyUpgrades() {
    let background = "";
    let boardTheme = "";
    if (account !== null) {
        for (let id of account.enabled) {
            if (id.startsWith("bg_")) background = id;
            if (id.startsWith("board_")) boardTheme = id;
        }
    }
    document.body.className = background;
    document.getElementById("board").className = "board " + boardTheme;
}

async function goMenu() {
    if (gameInProgress()) {
        if (!confirm("Leaving now counts as a forfeit (a loss). Leave the game?")) return;
    }
    await leaveCurrentGame();
    showScreen("menu");
    refreshAccount();
}

rememberMe.addEventListener("change", function () {
    localStorage.setItem("remember", rememberMe.checked);
    if (rememberMe.checked === false) localStorage.removeItem("username");
});

loginPass.addEventListener("keydown", function (event) {
    if (event.key === "Enter") login();
});

async function login() {
    let username = loginUser.value;
    let password = loginPass.value;

    if (rememberMe.checked) localStorage.setItem("username", username);
    else localStorage.removeItem("username");

    if (username === "" || password === "") {
        alert("Please enter your username and password.");
        return;
    }
    let data = await api("POST", "/api/login", { username: username, password: password });
    if (data === null) {
        alert("Can't reach the server. Check your internet connection.");
        return;
    }
    if (data.error) {
        alert(data.error);
        return;
    }
    loginPass.value = "";
    enterGame(data.token, data.account);
}

async function logout() {
    if (gameInProgress()) {
        if (!confirm("Logging out now counts as a forfeit (a loss). Log out?")) return;
    }
    let data = await api("POST", "/api/logout");
    if (data === null || data.error) {
        alert("Logout failed: your account data could not be saved to the server. " +
            "Check your internet connection and try again.");
        return;
    }
    showLogin();
}

function showSwatches(page) {
    let selected = page === "new" ? newColor : accColor;
    let html = "";
    for (let color of COLORS) {
        let extra = color === selected ? " selected" : "";
        html += '<button class="swatch' + extra + '" style="background-color: ' + color +
            '" onclick="pickColor(\'' + page + "', '" + color + '\')"></button>';
    }
    document.getElementById(page + "Colors").innerHTML = html;
}

function pickColor(page, color) {
    if (page === "new") newColor = color;
    else accColor = color;
    showSwatches(page);
    updatePreview();
}

function fillSymbols(selectId) {
    let html = "";
    for (let symbol of SYMBOLS) {
        html += '<option value="' + symbol + '">' + (symbol === "" ? "None" : symbol) + "</option>";
    }
    document.getElementById(selectId).innerHTML = html;
}

function updatePreview() {
    let preview = document.getElementById("newPreview");
    preview.style.backgroundColor = newColor;
    preview.innerHTML = "<b>" + document.getElementById("newSymbol").value + "</b>";
}

fillSymbols("newSymbol");
fillSymbols("accSymbol");
document.getElementById("newSymbol").addEventListener("change", updatePreview);
showSwatches("new");
updatePreview();

async function createAccount() {
    let username = document.getElementById("newUser").value;
    let password = document.getElementById("newPass").value;
    if (username === "" || password === "") {
        alert("Please fill in both a username and a password.");
        return;
    }
    let data = await api("POST", "/api/create", {
        username: username,
        password: password,
        chipColor: newColor,
        chipSymbol: document.getElementById("newSymbol").value
    });
    if (data === null) {
        alert("Can't reach the server. Check your internet connection.");
        return;
    }
    if (data.error) {
        alert(data.error);
        return;
    }
    enterGame(data.token, data.account);
}

async function openLeaderboard() {
    let list = await api("GET", "/api/leaderboard");
    if (list === null || list.error) {
        alert("Can't load the leaderboard. Check your internet connection.");
        return;
    }
    let rows = "";
    for (let row of list) {
        let mine = row.username === account.username ? ' class="me"' : "";
        rows += "<tr" + mine + "><td>" + row.rank + "</td><td>" + row.username + "</td><td>" +
            row.wins + "</td><td>" + row.losses + "</td></tr>";
    }
    document.getElementById("leaderBody").innerHTML = rows;
    showScreen("leaderboard");
}

function itemName(id) {
    for (let item of storeItems) {
        if (item.id === id) return item.name;
    }
    return id;
}

async function openAccount() {
    await refreshAccount();
    let upgrades = [];
    for (let id of account.owned) upgrades.push(itemName(id));
    let cheats = [];
    for (let id of CHEATS) cheats.push(itemName(id) + ": " + account.cheats[id]);
    let glow = account.enabled.includes("chip_glow") ? " glow" : "";

    let html = "";
    html += "<p><b>Username:</b> " + account.username + "</p>";
    html += "<p><b>Wins:</b> " + account.wins + "</p>";
    html += "<p><b>Losses:</b> " + account.losses + "</p>";
    html += "<p><b>Draws:</b> " + account.draws + "</p>";
    html += "<p><b>Leaderboard Rank:</b> #" + account.rank + "</p>";
    html += "<p><b>Coins:</b> " + account.coins + "</p>";
    html += "<p><b>Upgrades owned:</b> " + (upgrades.length > 0 ? upgrades.join(", ") : "None yet") + "</p>";
    html += "<p><b>Cheat items:</b> " + cheats.join(", ") + "</p>";
    html += '<div class="preview-row"><b>Your chip:</b> <div class="chip preview' + glow +
        '" style="background-color: ' + account.chipColor + '"><b>' + account.chipSymbol + "</b></div></div>";
    document.getElementById("accountInfo").innerHTML = html;

    accColor = account.chipColor;
    showSwatches("acc");
    document.getElementById("accSymbol").value = account.chipSymbol;
    showScreen("account");
}

async function saveChipStyle() {
    let data = await api("POST", "/api/account/style", {
        chipColor: accColor,
        chipSymbol: document.getElementById("accSymbol").value
    });
    if (data === null || data.error) {
        alert("Couldn't save. Check your internet connection.");
        return;
    }
    openAccount();
}

async function openInventory() {
    await refreshAccount();
    let upgradesHtml = "";
    let cheatsHtml = "";

    for (let item of storeItems) {
        if (item.type === "aesthetic") {
            let owned = account.owned.includes(item.id);
            let on = account.enabled.includes(item.id);
            let button;
            if (!owned) {
                button = '<button class="btn" disabled>Locked</button>';
            } else if (on) {
                button = '<button class="btn on" onclick="toggleUpgrade(\'' + item.id + '\')">ON</button>';
            } else {
                button = '<button class="btn btn-alt" onclick="toggleUpgrade(\'' + item.id + '\')">OFF</button>';
            }
            upgradesHtml += '<div class="item' + (owned ? "" : " locked") + '"><div><b>' + item.name +
                '</b><div class="desc">' + item.desc + "</div></div>" + button + "</div>";
        } else {
            cheatsHtml += '<div class="item"><div><b>' + item.name + '</b><div class="desc">' + item.desc +
                "</div></div><b>x " + account.cheats[item.id] + "</b></div>";
        }
    }
    document.getElementById("invUpgrades").innerHTML = upgradesHtml;
    document.getElementById("invCheats").innerHTML = cheatsHtml;
    showScreen("inventory");
}

async function toggleUpgrade(itemId) {
    let data = await api("POST", "/api/inventory/toggle", { itemId: itemId });
    if (data === null || data.error) {
        alert("Couldn't change that. Check your internet connection.");
        return;
    }
    account = data;
    applyUpgrades();
    openInventory();
}

async function openStore() {
    await refreshAccount();
    let html = "";
    for (let item of storeItems) {
        let owned = item.type === "aesthetic" && account.owned.includes(item.id);
        let tag = item.type === "cheat" ? "Cheat (one use)" : "Upgrade";
        let extra = item.type === "cheat" ? " (you own " + account.cheats[item.id] + ")" : "";
        let button = owned
            ? '<button class="btn" disabled>Owned</button>'
            : '<button class="btn" onclick="buyItem(\'' + item.id + '\')">Buy</button>';
        html += '<div class="item"><div><b>' + item.name + " - " + item.price + ' coins</b> (' + tag +
            ')<div class="desc">' + item.desc + extra + "</div></div>" + button + "</div>";
    }
    document.getElementById("storeItems").innerHTML = html;
    showScreen("store");
}

async function buyItem(itemId) {
    let data = await api("POST", "/api/store/buy", { itemId: itemId });
    if (data === null) {
        alert("Can't reach the server. Check your internet connection.");
        return;
    }
    if (data.error) {
        alert(data.error);
        return;
    }
    account = data;
    updateTopbar();
    openStore();
}

document.addEventListener("DOMContentLoaded", showLogin);
