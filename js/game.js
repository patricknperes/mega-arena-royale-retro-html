(function () {
    "use strict";

    const CONFIG = window.MAR_CONFIG;
    const { Player, Bot, Projectile, Grenade, Rocket, LootBox, Effect } = window.Entities;
    const { AStarNavigator, PlayerModel, GeneticEvolution, TeamBlackboard, BotController, STATE_LABELS, utilities } = window.GameAI;
    const { clamp, distance, normalize } = utilities;

    const SKIN_COLORS = {
        default: "#536cff",
        neon: "#2de2ff",
        royal: "#b56cff",
        ghost: "rgba(240,226,255,.76)",
        cyborg: "#9fb2d8",
        enemy: "#ff4f70",
        ally: "#2de2ff",
        boss: "#8a174e"
    };

    const ROLE_LABELS = {
        independent: "independente",
        suppressor: "supressão",
        flanker: "flanco",
        scout: "batedor"
    };

    const STATE_COLORS = {
        WANDER: "#9f89b5",
        ATTACK: "#ff4f70",
        FLEE: "#ffd84d",
        SEARCH: "#b56cff",
        SEEK_ITEM: "#74f28c",
        RETURN_ZONE: "#2de2ff"
    };

    function formatTime(seconds) {
        const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
        const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
        return `${minutes}:${secs}`;
    }

    function angleDifference(a, b) {
        let diff = Math.abs(a - b) % (Math.PI * 2);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        return diff;
    }

    function circleIntersectsRect(circle, rect, x = circle.x, y = circle.y) {
        const closestX = clamp(x, rect.x, rect.x + rect.width);
        const closestY = clamp(y, rect.y, rect.y + rect.height);
        return (x - closestX) ** 2 + (y - closestY) ** 2 < circle.radius ** 2;
    }

    function pointInWall(x, y) {
        return CONFIG.walls.some((wall) => x >= wall.x && x <= wall.x + wall.width && y >= wall.y && y <= wall.y + wall.height);
    }

    class ArenaGame {
        constructor() {
            this.canvas = document.getElementById("gameCanvas");
            this.ctx = this.canvas.getContext("2d");
            this.resizeCanvas();

            this.state = "MENU";
            this.mode = "solo";
            this.difficultyLevel = 2;
            this.difficulty = CONFIG.difficulties[this.difficultyLevel];
            this.player = null;
            this.bots = [];
            this.projectiles = [];
            this.grenades = [];
            this.rockets = [];
            this.loot = [];
            this.effects = [];
            this.safeZone = { x: CONFIG.arena.centerX, y: CONFIG.arena.centerY, radius: CONFIG.safeZone.initialRadius };
            this.matchStartedAt = 0;
            this.countdownEndsAt = 0;
            this.lastFrameAt = performance.now();
            this.delta = 1 / 60;
            this.camera = { x: 0, y: 0 };
            this.keys = new Set();
            this.mouse = { x: this.canvas.width / 2, y: this.canvas.height / 2, worldX: CONFIG.arena.centerX, worldY: CONFIG.arena.centerY, down: false };
            this.selectedBotId = null;
            this.matchFinalized = false;
            this.debug = { paths: true, vision: true, states: true, targets: false };
            this.lastUiUpdate = 0;
            this.lastModelSave = 0;

            this.evolution = new GeneticEvolution(18);
            this.playerModel = new PlayerModel(this.evolution.savedPlayerModel);
            this.navigator = new AStarNavigator(CONFIG.arena, CONFIG.walls, 50, 22);
            this.blackboard = new TeamBlackboard();
            this.botController = new BotController({
                navigator: this.navigator,
                playerModel: this.playerModel,
                blackboard: this.blackboard,
                difficulty: this.difficulty
            });

            this.cacheDom();
            this.bindEvents();
            this.renderAllMenus();
            this.showScreen("screenMain");
            this.loop = this.loop.bind(this);
            requestAnimationFrame(this.loop);
        }

        cacheDom() {
            this.dom = {};
            [
                "menuRoot", "gameHud", "aiPanel", "abilityBar", "btnToggleAiPanel", "btnPause", "btnPlay", "btnStore",
                "btnPass", "btnReset", "btnOpenInfo", "difficultySelect", "difficultyGroup", "bossLevelCard", "bossLevelText",
                "btnResume", "btnLeaveMatch", "btnBackAfterGame", "storeGrid", "missionList", "tierTrack", "btnBuyVip",
                "menuCoins", "menuDiamonds", "menuGeneration", "storeCoins", "passDiamonds", "passTierLabel", "toastRegion",
                "hudPlayerName", "hudModeBadge", "hudHpText", "hudHpBar", "hudShieldText", "hudShieldBar", "hudKills",
                "hudAlive", "hudZone", "hudObjective", "hudMatchClock", "abilitySwordStatus", "abilityGrenadeStatus",
                "abilityRocketStatus", "aiGeneration", "aiSelectedBot", "aiSelectedState", "aiSelectedFitness", "aiStateSummary",
                "aiStateBars", "modelDistance", "modelDodge", "modelItems", "resultKicker", "resultTitle", "resultSubtitle",
                "resultPlacement", "resultKills", "resultDamage", "resultCoins", "resultEvolution"
            ].forEach((id) => { this.dom[id] = document.getElementById(id); });
            this.screens = Array.from(document.querySelectorAll(".screen"));
        }

        bindEvents() {
            window.addEventListener("resize", () => this.resizeCanvas());
            window.addEventListener("keydown", (event) => this.onKeyDown(event));
            window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
            window.addEventListener("blur", () => this.keys.clear());
            this.canvas.addEventListener("mousemove", (event) => this.updateMouse(event));
            this.canvas.addEventListener("mousedown", (event) => this.onMouseDown(event));
            window.addEventListener("mouseup", (event) => { if (event.button === 0) this.mouse.down = false; });
            this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());

            document.querySelectorAll("input[name='gameMode']").forEach((input) => {
                input.addEventListener("change", () => this.updateModeControls());
            });
            this.dom.difficultySelect.addEventListener("change", () => {
                this.difficultyLevel = Number(this.dom.difficultySelect.value);
            });
            this.dom.btnPlay.addEventListener("click", () => this.startMatch());
            this.dom.btnStore.addEventListener("click", () => { this.renderStore(); this.showScreen("screenStore"); });
            this.dom.btnPass.addEventListener("click", () => { this.renderPass(); this.showScreen("screenPass"); });
            this.dom.btnOpenInfo.addEventListener("click", () => this.showScreen("screenInfo"));
            this.dom.btnReset.addEventListener("click", () => this.resetProgress());
            document.querySelectorAll("[data-back-main]").forEach((button) => button.addEventListener("click", () => {
                this.renderAllMenus();
                this.showScreen("screenMain");
            }));
            this.dom.btnPause.addEventListener("click", () => this.togglePause());
            this.dom.btnResume.addEventListener("click", () => this.togglePause(false));
            this.dom.btnLeaveMatch.addEventListener("click", () => this.leaveMatch());
            this.dom.btnBackAfterGame.addEventListener("click", () => this.returnToMain());
            this.dom.btnToggleAiPanel.addEventListener("click", () => this.toggleAiPanelCollapse());
            this.dom.btnBuyVip.addEventListener("click", () => {
                const success = window.SaveSystem.buyVip();
                this.toast(success ? "Passe VIP ativado" : "Moedas insuficientes", success ? "A trilha VIP agora pode ser resgatada." : `São necessárias ${CONFIG.pass.vipCost} moedas.`);
                this.renderPass();
                this.renderAllMenus();
            });

            ["toggleDebugPaths", "toggleDebugVision", "toggleDebugStates", "toggleDebugTargets"].forEach((id) => {
                const element = document.getElementById(id);
                element.addEventListener("change", () => {
                    const map = { toggleDebugPaths: "paths", toggleDebugVision: "vision", toggleDebugStates: "states", toggleDebugTargets: "targets" };
                    this.debug[map[id]] = element.checked;
                });
            });

            document.querySelectorAll(".ability-slot[data-key]").forEach((button) => {
                button.addEventListener("click", () => this.activateAbility(button.dataset.key));
            });
        }

        resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.canvas.width = Math.floor(window.innerWidth * dpr);
            this.canvas.height = Math.floor(window.innerHeight * dpr);
            this.canvas.style.width = `${window.innerWidth}px`;
            this.canvas.style.height = `${window.innerHeight}px`;
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            this.ctx.imageSmoothingEnabled = false;
            this.viewportWidth = window.innerWidth;
            this.viewportHeight = window.innerHeight;
        }

        showScreen(id) {
            this.screens.forEach((screen) => screen.classList.toggle("is-active", screen.id === id));
            const showRoot = Boolean(id);
            this.dom.menuRoot.style.display = showRoot ? "block" : "none";
        }

        updateModeControls() {
            const mode = document.querySelector("input[name='gameMode']:checked")?.value || "solo";
            const boss = mode === "boss";
            this.dom.difficultyGroup.classList.toggle("is-hidden", boss);
            this.dom.bossLevelCard.classList.toggle("is-hidden", !boss);
            this.dom.bossLevelText.textContent = window.SaveSystem.data.bossLevel;
        }

        renderAllMenus() {
            const save = window.SaveSystem.data;
            this.dom.menuCoins.textContent = save.coins;
            this.dom.menuDiamonds.textContent = save.diamonds;
            this.dom.menuGeneration.textContent = this.evolution.generation;
            this.dom.storeCoins.textContent = save.coins;
            this.dom.passDiamonds.textContent = save.diamonds;
            this.dom.bossLevelText.textContent = save.bossLevel;
            this.updateModeControls();
        }

        renderStore() {
            const save = window.SaveSystem.data;
            this.dom.storeCoins.textContent = save.coins;
            this.dom.storeGrid.innerHTML = "";
            CONFIG.storeItems.forEach((item) => {
                const owned = item.skin ? save.inventory.skins[item.skin] : save.inventory[item.id];
                const equipped = item.skin && save.inventory.equippedSkin === item.skin;
                const card = document.createElement("article");
                card.className = `store-card${owned ? " is-owned" : ""}`;
                card.innerHTML = `
                    <div class="store-card__top"><div class="store-card__icon">${item.icon}</div><span class="store-card__type">${item.type}</span></div>
                    <h3>${item.name}</h3>
                    <p>${item.description}</p>
                    <button type="button">${equipped ? "EQUIPADA" : owned ? (item.skin ? "EQUIPAR" : "ADQUIRIDO") : `${item.price} ◈`}</button>
                `;
                const button = card.querySelector("button");
                button.disabled = owned && !item.skin;
                if (!owned && save.coins < item.price) button.disabled = true;
                button.addEventListener("click", () => {
                    let success;
                    if (item.skin && owned) success = window.SaveSystem.equipSkin(item.skin);
                    else success = window.SaveSystem.buyStoreItem(item);
                    this.toast(success ? item.name : "Compra não realizada", success ? (item.skin ? "Skin equipada com sucesso." : "Item adicionado ao arsenal.") : "Verifique seu saldo de moedas.");
                    this.renderStore();
                    this.renderAllMenus();
                });
                this.dom.storeGrid.appendChild(card);
            });
        }

        renderPass() {
            const save = window.SaveSystem.data;
            const tier = window.SaveSystem.getTier();
            this.dom.passDiamonds.textContent = save.diamonds;
            this.dom.passTierLabel.textContent = `Patamar ${tier} / ${CONFIG.pass.tiers}`;
            this.dom.btnBuyVip.textContent = save.pass.vip ? "VIP ATIVO" : `Ativar VIP — ${CONFIG.pass.vipCost} ◈`;
            this.dom.btnBuyVip.disabled = save.pass.vip;
            this.dom.missionList.innerHTML = "";

            save.pass.missions.forEach((mission) => {
                const progress = clamp(mission.current / mission.target, 0, 1);
                const card = document.createElement("article");
                card.className = "mission-card";
                card.innerHTML = `
                    <div class="mission-card__header"><div><h4>${mission.label}</h4><small>${Math.floor(mission.current)} / ${mission.target}</small></div><strong>+${mission.reward} ◆</strong></div>
                    <div class="progress"><span style="width:${progress * 100}%"></span></div>
                    <button type="button" ${mission.claimed || progress < 1 ? "disabled" : ""}>${mission.claimed ? "Resgatada" : "Resgatar missão"}</button>
                `;
                card.querySelector("button").addEventListener("click", () => {
                    const success = window.SaveSystem.claimMission(mission.id);
                    this.toast(success ? "Missão resgatada" : "Missão indisponível", success ? `Você recebeu ${mission.reward} diamantes.` : "Complete a meta antes de resgatar.");
                    this.renderPass();
                    this.renderAllMenus();
                });
                this.dom.missionList.appendChild(card);
            });

            this.dom.tierTrack.innerHTML = "";
            for (let index = 1; index <= CONFIG.pass.tiers; index += 1) {
                const unlocked = index <= tier;
                const freeClaimed = save.pass.claimedFree.includes(index);
                const vipClaimed = save.pass.claimedVip.includes(index);
                const freeReward = index === CONFIG.pass.tiers ? "1800 moedas" : index % 2 === 0 ? `${index * 28} moedas` : "12 diamantes";
                const vipReward = index === CONFIG.pass.tiers ? "Skin Ciborgue" : `${index * 65} moedas`;
                const row = document.createElement("div");
                row.className = `tier-row${unlocked ? "" : " is-locked"}`;
                row.innerHTML = `
                    <div class="tier-number">${index}</div>
                    <div class="tier-reward"><div><span>Grátis</span><strong>${freeReward}</strong></div><button data-free type="button" ${!unlocked || freeClaimed ? "disabled" : ""}>${freeClaimed ? "Resgatado" : "Pegar"}</button></div>
                    <div class="tier-reward tier-reward--vip"><div><span>VIP</span><strong>${vipReward}</strong></div><button data-vip type="button" ${!unlocked || !save.pass.vip || vipClaimed ? "disabled" : ""}>${vipClaimed ? "Resgatado" : "Pegar"}</button></div>
                `;
                row.querySelector("[data-free]").addEventListener("click", () => { window.SaveSystem.claimTier(index, false); this.renderPass(); this.renderAllMenus(); });
                row.querySelector("[data-vip]").addEventListener("click", () => { window.SaveSystem.claimTier(index, true); this.renderPass(); this.renderAllMenus(); });
                this.dom.tierTrack.appendChild(row);
            }
        }

        resetProgress() {
            if (!window.confirm("Deseja apagar moedas, inventário, passe, progresso do Titã e evolução da IA?")) return;
            window.SaveSystem.reset();
            this.evolution = new GeneticEvolution(18);
            this.playerModel = new PlayerModel();
            this.botController.playerModel = this.playerModel;
            this.renderAllMenus();
            this.toast("Progresso reiniciado", "A população de IA voltou à primeira geração.");
        }

        toast(title, message) {
            const toast = document.createElement("div");
            toast.className = "toast";
            toast.innerHTML = `<strong>${title}</strong><span>${message}</span>`;
            this.dom.toastRegion.appendChild(toast);
            window.setTimeout(() => toast.remove(), 3400);
        }

        onKeyDown(event) {
            const key = event.key.toLowerCase();
            if (["w", "a", "s", "d", " ", "1", "2", "3", "escape", "i"].includes(key)) event.preventDefault();
            if (key === "escape" && ["PLAYING", "PAUSED", "COUNTDOWN"].includes(this.state)) {
                this.togglePause();
                return;
            }
            if (key === "i" && ["PLAYING", "COUNTDOWN", "PAUSED"].includes(this.state)) {
                this.dom.aiPanel.classList.toggle("is-hidden");
                return;
            }
            if (!event.repeat && ["1", "2", "3"].includes(key)) this.activateAbility(key);
            this.keys.add(key);
        }

        updateMouse(event) {
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = event.clientX - rect.left;
            this.mouse.y = event.clientY - rect.top;
            this.mouse.worldX = this.mouse.x - this.camera.x;
            this.mouse.worldY = this.mouse.y - this.camera.y;
        }

        onMouseDown(event) {
            if (event.button !== 0) return;
            this.updateMouse(event);
            this.mouse.down = true;
            if (this.state !== "PLAYING") return;
            this.selectBotAt(this.mouse.worldX, this.mouse.worldY);
            this.shootPlayer();
        }

        selectBotAt(x, y) {
            let best = null;
            let bestDistance = 30;
            this.bots.filter((bot) => bot.active).forEach((bot) => {
                const d = Math.hypot(bot.x - x, bot.y - y);
                if (d < bestDistance) {
                    bestDistance = d;
                    best = bot;
                }
            });
            if (best) this.selectedBotId = best.id;
        }

        toggleAiPanelCollapse() {
            const collapsed = this.dom.aiPanel.classList.toggle("is-collapsed");
            this.dom.btnToggleAiPanel.textContent = collapsed ? "+" : "−";
            this.dom.btnToggleAiPanel.setAttribute("aria-label", collapsed ? "Expandir painel de IA" : "Recolher painel de IA");
        }

        startMatch() {
            this.mode = document.querySelector("input[name='gameMode']:checked")?.value || "solo";
            this.difficultyLevel = this.mode === "boss" ? clamp(window.SaveSystem.data.bossLevel, 1, 4) : Number(this.dom.difficultySelect.value);
            this.difficulty = CONFIG.difficulties[this.difficultyLevel] || CONFIG.difficulties[4];
            this.botController.difficulty = this.difficulty;
            this.resetMatchCollections();
            this.spawnPlayer();
            this.spawnModeActors();
            this.spawnLoot();
            this.blackboard = new TeamBlackboard();
            this.blackboard.assignRoles(this.bots.filter((bot) => !bot.isBoss));
            this.botController.blackboard = this.blackboard;
            this.safeZone = { x: CONFIG.arena.centerX, y: CONFIG.arena.centerY, radius: this.mode === "boss" ? 2000 : CONFIG.safeZone.initialRadius };
            this.matchStartedAt = performance.now();
            this.countdownEndsAt = this.matchStartedAt + 3000;
            this.state = "COUNTDOWN";
            this.matchFinalized = false;
            this.showScreen(null);
            this.dom.gameHud.classList.remove("is-hidden");
            this.dom.aiPanel.classList.remove("is-hidden");
            this.dom.abilityBar.classList.remove("is-hidden");
            this.updateAbilityUi();
            this.updateHud(true);
            this.toast("Simulação iniciada", `Geração ${this.evolution.generation}: agentes carregados e prontos.`);
        }

        resetMatchCollections() {
            this.player = null;
            this.bots = [];
            this.projectiles = [];
            this.grenades = [];
            this.rockets = [];
            this.loot = [];
            this.effects = [];
            this.selectedBotId = null;
            this.playerModel.lastPosition = null;
        }

        spawnPlayer() {
            const inventory = window.SaveSystem.data.inventory;
            const maxHp = inventory.titanHeart ? 145 : 100;
            const speed = CONFIG.player.baseSpeed + (inventory.ninja ? 24 : 0) + (inventory.boots ? 24 : 0);
            const spawn = this.findSpawn({ centerBias: true, radius: 20 });
            this.player = new Player({
                x: spawn.x,
                y: spawn.y,
                radius: CONFIG.player.radius,
                teamId: 1,
                speed,
                maxHp,
                hp: maxHp,
                shield: inventory.vest ? 55 : 0,
                damage: inventory.rifle ? 18 : CONFIG.player.baseDamage,
                fireCooldown: CONFIG.player.fireCooldown,
                skin: inventory.equippedSkin,
                color: SKIN_COLORS[inventory.equippedSkin] || SKIN_COLORS.default,
                rocketAmmo: window.SaveSystem.data.bossLevel > 10 ? 2 : 0
            });
        }

        spawnModeActors() {
            let genomeIndex = 0;
            if (this.mode === "boss") {
                for (let index = 0; index < 3; index += 1) {
                    const spawn = this.findSpawn({ farFrom: this.player, minDistance: 170, radius: 20 });
                    this.bots.push(this.createBot({
                        id: `ally-${index + 1}`,
                        name: `Aliado ${index + 1}`,
                        teamId: 1,
                        spawn,
                        color: SKIN_COLORS.ally,
                        skin: "ally",
                        speed: 188,
                        hp: 135,
                        shield: 45,
                        damage: 17,
                        genome: this.evolution.assignGenome(genomeIndex++)
                    }));
                }
                const spawn = this.findSpawn({ farFrom: this.player, minDistance: 650, radius: 55 });
                const bossLevel = window.SaveSystem.data.bossLevel;
                const maxHp = 950 + bossLevel * 260;
                this.bots.push(this.createBot({
                    id: "titan-boss",
                    name: `Titã Nível ${bossLevel}`,
                    teamId: 2,
                    spawn,
                    color: SKIN_COLORS.boss,
                    skin: "boss",
                    speed: 118 + Math.min(50, bossLevel * 4),
                    hp: maxHp,
                    maxHp,
                    shield: 0,
                    damage: 20 + bossLevel * 2,
                    radius: 42,
                    isBoss: true,
                    genome: this.evolution.assignGenome(genomeIndex++)
                }));
                return;
            }

            if (this.mode === "duo") {
                const allySpawn = this.findSpawn({ farFrom: this.player, minDistance: 80, maxDistance: 170, radius: 20 });
                this.bots.push(this.createBot({
                    id: "ally-1",
                    name: "Parceiro IA",
                    teamId: 1,
                    spawn: allySpawn,
                    color: SKIN_COLORS.ally,
                    skin: "ally",
                    speed: 184,
                    hp: 110,
                    shield: 30,
                    damage: 15,
                    genome: this.evolution.assignGenome(genomeIndex++)
                }));
                for (let index = 0; index < 8; index += 1) {
                    const teamId = 2 + Math.floor(index / 2);
                    const spawn = this.findSpawn({ farFrom: this.player, minDistance: 420, radius: 20 });
                    this.bots.push(this.createEnemyBot(index, teamId, spawn, genomeIndex++));
                }
                return;
            }

            for (let index = 0; index < 9; index += 1) {
                const spawn = this.findSpawn({ farFrom: this.player, minDistance: 390, radius: 20 });
                this.bots.push(this.createEnemyBot(index, index + 2, spawn, genomeIndex++));
            }
        }

        createEnemyBot(index, teamId, spawn, genomeIndex) {
            const elite = Math.random() < 0.18;
            return this.createBot({
                id: `bot-${index + 1}`,
                name: elite ? `Caçador ${index + 1}` : `Agente ${index + 1}`,
                teamId,
                spawn,
                color: elite ? "#ff8a4d" : SKIN_COLORS.enemy,
                skin: elite ? "elite" : "enemy",
                speed: elite ? 198 : 178,
                hp: elite ? 115 : 100,
                shield: Math.random() < 0.24 ? 35 : 0,
                damage: elite ? 17 : 13,
                genome: this.evolution.assignGenome(genomeIndex)
            });
        }

        createBot(options) {
            return new Bot({
                id: options.id,
                name: options.name,
                x: options.spawn.x,
                y: options.spawn.y,
                radius: options.radius || 16,
                teamId: options.teamId,
                speed: options.speed,
                maxHp: options.maxHp || options.hp,
                hp: options.hp,
                shield: options.shield,
                damage: options.damage,
                color: options.color,
                skin: options.skin,
                genome: options.genome,
                isBoss: options.isBoss
            });
        }

        spawnLoot() {
            if (this.mode === "boss") {
                this.loot = [
                    new LootBox({ x: 360, y: 750, type: "health" }),
                    new LootBox({ x: 1140, y: 750, type: "health" }),
                    new LootBox({ x: 750, y: 360, type: "shield" }),
                    new LootBox({ x: 750, y: 1140, type: "weapon" })
                ];
                return;
            }
            this.loot = CONFIG.lootSpawns.map((spawn, index) => new LootBox({ id: `loot-${index}`, ...spawn }));
        }

        findSpawn({ farFrom = null, minDistance = 0, maxDistance = Infinity, centerBias = false, radius = 18 }) {
            for (let attempt = 0; attempt < 280; attempt += 1) {
                const x = centerBias ? CONFIG.arena.centerX + (Math.random() - 0.5) * 500 : 80 + Math.random() * (CONFIG.arena.width - 160);
                const y = centerBias ? CONFIG.arena.centerY + (Math.random() - 0.5) * 500 : 80 + Math.random() * (CONFIG.arena.height - 160);
                const probe = { x, y, radius };
                if (CONFIG.walls.some((wall) => circleIntersectsRect(probe, wall))) continue;
                if (farFrom) {
                    const d = distance(probe, farFrom);
                    if (d < minDistance || d > maxDistance) continue;
                }
                if (this.bots.some((bot) => distance(probe, bot) < radius + bot.radius + 35)) continue;
                return { x, y };
            }
            return { x: 120, y: 120 };
        }

        leaveMatch() {
            this.state = "MENU";
            this.dom.gameHud.classList.add("is-hidden");
            this.dom.aiPanel.classList.add("is-hidden");
            this.dom.abilityBar.classList.add("is-hidden");
            this.renderAllMenus();
            this.showScreen("screenMain");
        }

        returnToMain() {
            this.state = "MENU";
            this.dom.gameHud.classList.add("is-hidden");
            this.dom.aiPanel.classList.add("is-hidden");
            this.dom.abilityBar.classList.add("is-hidden");
            this.renderAllMenus();
            this.showScreen("screenMain");
        }

        togglePause(force) {
            if (this.state === "GAMEOVER" || this.state === "MENU") return;
            const shouldPause = typeof force === "boolean" ? force : this.state !== "PAUSED";
            if (shouldPause) {
                this.previousState = this.state;
                this.state = "PAUSED";
                this.showScreen("screenPause");
            } else {
                this.state = this.previousState === "COUNTDOWN" ? "COUNTDOWN" : "PLAYING";
                const pauseDuration = performance.now() - (this.pausedAt || performance.now());
                this.matchStartedAt += pauseDuration;
                this.countdownEndsAt += pauseDuration;
                this.showScreen(null);
            }
            if (shouldPause) this.pausedAt = performance.now();
        }

        activateAbility(key) {
            if (this.state !== "PLAYING" || !this.player || this.player.hp <= 0) return;
            if (key === "1") this.useSword();
            if (key === "2") this.throwGrenade();
            if (key === "3") this.fireRocket();
        }

        updatePlayer(dt, now) {
            const player = this.player;
            if (!player || player.hp <= 0) return;
            const inventory = window.SaveSystem.data.inventory;

            let inputX = 0;
            let inputY = 0;
            if (this.keys.has("w")) inputY -= 1;
            if (this.keys.has("s")) inputY += 1;
            if (this.keys.has("a")) inputX -= 1;
            if (this.keys.has("d")) inputX += 1;
            let direction = normalize(inputX, inputY);

            if (this.keys.has(" ") && now / 1000 - player.lastDodgeAt >= (inventory.ninja ? 1.25 : CONFIG.player.dodgeCooldown)) {
                if (!direction.x && !direction.y) direction = { x: Math.cos(player.angle), y: Math.sin(player.angle) };
                player.dodgeDirection = direction;
                player.dodgeUntil = now / 1000 + CONFIG.player.dodgeDuration;
                player.lastDodgeAt = now / 1000;
                const nearestEnemy = this.getActiveBots().filter((bot) => bot.teamId !== player.teamId).sort((a, b) => distance(player, a) - distance(player, b))[0];
                this.playerModel.recordDodge(player, nearestEnemy);
            }

            const dodging = now / 1000 < player.dodgeUntil;
            if (dodging) direction = player.dodgeDirection;
            const speed = player.speed * (dodging ? 2.8 : 1);
            this.moveCharacter(player, direction.x * speed * dt, direction.y * speed * dt);

            this.updateMouseWorld();
            player.angle = Math.atan2(this.mouse.worldY - player.y, this.mouse.worldX - player.x);
            if (this.mouse.down) this.shootPlayer();

            if (inventory.regen && player.hp < player.maxHp && now / 1000 - player.lastRegenAt > 1.0 && now - player.lastDamageAt > 1800) {
                player.heal(1.2);
                player.lastRegenAt = now / 1000;
            }
        }

        shootPlayer() {
            const player = this.player;
            if (!player || player.hp <= 0 || this.state !== "PLAYING") return;
            const nowSeconds = performance.now() / 1000;
            if (nowSeconds - player.lastShotAt < player.fireCooldown) return;
            const angle = Math.atan2(this.mouse.worldY - player.y, this.mouse.worldX - player.x);
            this.projectiles.push(new Projectile({
                x: player.x + Math.cos(angle) * 23,
                y: player.y + Math.sin(angle) * 23,
                ownerId: player.id,
                teamId: player.teamId,
                angle,
                speed: CONFIG.projectile.playerSpeed,
                damage: player.damage,
                life: CONFIG.projectile.lifetime,
                color: "#ffd84d"
            }));
            player.angle = angle;
            player.lastShotAt = nowSeconds;
            player.stats.shots += 1;
            this.spawnMuzzle(player, "#ffc857");
        }

        useSword() {
            const inventory = window.SaveSystem.data.inventory;
            if (!inventory.sword) return this.toast("Habilidade bloqueada", "Compre a Espada de Plasma no arsenal.");
            const player = this.player;
            const nowSeconds = performance.now() / 1000;
            if (nowSeconds - player.lastSwordAt < 0.65) return;
            player.lastSwordAt = nowSeconds;
            this.effects.push(new Effect({ x: player.x, y: player.y, type: "slash", life: 0.28, radius: 72, color: CONFIG.colors.cyan, size: player.angle }));
            this.getActiveBots().forEach((bot) => {
                if (bot.teamId === player.teamId) return;
                const d = distance(player, bot);
                const angle = Math.atan2(bot.y - player.y, bot.x - player.x);
                if (d <= 82 + bot.radius && angleDifference(angle, player.angle) < Math.PI / 2.8) this.applyDamage(bot, 42, player, true);
            });
        }

        throwGrenade() {
            const inventory = window.SaveSystem.data.inventory;
            if (!inventory.grenade) return this.toast("Habilidade bloqueada", "Compre Granadas no arsenal.");
            const player = this.player;
            const nowSeconds = performance.now() / 1000;
            if (nowSeconds - player.lastGrenadeAt < 2.1) return;
            player.lastGrenadeAt = nowSeconds;
            this.grenades.push(new Grenade({
                x: player.x + Math.cos(player.angle) * 25,
                y: player.y + Math.sin(player.angle) * 25,
                ownerId: player.id,
                teamId: player.teamId,
                vx: Math.cos(player.angle) * 520,
                vy: Math.sin(player.angle) * 520
            }));
        }

        fireRocket() {
            const player = this.player;
            if (window.SaveSystem.data.bossLevel <= 10 || player.rocketAmmo <= 0) return this.toast("Basuca indisponível", "Derrote o Titã até superar o nível 10 para desbloquear munição.");
            const nowSeconds = performance.now() / 1000;
            if (nowSeconds - player.lastRocketAt < 1.1) return;
            player.lastRocketAt = nowSeconds;
            player.rocketAmmo -= 1;
            this.spawnRocket(player, player.angle);
            this.updateAbilityUi();
        }

        spawnProjectile(owner, angle, damage, speed) {
            this.projectiles.push(new Projectile({
                x: owner.x + Math.cos(angle) * (owner.radius + 8),
                y: owner.y + Math.sin(angle) * (owner.radius + 8),
                ownerId: owner.id,
                teamId: owner.teamId,
                angle,
                speed,
                damage,
                color: owner.teamId === 1 ? "#2de2ff" : "#ff4f70"
            }));
            this.spawnMuzzle(owner, owner.teamId === 1 ? "#47d7ff" : "#ff667d");
        }

        spawnRocket(owner, angle) {
            this.rockets.push(new Rocket({
                x: owner.x + Math.cos(angle) * (owner.radius + 12),
                y: owner.y + Math.sin(angle) * (owner.radius + 12),
                ownerId: owner.id,
                teamId: owner.teamId,
                angle,
                damage: owner.isBoss ? 68 : 88,
                speed: owner.isBoss ? 390 : 520,
                blastRadius: owner.isBoss ? 128 : 116
            }));
        }

        bossMelee(boss, target) {
            this.effects.push(new Effect({ x: boss.x, y: boss.y, type: "shockwave", life: 0.42, radius: 115, color: CONFIG.colors.red }));
            this.getCharacters().forEach((character) => {
                if (character.teamId === boss.teamId || character.hp <= 0) return;
                if (distance(boss, character) < 125) this.applyDamage(character, 55, boss, true);
            });
        }

        spawnMuzzle(owner, color) {
            for (let index = 0; index < 4; index += 1) {
                this.effects.push(new Effect({
                    x: owner.x + Math.cos(owner.angle) * (owner.radius + 11),
                    y: owner.y + Math.sin(owner.angle) * (owner.radius + 11),
                    type: "particle",
                    life: 0.22,
                    vx: Math.cos(owner.angle + (Math.random() - 0.5) * 0.8) * (70 + Math.random() * 80),
                    vy: Math.sin(owner.angle + (Math.random() - 0.5) * 0.8) * (70 + Math.random() * 80),
                    color,
                    size: 2 + Math.random() * 2
                }));
            }
        }

        moveCharacter(character, dx, dy) {
            if (!character || !character.active) return;
            const oldX = character.x;
            const oldY = character.y;
            const nextX = clamp(character.x + dx, character.radius, CONFIG.arena.width - character.radius);
            const nextY = clamp(character.y + dy, character.radius, CONFIG.arena.height - character.radius);
            const canX = !CONFIG.walls.some((wall) => circleIntersectsRect(character, wall, nextX, character.y));
            const canY = !CONFIG.walls.some((wall) => circleIntersectsRect(character, wall, character.x, nextY));
            if (canX) character.x = nextX;
            if (canY) character.y = nextY;
            const dt = Math.max(this.delta, 1 / 240);
            character.velocity.x = (character.x - oldX) / dt;
            character.velocity.y = (character.y - oldY) / dt;
        }

        getCharacters() {
            return [this.player, ...this.bots].filter(Boolean);
        }

        getActiveCharacters() {
            return this.getCharacters().filter((character) => character.active && character.hp > 0);
        }

        getActiveBots() {
            return this.bots.filter((bot) => bot.active && bot.hp > 0);
        }

        getOwner(id) {
            if (id === "player") return this.player;
            return this.bots.find((bot) => bot.id === id) || null;
        }

        applyDamage(target, amount, owner, critical = false) {
            if (!target || !target.active || target.hp <= 0) return;
            const finalAmount = critical ? amount * 1.4 : amount;
            const result = target.takeDamage(finalAmount, performance.now());
            const actualDamage = result.hpDamage + result.shieldDamage;
            if (owner?.id === "player") {
                owner.stats.damage += actualDamage;
                owner.stats.hits += 1;
            } else if (owner instanceof Bot) {
                owner.stats.damageDealt += actualDamage;
                owner.stats.hits += 1;
            }
            this.damageText(target.x, target.y, Math.round(actualDamage), critical ? CONFIG.colors.amber : "#ffffff", critical ? 20 : 15);
            this.spawnImpact(target.x, target.y, result.shieldDamage > 0 ? CONFIG.colors.cyan : CONFIG.colors.red);

            if (result.dead) {
                target.active = false;
                if (owner?.id === "player") {
                    owner.stats.kills += 1;
                    if (window.SaveSystem.data.inventory.vampire) {
                        const healed = owner.heal(18);
                        if (healed > 0) this.damageText(owner.x, owner.y, `+${Math.round(healed)}`, CONFIG.colors.green, 16);
                    }
                } else if (owner instanceof Bot) {
                    owner.stats.kills += 1;
                }
                this.effects.push(new Effect({ x: target.x, y: target.y, type: "burst", life: 0.7, radius: target.radius * 2.6, color: target.color }));
            }
        }

        damageText(x, y, text, color, size) {
            this.effects.push(new Effect({ x, y: y - 18, type: "text", life: 0.75, vy: -36, color, text: String(text), size }));
        }

        spawnImpact(x, y, color) {
            for (let index = 0; index < 9; index += 1) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 55 + Math.random() * 130;
                this.effects.push(new Effect({ x, y, type: "particle", life: 0.42 + Math.random() * 0.25, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color, size: 1.5 + Math.random() * 3 }));
            }
        }

        explode(x, y, radius, damage, ownerId, teamId) {
            this.effects.push(new Effect({ x, y, type: "explosion", life: 0.52, radius, color: CONFIG.colors.amber }));
            const owner = this.getOwner(ownerId);
            this.getActiveCharacters().forEach((character) => {
                if (character.teamId === teamId) return;
                const d = distance({ x, y }, character);
                if (d > radius) return;
                const scale = 1 - d / radius;
                this.applyDamage(character, damage * (0.48 + scale * 0.52), owner, scale > 0.78);
            });
        }

        updateProjectiles(dt) {
            this.projectiles.forEach((projectile) => {
                if (!projectile.active) return;
                projectile.x += Math.cos(projectile.angle) * projectile.speed * dt;
                projectile.y += Math.sin(projectile.angle) * projectile.speed * dt;
                projectile.life -= dt;
                if (projectile.life <= 0 || projectile.x < 0 || projectile.y < 0 || projectile.x > CONFIG.arena.width || projectile.y > CONFIG.arena.height || pointInWall(projectile.x, projectile.y)) {
                    projectile.active = false;
                    return;
                }
                const target = this.getActiveCharacters().find((character) => character.teamId !== projectile.teamId && distance(projectile, character) < projectile.radius + character.radius);
                if (target) {
                    const owner = this.getOwner(projectile.ownerId);
                    const critical = distance(projectile, target) < target.radius * 0.52 || Math.random() < 0.055;
                    this.applyDamage(target, projectile.damage, owner, critical);
                    projectile.active = false;
                }
            });
            this.projectiles = this.projectiles.filter((projectile) => projectile.active);
        }

        updateGrenades(dt) {
            this.grenades.forEach((grenade) => {
                if (!grenade.active) return;
                const nextX = grenade.x + grenade.vx * dt;
                const nextY = grenade.y + grenade.vy * dt;
                if (pointInWall(nextX, grenade.y)) grenade.vx *= -0.28;
                else grenade.x = nextX;
                if (pointInWall(grenade.x, nextY)) grenade.vy *= -0.28;
                else grenade.y = nextY;
                grenade.vx *= Math.pow(0.08, dt);
                grenade.vy *= Math.pow(0.08, dt);
                grenade.fuse -= dt;
                if (grenade.fuse <= 0) {
                    grenade.active = false;
                    this.explode(grenade.x, grenade.y, grenade.blastRadius, grenade.damage, grenade.ownerId, grenade.teamId);
                }
            });
            this.grenades = this.grenades.filter((grenade) => grenade.active);
        }

        updateRockets(dt) {
            this.rockets.forEach((rocket) => {
                if (!rocket.active) return;
                rocket.x += Math.cos(rocket.angle) * rocket.speed * dt;
                rocket.y += Math.sin(rocket.angle) * rocket.speed * dt;
                rocket.life -= dt;
                const hitWall = pointInWall(rocket.x, rocket.y);
                const target = this.getActiveCharacters().find((character) => character.teamId !== rocket.teamId && distance(rocket, character) < rocket.radius + character.radius);
                if (hitWall || target || rocket.life <= 0 || rocket.x < 0 || rocket.y < 0 || rocket.x > CONFIG.arena.width || rocket.y > CONFIG.arena.height) {
                    rocket.active = false;
                    this.explode(rocket.x, rocket.y, rocket.blastRadius, rocket.damage, rocket.ownerId, rocket.teamId);
                }
            });
            this.rockets = this.rockets.filter((rocket) => rocket.active);
        }

        updateEffects(dt) {
            this.effects.forEach((effect) => {
                effect.x += effect.vx * dt;
                effect.y += effect.vy * dt;
                effect.life -= dt;
            });
            this.effects = this.effects.filter((effect) => effect.life > 0);
        }

        collectLoot() {
            this.loot.forEach((item) => {
                if (!item.active) return;
                const collector = this.getActiveCharacters().find((character) => !character.isBoss && distance(item, character) < item.radius + character.radius);
                if (!collector) return;
                item.active = false;
                if (item.type === "health") collector.heal(42);
                if (item.type === "shield") collector.shield = Math.min(collector.maxShield, collector.shield + 48);
                if (item.type === "weapon") collector.damage = Math.max(collector.damage, 19);
                if (item.type === "speed") collector.speed += 18;
                if (collector.id === "player") collector.stats.items += 1;
                if (collector instanceof Bot) collector.stats.items += 1;
                this.damageText(collector.x, collector.y, { health: "+VIDA", shield: "+ESCUDO", weapon: "+DANO", speed: "+VELOCIDADE" }[item.type], CONFIG.colors.green, 14);
            });
            this.loot = this.loot.filter((item) => item.active);
        }

        updateSafeZone(now) {
            if (this.mode === "boss") return;
            this.safeZone.radius = Math.max(CONFIG.safeZone.finalRadius, this.safeZone.radius - CONFIG.safeZone.shrinkPerSecond * this.delta);
            this.getActiveCharacters().forEach((character) => {
                if (distance(character, this.safeZone) <= this.safeZone.radius) return;
                if (now - character.lastZoneDamageAt < CONFIG.safeZone.tickMs) return;
                character.lastZoneDamageAt = now;
                this.applyDamage(character, CONFIG.safeZone.damagePerTick, null, false);
            });
        }

        updateBots(dt, now) {
            const context = {
                dt,
                now,
                nowSeconds: now / 1000,
                mode: this.mode,
                walls: CONFIG.walls,
                loot: this.loot,
                safeZone: this.safeZone,
                characters: this.getActiveCharacters(),
                moveCharacter: (bot, dx, dy) => this.moveCharacter(bot, dx, dy),
                spawnProjectile: (owner, angle, damage, speed) => this.spawnProjectile(owner, angle, damage, speed),
                spawnRocket: (owner, angle) => this.spawnRocket(owner, angle),
                bossMelee: (boss, target) => this.bossMelee(boss, target)
            };
            this.getActiveBots().forEach((bot) => {
                bot.stats.survivalTime += dt;
                this.botController.update(bot, context);
            });
        }

        updatePlayerModel(now) {
            const enemies = this.getActiveBots().filter((bot) => bot.teamId !== this.player?.teamId);
            this.playerModel.observe(this.player, enemies, this.loot, now, this.delta);
        }

        checkMatchEnd() {
            if (this.matchFinalized || !this.player) return;
            const activeBots = this.getActiveBots();
            const teamOneAlive = this.player.active || activeBots.some((bot) => bot.teamId === 1);

            if (this.mode === "boss") {
                const bossAlive = activeBots.some((bot) => bot.isBoss);
                if (!bossAlive) this.finishMatch({ victory: true, bossVictory: true, placement: 1 });
                else if (!teamOneAlive) this.finishMatch({ victory: false, bossVictory: false, placement: 2 });
                return;
            }

            const aliveTeams = new Set();
            if (this.player.active) aliveTeams.add(1);
            activeBots.forEach((bot) => aliveTeams.add(bot.teamId));
            if (!teamOneAlive) this.finishMatch({ victory: false, placement: aliveTeams.size + 1 });
            else if (aliveTeams.size === 1) this.finishMatch({ victory: true, placement: 1 });
            else if (this.mode === "solo" && !this.player.active) this.finishMatch({ victory: false, placement: aliveTeams.size + 1 });
        }

        finishMatch({ victory, bossVictory = false, placement }) {
            if (this.matchFinalized) return;
            this.matchFinalized = true;
            this.state = "GAMEOVER";
            const duration = Math.max(1, (performance.now() - this.matchStartedAt) / 1000);
            const difficultyReward = this.difficulty.reward || 1;
            const base = bossVictory ? 190 + window.SaveSystem.data.bossLevel * 22 : victory ? 145 : placement <= 3 ? 70 : 30;
            const coins = Math.round(base * difficultyReward + this.player.stats.kills * 12);
            const evolutionSummary = this.evolution.evolve(this.bots.filter((bot) => !bot.isBoss), duration, this.playerModel);

            window.SaveSystem.recordMatch({
                victory,
                bossVictory,
                kills: this.player.stats.kills,
                damage: this.player.stats.damage,
                coins
            });

            this.dom.resultKicker.textContent = victory ? "OPERAÇÃO CONCLUÍDA" : "OPERAÇÃO ENCERRADA";
            this.dom.resultTitle.textContent = bossVictory ? "Titã neutralizado" : victory ? "Vitória na arena" : "Equipe eliminada";
            this.dom.resultSubtitle.textContent = this.mode === "boss" ? (bossVictory ? "A equipe superou a decisão tática do Titã." : "O Titã venceu esta simulação.") : `Você terminou em ${placement}º lugar.`;
            this.dom.resultPlacement.textContent = `${placement}º`;
            this.dom.resultKills.textContent = this.player.stats.kills;
            this.dom.resultDamage.textContent = Math.round(this.player.stats.damage);
            this.dom.resultCoins.textContent = `+${coins}`;
            this.dom.resultEvolution.textContent = evolutionSummary.evolved
                ? `Geração ${evolutionSummary.generation} criada. Melhor fitness: ${evolutionSummary.bestFitness}; média: ${evolutionSummary.averageFitness}.`
                : "Não havia agentes suficientes para produzir uma nova geração.";
            this.renderAllMenus();
            window.setTimeout(() => this.showScreen("screenGameOver"), 700);
        }

        updateAbilityUi() {
            const inventory = window.SaveSystem.data.inventory;
            this.dom.abilitySwordStatus.textContent = inventory.sword ? "Pronta" : "Bloqueada";
            this.dom.abilityGrenadeStatus.textContent = inventory.grenade ? "Pronta" : "Bloqueada";
            this.dom.abilityRocketStatus.textContent = window.SaveSystem.data.bossLevel > 10 ? `${this.player?.rocketAmmo || 0} munições` : "Nível 10 do Titã";
            const slots = document.querySelectorAll(".ability-slot[data-key]");
            slots[0]?.classList.toggle("is-locked", !inventory.sword);
            slots[1]?.classList.toggle("is-locked", !inventory.grenade);
            slots[2]?.classList.toggle("is-locked", window.SaveSystem.data.bossLevel <= 10);
        }

        updateHud(force = false) {
            const now = performance.now();
            if (!force && now - this.lastUiUpdate < 110) return;
            this.lastUiUpdate = now;
            if (!this.player) return;
            const elapsed = Math.max(0, (now - this.matchStartedAt) / 1000);
            const activeCharacters = this.getActiveCharacters();
            this.dom.hudModeBadge.textContent = this.mode === "boss" ? "TITÃ" : this.mode === "duo" ? "DUPLAS" : "SOLO";
            this.dom.hudHpText.textContent = `${Math.ceil(this.player.hp)} / ${this.player.maxHp}`;
            this.dom.hudHpBar.style.width = `${clamp(this.player.hp / this.player.maxHp, 0, 1) * 100}%`;
            this.dom.hudShieldText.textContent = `${Math.ceil(this.player.shield)} / ${this.player.maxShield}`;
            this.dom.hudShieldBar.style.width = `${clamp(this.player.shield / this.player.maxShield, 0, 1) * 100}%`;
            this.dom.hudKills.textContent = this.player.stats.kills;
            this.dom.hudAlive.textContent = activeCharacters.length;
            this.dom.hudZone.textContent = this.mode === "boss" ? "OFF" : `${Math.round(this.safeZone.radius / CONFIG.safeZone.initialRadius * 100)}%`;
            this.dom.hudObjective.textContent = this.mode === "boss" ? "Neutralize o Titã e preserve a equipe" : this.mode === "duo" ? "Proteja seu parceiro e seja a última dupla" : "Sobreviva e elimine os adversários";
            this.dom.hudMatchClock.textContent = formatTime(elapsed);
            this.updateAiPanel();
            this.updateAbilityUi();
        }

        updateAiPanel() {
            const activeBots = this.getActiveBots();
            this.dom.aiGeneration.textContent = this.evolution.generation;
            const selected = activeBots.find((bot) => bot.id === this.selectedBotId) || activeBots[0] || null;
            if (selected && !this.selectedBotId) this.selectedBotId = selected.id;
            this.dom.aiSelectedBot.textContent = selected?.name || "—";
            this.dom.aiSelectedState.textContent = selected ? (selected.isBoss ? `${STATE_LABELS[selected.ai.state]} / ${selected.ai.minimaxAction}` : STATE_LABELS[selected.ai.state]) : "—";
            this.dom.aiSelectedFitness.textContent = selected ? Math.round(selected.stats.damageDealt * 0.42 + selected.stats.kills * 170 + selected.stats.items * 42 + selected.stats.survivalTime * 1.8) : "0";

            const counts = {};
            activeBots.forEach((bot) => { counts[bot.ai.state] = (counts[bot.ai.state] || 0) + 1; });
            const summary = Object.entries(counts).map(([state, count]) => `${STATE_LABELS[state]} ${count}`).join(" · ");
            this.dom.aiStateSummary.textContent = summary || "Sem dados";
            this.dom.aiStateBars.innerHTML = "";
            Object.keys(STATE_LABELS).forEach((state) => {
                const count = counts[state] || 0;
                if (!count && state !== "ATTACK" && state !== "WANDER") return;
                const row = document.createElement("div");
                row.className = "state-row";
                row.innerHTML = `<span>${STATE_LABELS[state]}</span><div class="state-row__track"><span style="width:${activeBots.length ? count / activeBots.length * 100 : 0}%;background:${STATE_COLORS[state]}"></span></div><b>${count}</b>`;
                this.dom.aiStateBars.appendChild(row);
            });

            this.dom.modelDistance.textContent = `${Math.round(this.playerModel.averageDistance)} px`;
            const bias = this.playerModel.dodgeBias;
            this.dom.modelDodge.textContent = Math.abs(bias) < 0.14 ? "Sem preferência" : bias > 0 ? "Esquerda" : "Direita";
            this.dom.modelItems.textContent = `${Math.round(this.playerModel.itemSeekingRate * 100)}%`;
        }

        update(dt, now) {
            if (this.state === "COUNTDOWN") {
                if (now >= this.countdownEndsAt) this.state = "PLAYING";
                this.updateHud();
                return;
            }
            if (this.state !== "PLAYING") return;

            this.updatePlayer(dt, now);
            this.updateBots(dt, now);
            this.updateProjectiles(dt);
            this.updateGrenades(dt);
            this.updateRockets(dt);
            this.updateEffects(dt);
            this.collectLoot();
            this.updateSafeZone(now);
            this.updatePlayerModel(now);
            this.checkMatchEnd();
            this.updateHud();
        }

        updateCamera() {
            let target = this.player?.active ? this.player : this.getActiveBots().find((bot) => bot.teamId === 1);
            if (!target) target = { x: CONFIG.arena.centerX, y: CONFIG.arena.centerY };
            const rawX = this.viewportWidth / 2 - target.x;
            const rawY = this.viewportHeight / 2 - target.y;
            const desiredX = this.viewportWidth <= CONFIG.arena.width ? clamp(rawX, this.viewportWidth - CONFIG.arena.width, 0) : (this.viewportWidth - CONFIG.arena.width) / 2;
            const desiredY = this.viewportHeight <= CONFIG.arena.height ? clamp(rawY, this.viewportHeight - CONFIG.arena.height, 0) : (this.viewportHeight - CONFIG.arena.height) / 2;
            this.camera.x += (desiredX - this.camera.x) * 0.14;
            this.camera.y += (desiredY - this.camera.y) * 0.14;
            this.updateMouseWorld();
        }

        updateMouseWorld() {
            this.mouse.worldX = this.mouse.x - this.camera.x;
            this.mouse.worldY = this.mouse.y - this.camera.y;
        }

        drawRoundedRect(ctx, x, y, width, height, radius) {
            const r = Math.min(radius, width / 2, height / 2);
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + width - r, y);
            ctx.quadraticCurveTo(x + width, y, x + width, y + r);
            ctx.lineTo(x + width, y + height - r);
            ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
            ctx.lineTo(x + r, y + height);
            ctx.quadraticCurveTo(x, y + height, x, y + height - r);
            ctx.lineTo(x, y + r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
        }

        drawArena(ctx) {
            const width = CONFIG.arena.width;
            const height = CONFIG.arena.height;
            const time = performance.now();

            ctx.fillStyle = "#08000f";
            ctx.fillRect(0, 0, width, height);

            const glow = ctx.createRadialGradient(CONFIG.arena.centerX, CONFIG.arena.centerY, 60, CONFIG.arena.centerX, CONFIG.arena.centerY, 930);
            glow.addColorStop(0, "rgba(83,108,255,.13)");
            glow.addColorStop(.5, "rgba(159,85,255,.055)");
            glow.addColorStop(1, "rgba(8,0,15,0)");
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, width, height);

            for (let index = 0; index < 150; index += 1) {
                const x = (index * 137 + 41) % width;
                const y = (index * 263 + 89) % height;
                const size = index % 17 === 0 ? 3 : index % 5 === 0 ? 2 : 1;
                ctx.fillStyle = index % 9 === 0 ? "rgba(45,226,255,.7)" : index % 13 === 0 ? "rgba(255,216,77,.68)" : "rgba(255,248,255,.5)";
                ctx.fillRect(Math.floor(x), Math.floor(y), size, size);
            }

            ctx.lineWidth = 1;
            for (let x = 0; x <= width; x += 50) {
                const major = x % 250 === 0;
                ctx.strokeStyle = major ? "rgba(45,226,255,.12)" : "rgba(181,108,255,.055)";
                ctx.beginPath();
                ctx.moveTo(x + .5, 0);
                ctx.lineTo(x + .5, height);
                ctx.stroke();
            }
            for (let y = 0; y <= height; y += 50) {
                const major = y % 250 === 0;
                ctx.strokeStyle = major ? "rgba(45,226,255,.12)" : "rgba(181,108,255,.055)";
                ctx.beginPath();
                ctx.moveTo(0, y + .5);
                ctx.lineTo(width, y + .5);
                ctx.stroke();
            }

            ctx.save();
            ctx.strokeStyle = "rgba(181,108,255,.48)";
            ctx.lineWidth = 8;
            ctx.shadowColor = CONFIG.colors.violet;
            ctx.shadowBlur = 16;
            ctx.strokeRect(6, 6, width - 12, height - 12);
            ctx.strokeStyle = "rgba(45,226,255,.5)";
            ctx.lineWidth = 2;
            ctx.strokeRect(15, 15, width - 30, height - 30);
            ctx.restore();

            const corner = 52;
            ctx.fillStyle = CONFIG.colors.cyan;
            [[20, 20], [width - 20, 20], [20, height - 20], [width - 20, height - 20]].forEach(([x, y], index) => {
                const sx = index % 2 === 0 ? 1 : -1;
                const sy = index < 2 ? 1 : -1;
                ctx.fillRect(x, y, sx * corner, sy * 4);
                ctx.fillRect(x, y, sx * 4, sy * corner);
            });

            if (this.mode !== "boss") {
                ctx.save();
                ctx.fillStyle = "rgba(3,0,8,.65)";
                ctx.beginPath();
                ctx.rect(0, 0, width, height);
                ctx.arc(this.safeZone.x, this.safeZone.y, this.safeZone.radius, 0, Math.PI * 2, true);
                ctx.fill("evenodd");

                const pulse = .62 + Math.sin(time / 180) * .16;
                ctx.strokeStyle = `rgba(255,79,112,${pulse})`;
                ctx.lineWidth = 6;
                ctx.shadowColor = CONFIG.colors.red;
                ctx.shadowBlur = 20;
                ctx.setLineDash([18, 10]);
                ctx.lineDashOffset = -(time / 28) % 28;
                ctx.beginPath();
                ctx.arc(this.safeZone.x, this.safeZone.y, this.safeZone.radius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();
            }
        }

        drawWalls(ctx) {
            CONFIG.walls.forEach((wall, index) => {
                ctx.save();
                ctx.shadowColor = "rgba(159,85,255,.28)";
                ctx.shadowBlur = 12;
                ctx.shadowOffsetX = 4;
                ctx.shadowOffsetY = 5;

                ctx.fillStyle = "#12031f";
                ctx.fillRect(wall.x - 3, wall.y - 3, wall.width + 6, wall.height + 6);
                ctx.shadowBlur = 0;

                const gradient = ctx.createLinearGradient(wall.x, wall.y, wall.x, wall.y + wall.height);
                gradient.addColorStop(0, "#4a1f67");
                gradient.addColorStop(.45, "#2a103f");
                gradient.addColorStop(1, "#180728");
                ctx.fillStyle = gradient;
                ctx.fillRect(wall.x, wall.y, wall.width, wall.height);

                ctx.strokeStyle = index % 2 ? "rgba(45,226,255,.55)" : "rgba(201,120,255,.55)";
                ctx.lineWidth = 2;
                ctx.strokeRect(wall.x + 1, wall.y + 1, wall.width - 2, wall.height - 2);

                ctx.fillStyle = "rgba(255,255,255,.08)";
                if (wall.width > wall.height) {
                    ctx.fillRect(wall.x + 8, wall.y + 6, Math.max(0, wall.width - 16), 3);
                    for (let x = wall.x + 13; x < wall.x + wall.width - 8; x += 28) {
                        ctx.fillStyle = index % 2 ? CONFIG.colors.cyan : CONFIG.colors.violet;
                        ctx.fillRect(x, wall.y + wall.height - 7, 8, 2);
                    }
                } else {
                    ctx.fillRect(wall.x + 6, wall.y + 8, 3, Math.max(0, wall.height - 16));
                    for (let y = wall.y + 13; y < wall.y + wall.height - 8; y += 28) {
                        ctx.fillStyle = index % 2 ? CONFIG.colors.cyan : CONFIG.colors.violet;
                        ctx.fillRect(wall.x + wall.width - 7, y, 2, 8);
                    }
                }

                ctx.fillStyle = "#d9c5ea";
                ctx.fillRect(wall.x + 5, wall.y + 5, 3, 3);
                ctx.fillRect(wall.x + wall.width - 8, wall.y + wall.height - 8, 3, 3);
                ctx.restore();
            });
        }

        drawLoot(ctx) {
            const symbols = { health: "+", shield: "◇", weapon: "⌁", speed: "»" };
            const colors = { health: CONFIG.colors.red, shield: CONFIG.colors.cyan, weapon: CONFIG.colors.amber, speed: CONFIG.colors.green };
            this.loot.forEach((item, index) => {
                const pulse = Math.sin(performance.now() / 180 + index) > 0 ? 1 : 0;
                const color = colors[item.type];
                ctx.save();
                ctx.translate(Math.round(item.x), Math.round(item.y));
                ctx.shadowColor = color;
                ctx.shadowBlur = 12 + pulse * 6;

                ctx.fillStyle = "#090111";
                ctx.fillRect(-17, -17, 34, 34);
                ctx.fillStyle = "#2a103f";
                ctx.fillRect(-14, -14, 28, 28);
                ctx.strokeStyle = color;
                ctx.lineWidth = 2;
                ctx.strokeRect(-14, -14, 28, 28);

                ctx.fillStyle = color;
                ctx.fillRect(-14, -14, 6, 3);
                ctx.fillRect(8, -14, 6, 3);
                ctx.fillRect(-14, 11, 6, 3);
                ctx.fillRect(8, 11, 6, 3);

                ctx.shadowBlur = 0;
                ctx.fillStyle = color;
                ctx.font = '14px "Courier New", monospace';
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(symbols[item.type], 1, 1);
                ctx.restore();
            });
        }

        drawCharacter(ctx, character) {
            if (!character.active || character.hp <= 0) return;
            const scale = character.isBoss ? 1.85 : 1;
            const teamColor = character.teamId === 1 ? CONFIG.colors.cyan : CONFIG.colors.red;
            const time = performance.now();

            ctx.save();
            ctx.translate(Math.round(character.x), Math.round(character.y));
            ctx.rotate(character.angle);
            ctx.scale(scale, scale);
            ctx.shadowColor = teamColor;
            ctx.shadowBlur = character.isBoss ? 24 : 11;

            if (character.isBoss) {
                ctx.fillStyle = "#190523";
                ctx.fillRect(-25, -20, 44, 40);
                ctx.fillStyle = character.color;
                ctx.beginPath();
                ctx.moveTo(30, 0);
                ctx.lineTo(12, -20);
                ctx.lineTo(-17, -20);
                ctx.lineTo(-27, -10);
                ctx.lineTo(-27, 10);
                ctx.lineTo(-17, 20);
                ctx.lineTo(12, 20);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = "#45115b";
                ctx.fillRect(-16, -27, 18, 12);
                ctx.fillRect(-16, 15, 18, 12);
                ctx.fillStyle = CONFIG.colors.pink;
                ctx.fillRect(2, -8, 14, 16);
                ctx.fillStyle = "#ffd5f0";
                ctx.fillRect(8, -4, 8, 8);
                ctx.fillStyle = CONFIG.colors.amber;
                ctx.fillRect(-31, -15, 6, 10);
                ctx.fillRect(-31, 5, 6, 10);
                if (Math.sin(time / 80) > 0) {
                    ctx.fillStyle = CONFIG.colors.red;
                    ctx.fillRect(-37, -13, 6, 6);
                    ctx.fillRect(-37, 7, 6, 6);
                }
            } else {
                ctx.fillStyle = "#08000f";
                ctx.beginPath();
                ctx.moveTo(24, 0);
                ctx.lineTo(7, -15);
                ctx.lineTo(-8, -15);
                ctx.lineTo(-18, -8);
                ctx.lineTo(-18, 8);
                ctx.lineTo(-8, 15);
                ctx.lineTo(7, 15);
                ctx.closePath();
                ctx.fill();

                ctx.fillStyle = character.color;
                ctx.beginPath();
                ctx.moveTo(22, 0);
                ctx.lineTo(5, -12);
                ctx.lineTo(-5, -12);
                ctx.lineTo(-14, -6);
                ctx.lineTo(-14, 6);
                ctx.lineTo(-5, 12);
                ctx.lineTo(5, 12);
                ctx.closePath();
                ctx.fill();

                ctx.fillStyle = "#3a1558";
                ctx.fillRect(-9, -17, 12, 6);
                ctx.fillRect(-9, 11, 12, 6);
                ctx.fillStyle = character.teamId === 1 ? "#dffcff" : "#ffe0e8";
                ctx.fillRect(5, -5, 9, 10);
                ctx.fillStyle = teamColor;
                ctx.fillRect(12, -3, 8, 6);

                ctx.fillStyle = CONFIG.colors.amber;
                ctx.fillRect(-20, -8, 5, 5);
                ctx.fillRect(-20, 3, 5, 5);
                if (Math.sin(time / 65 + character.x) > 0) {
                    ctx.fillStyle = CONFIG.colors.pink;
                    ctx.fillRect(-25, -7, 5, 3);
                    ctx.fillRect(-25, 4, 5, 3);
                }
            }

            if (character.skin === "neon") {
                ctx.strokeStyle = CONFIG.colors.green;
                ctx.lineWidth = 2;
                ctx.strokeRect(-8, -10, 8, 20);
            } else if (character.skin === "royal") {
                ctx.fillStyle = CONFIG.colors.amber;
                ctx.fillRect(-3, -17, 7, 4);
            } else if (character.skin === "ghost") {
                ctx.globalAlpha = .72;
            } else if (character.skin === "cyborg") {
                ctx.fillStyle = CONFIG.colors.red;
                ctx.fillRect(7, -4, 4, 4);
            } else if (character.skin === "elite") {
                ctx.fillStyle = CONFIG.colors.orange;
                ctx.fillRect(-3, -15, 8, 3);
                ctx.fillRect(-3, 12, 8, 3);
            }

            ctx.shadowBlur = 0;
            if (character.shield > 0) {
                ctx.strokeStyle = "rgba(45,226,255,.78)";
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 3]);
                ctx.lineDashOffset = -(time / 70) % 8;
                ctx.beginPath();
                ctx.arc(0, 0, character.isBoss ? 31 : 23, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            ctx.restore();

            if (character.isBoss || character instanceof Bot) {
                const width = character.isBoss ? 110 : 50;
                const y = character.y - (character.isBoss ? 66 : 35);
                const ratio = clamp(character.hp / character.maxHp, 0, 1);
                ctx.fillStyle = "#08000f";
                ctx.fillRect(Math.round(character.x - width / 2), Math.round(y), width, 8);
                ctx.strokeStyle = "rgba(181,108,255,.42)";
                ctx.lineWidth = 1;
                ctx.strokeRect(Math.round(character.x - width / 2), Math.round(y), width, 8);
                ctx.fillStyle = character.teamId === 1 ? CONFIG.colors.cyan : CONFIG.colors.red;
                ctx.fillRect(Math.round(character.x - width / 2 + 2), Math.round(y + 2), Math.max(0, (width - 4) * ratio), 4);
            }
        }

        drawProjectiles(ctx) {
            this.projectiles.forEach((projectile) => {
                ctx.save();
                ctx.translate(Math.round(projectile.x), Math.round(projectile.y));
                ctx.rotate(projectile.angle);
                ctx.shadowColor = projectile.color;
                ctx.shadowBlur = 11;
                ctx.fillStyle = projectile.color;
                ctx.fillRect(-12, -2, 15, 4);
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(-2, -1, 5, 2);
                ctx.restore();
            });

            this.grenades.forEach((grenade) => {
                ctx.save();
                ctx.translate(Math.round(grenade.x), Math.round(grenade.y));
                ctx.fillStyle = "#12031f";
                ctx.fillRect(-7, -7, 14, 14);
                ctx.strokeStyle = CONFIG.colors.amber;
                ctx.lineWidth = 2;
                ctx.strokeRect(-7, -7, 14, 14);
                ctx.fillStyle = CONFIG.colors.red;
                ctx.fillRect(-2, -10, 4, 4);
                ctx.restore();
            });

            this.rockets.forEach((rocket) => {
                ctx.save();
                ctx.translate(Math.round(rocket.x), Math.round(rocket.y));
                ctx.rotate(rocket.angle);
                ctx.fillStyle = "#e6d9ef";
                ctx.fillRect(-9, -4, 18, 8);
                ctx.fillStyle = CONFIG.colors.cyan;
                ctx.fillRect(5, -2, 7, 4);
                ctx.fillStyle = CONFIG.colors.red;
                ctx.fillRect(-14, -3, 5, 6);
                ctx.fillStyle = CONFIG.colors.amber;
                ctx.fillRect(-19, -2, 5, 4);
                ctx.restore();
            });
        }

        drawEffects(ctx) {
            this.effects.forEach((effect) => {
                const alpha = clamp(effect.life / effect.maxLife, 0, 1);
                ctx.save();
                ctx.globalAlpha = alpha;
                if (effect.type === "particle") {
                    const size = Math.max(2, Math.round(effect.size));
                    ctx.fillStyle = effect.color;
                    ctx.fillRect(Math.round(effect.x - size / 2), Math.round(effect.y - size / 2), size, size);
                } else if (effect.type === "text") {
                    ctx.fillStyle = effect.color;
                    ctx.font = `700 ${effect.size}px "Arial Narrow", sans-serif`;
                    ctx.textAlign = "center";
                    ctx.shadowColor = effect.color;
                    ctx.shadowBlur = 8;
                    ctx.fillText(effect.text, Math.round(effect.x), Math.round(effect.y));
                } else if (effect.type === "explosion" || effect.type === "burst" || effect.type === "shockwave") {
                    const progress = 1 - alpha;
                    const radius = effect.radius * (.2 + progress * .8);
                    ctx.translate(Math.round(effect.x), Math.round(effect.y));
                    ctx.strokeStyle = effect.color;
                    ctx.shadowColor = effect.color;
                    ctx.shadowBlur = 18;
                    ctx.lineWidth = Math.max(2, 8 * alpha);
                    ctx.strokeRect(-radius, -radius, radius * 2, radius * 2);
                    ctx.globalAlpha = alpha * .7;
                    ctx.strokeStyle = CONFIG.colors.amber;
                    ctx.lineWidth = Math.max(1, 4 * alpha);
                    ctx.strokeRect(-radius * .62, -radius * .62, radius * 1.24, radius * 1.24);
                } else if (effect.type === "slash") {
                    ctx.translate(effect.x, effect.y);
                    ctx.rotate(effect.size);
                    ctx.strokeStyle = effect.color;
                    ctx.shadowColor = effect.color;
                    ctx.shadowBlur = 12;
                    ctx.lineWidth = 8;
                    ctx.setLineDash([14, 5]);
                    ctx.beginPath();
                    ctx.arc(0, 0, effect.radius, -Math.PI / 3, Math.PI / 3);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }
                ctx.restore();
            });
        }

        drawDebug(ctx) {
            this.getActiveBots().forEach((bot) => {
                const selected = bot.id === this.selectedBotId;
                if (this.debug.paths && bot.ai.path.length) {
                    ctx.save();
                    ctx.strokeStyle = selected ? "rgba(45,226,255,.95)" : "rgba(181,108,255,.3)";
                    ctx.lineWidth = selected ? 3 : 1.5;
                    ctx.setLineDash([7, 6]);
                    ctx.lineDashOffset = -(performance.now() / 60) % 13;
                    ctx.beginPath();
                    ctx.moveTo(bot.x, bot.y);
                    for (let index = bot.ai.pathIndex; index < bot.ai.path.length; index += 1) {
                        ctx.lineTo(bot.ai.path[index].x, bot.ai.path[index].y);
                    }
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.restore();
                }

                const target = this.getActiveCharacters().find((character) => character.id === bot.ai.targetId);
                if (this.debug.vision && target) {
                    ctx.save();
                    ctx.strokeStyle = bot.ai.hasLineOfSight ? "rgba(116,242,140,.5)" : "rgba(255,79,112,.32)";
                    ctx.lineWidth = selected ? 2 : 1;
                    ctx.setLineDash(bot.ai.hasLineOfSight ? [] : [4, 5]);
                    ctx.beginPath();
                    ctx.moveTo(bot.x, bot.y);
                    ctx.lineTo(target.x, target.y);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.restore();
                }

                if (this.debug.targets && bot.ai.predictedPoint) {
                    const point = bot.ai.predictedPoint;
                    ctx.save();
                    ctx.strokeStyle = CONFIG.colors.amber;
                    ctx.lineWidth = selected ? 2 : 1;
                    ctx.strokeRect(point.x - 8, point.y - 8, 16, 16);
                    ctx.beginPath();
                    ctx.moveTo(point.x - 13, point.y);
                    ctx.lineTo(point.x - 5, point.y);
                    ctx.moveTo(point.x + 5, point.y);
                    ctx.lineTo(point.x + 13, point.y);
                    ctx.moveTo(point.x, point.y - 13);
                    ctx.lineTo(point.x, point.y - 5);
                    ctx.moveTo(point.x, point.y + 5);
                    ctx.lineTo(point.x, point.y + 13);
                    ctx.stroke();
                    ctx.restore();
                }

                if (this.debug.states) {
                    ctx.save();
                    ctx.font = `${selected ? "700 11px" : "600 9px"} "Arial Narrow", sans-serif`;
                    ctx.textAlign = "center";
                    const label = bot.isBoss ? `${STATE_LABELS[bot.ai.state]} · ${bot.ai.minimaxAction}` : `${STATE_LABELS[bot.ai.state]} · ${ROLE_LABELS[bot.role] || bot.role}`;
                    const width = ctx.measureText(label).width + 14;
                    const x = Math.round(bot.x - width / 2);
                    const y = Math.round(bot.y + (bot.isBoss ? 58 : 27));
                    ctx.fillStyle = "rgba(8,0,15,.88)";
                    ctx.fillRect(x, y, width, 20);
                    ctx.strokeStyle = STATE_COLORS[bot.ai.state] || CONFIG.colors.cyan;
                    ctx.lineWidth = selected ? 2 : 1;
                    ctx.strokeRect(x, y, width, 20);
                    ctx.fillStyle = "#fff8ff";
                    ctx.fillText(label, bot.x, y + 14);
                    ctx.restore();
                }

                if (selected) {
                    ctx.save();
                    ctx.strokeStyle = CONFIG.colors.cyan;
                    ctx.lineWidth = 2;
                    ctx.setLineDash([5, 4]);
                    ctx.beginPath();
                    ctx.arc(bot.x, bot.y, bot.radius + 12, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = CONFIG.colors.amber;
                    ctx.fillRect(bot.x - 2, bot.y - bot.radius - 18, 4, 4);
                    ctx.restore();
                }
            });
        }

        drawMinimap(ctx) {
            const size = 148;
            const x = 16;
            const y = this.viewportHeight - size - 16;
            const scale = size / CONFIG.arena.width;
            ctx.save();

            ctx.fillStyle = "rgba(8,0,15,.9)";
            ctx.fillRect(x, y, size, size);
            ctx.strokeStyle = "rgba(45,226,255,.58)";
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, size, size);
            ctx.fillStyle = "rgba(181,108,255,.18)";
            ctx.fillRect(x + 5, y + 5, size - 10, 2);
            ctx.fillRect(x + 5, y + size - 7, size - 10, 2);

            ctx.beginPath();
            ctx.rect(x + 3, y + 3, size - 6, size - 6);
            ctx.clip();

            ctx.strokeStyle = "rgba(181,108,255,.08)";
            ctx.lineWidth = 1;
            for (let grid = 0; grid <= size; grid += size / 6) {
                ctx.beginPath();
                ctx.moveTo(x + grid, y);
                ctx.lineTo(x + grid, y + size);
                ctx.moveTo(x, y + grid);
                ctx.lineTo(x + size, y + grid);
                ctx.stroke();
            }

            if (this.mode !== "boss") {
                ctx.strokeStyle = "rgba(255,79,112,.72)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(x + this.safeZone.x * scale, y + this.safeZone.y * scale, this.safeZone.radius * scale, 0, Math.PI * 2);
                ctx.stroke();
            }

            CONFIG.walls.forEach((wall) => {
                ctx.fillStyle = "rgba(181,108,255,.46)";
                ctx.fillRect(x + wall.x * scale, y + wall.y * scale, Math.max(1, wall.width * scale), Math.max(1, wall.height * scale));
            });

            this.getActiveCharacters().forEach((character) => {
                ctx.fillStyle = character.id === "player" ? CONFIG.colors.amber : character.teamId === 1 ? CONFIG.colors.cyan : CONFIG.colors.red;
                const pointSize = character.isBoss ? 6 : character.id === "player" ? 4 : 3;
                ctx.fillRect(Math.round(x + character.x * scale - pointSize / 2), Math.round(y + character.y * scale - pointSize / 2), pointSize, pointSize);
            });
            ctx.restore();
        }

        drawCrosshair(ctx) {
            if (this.state !== "PLAYING" || !this.player?.active) return;
            ctx.save();
            ctx.translate(Math.round(this.mouse.x), Math.round(this.mouse.y));
            ctx.strokeStyle = CONFIG.colors.cyan;
            ctx.fillStyle = CONFIG.colors.cyan;
            ctx.lineWidth = 2;
            ctx.shadowColor = CONFIG.colors.cyan;
            ctx.shadowBlur = 10;

            ctx.strokeRect(-6, -6, 12, 12);
            ctx.fillRect(-19, -1, 8, 2);
            ctx.fillRect(11, -1, 8, 2);
            ctx.fillRect(-1, -19, 2, 8);
            ctx.fillRect(-1, 11, 2, 8);
            ctx.fillStyle = CONFIG.colors.pink;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }

        drawCountdown(ctx) {
            if (this.state !== "COUNTDOWN") return;
            const remaining = Math.ceil((this.countdownEndsAt - performance.now()) / 1000);
            const text = remaining > 0 ? remaining : this.mode === "boss" ? "ENFRENTE O TITÃ" : "COMBATE";
            ctx.save();
            ctx.fillStyle = "#fff8ff";
            ctx.strokeStyle = "#45135e";
            ctx.lineWidth = remaining > 0 ? 8 : 5;
            ctx.shadowColor = CONFIG.colors.cyan;
            ctx.shadowBlur = 28;
            ctx.font = `${remaining > 0 ? 74 : 32}px "Courier New", monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.strokeText(text, this.viewportWidth / 2, this.viewportHeight / 2);
            ctx.fillText(text, this.viewportWidth / 2, this.viewportHeight / 2);
            ctx.restore();
        }

        render() {
            const ctx = this.ctx;
            ctx.imageSmoothingEnabled = false;
            ctx.clearRect(0, 0, this.viewportWidth, this.viewportHeight);
            ctx.fillStyle = "#030006";
            ctx.fillRect(0, 0, this.viewportWidth, this.viewportHeight);
            if (this.state === "MENU") return;

            this.updateCamera();
            ctx.save();
            ctx.translate(Math.round(this.camera.x), Math.round(this.camera.y));
            this.drawArena(ctx);
            this.drawWalls(ctx);
            this.drawLoot(ctx);
            this.drawEffects(ctx);
            this.drawProjectiles(ctx);
            this.getActiveCharacters().forEach((character) => this.drawCharacter(ctx, character));
            this.drawDebug(ctx);
            ctx.restore();
            this.drawMinimap(ctx);
            this.drawCrosshair(ctx);
            this.drawCountdown(ctx);

            if (this.player && !this.player.active && this.state === "PLAYING" && this.getActiveBots().some((bot) => bot.teamId === 1)) {
                ctx.save();
                ctx.fillStyle = CONFIG.colors.amber;
                ctx.strokeStyle = "#3b164f";
                ctx.lineWidth = 4;
                ctx.font = '700 15px "Courier New", monospace';
                ctx.textAlign = "center";
                ctx.strokeText("ASSISTINDO ALIADO", this.viewportWidth / 2, 92);
                ctx.fillText("ASSISTINDO ALIADO", this.viewportWidth / 2, 92);
                ctx.restore();
            }
        }

        loop(timestamp) {
            const rawDelta = (timestamp - this.lastFrameAt) / 1000;
            this.lastFrameAt = timestamp;
            this.delta = clamp(rawDelta || 1 / 60, 1 / 240, 0.04);
            this.update(this.delta, timestamp);
            this.render();
            requestAnimationFrame(this.loop);
        }
    }

    window.addEventListener("DOMContentLoaded", () => {
        window.MegaArenaGame = new ArenaGame();
    });
}());
