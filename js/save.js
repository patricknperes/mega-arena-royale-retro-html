(function () {
    "use strict";

    const STORAGE_KEY = "mar_save_v2";
    const AI_KEY = "mar_ai_population_v2";

    const defaultMissions = () => [
        { id: "matches", label: "Jogar partidas", target: 3, current: 0, reward: 55, claimed: false },
        { id: "kills", label: "Eliminar inimigos", target: 10, current: 0, reward: 65, claimed: false },
        { id: "damage", label: "Causar dano", target: 1200, current: 0, reward: 80, claimed: false },
        { id: "wins", label: "Vencer ou derrotar o Titã", target: 1, current: 0, reward: 110, claimed: false }
    ];

    const defaultSave = () => ({
        version: 2,
        coins: 0,
        diamonds: 0,
        bossLevel: 1,
        inventory: {
            rifle: false,
            vest: false,
            ninja: false,
            sword: false,
            grenade: false,
            regen: false,
            boots: false,
            titanHeart: false,
            vampire: false,
            skins: { default: true, neon: false, royal: false, ghost: false, cyborg: false },
            equippedSkin: "default"
        },
        pass: {
            vip: false,
            claimedFree: [],
            claimedVip: [],
            missions: defaultMissions()
        },
        stats: {
            matches: 0,
            wins: 0,
            kills: 0,
            damage: 0,
            bossWins: 0
        }
    });

    function deepMerge(target, source) {
        if (!source || typeof source !== "object") return target;
        Object.keys(source).forEach((key) => {
            const value = source[key];
            if (value && typeof value === "object" && !Array.isArray(value)) {
                target[key] = deepMerge(target[key] && typeof target[key] === "object" ? target[key] : {}, value);
            } else {
                target[key] = value;
            }
        });
        return target;
    }

    function safeParse(value, fallback) {
        try {
            return value ? JSON.parse(value) : fallback;
        } catch (error) {
            console.warn("Save inválido; usando padrão.", error);
            return fallback;
        }
    }

    function migrateLegacy() {
        const legacyInventory = safeParse(localStorage.getItem("br_inventario"), null);
        const legacyPass = safeParse(localStorage.getItem("br_passe"), null);
        const hasLegacy = localStorage.getItem("br_moedas") !== null || legacyInventory || legacyPass;
        if (!hasLegacy) return null;

        const save = defaultSave();
        save.coins = Number.parseInt(localStorage.getItem("br_moedas"), 10) || 0;
        save.diamonds = Number.parseInt(localStorage.getItem("br_diamantes"), 10) || 0;
        save.bossLevel = Number.parseInt(localStorage.getItem("br_nivel_chefe"), 10) || 1;

        if (legacyInventory) {
            save.inventory.rifle = Boolean(legacyInventory.rifle);
            save.inventory.vest = Boolean(legacyInventory.colete);
            save.inventory.ninja = Boolean(legacyInventory.ninja);
            save.inventory.sword = Boolean(legacyInventory.espada);
            save.inventory.grenade = Boolean(legacyInventory.granada);
            save.inventory.regen = Boolean(legacyInventory.regen);
            save.inventory.boots = Boolean(legacyInventory.botas);
            save.inventory.titanHeart = Boolean(legacyInventory.tita);
            save.inventory.vampire = Boolean(legacyInventory.vampiro);
            save.inventory.skins.neon = Boolean(legacyInventory.skins?.neon);
            save.inventory.skins.royal = Boolean(legacyInventory.skins?.realeza || legacyInventory.skins?.dourada);
            save.inventory.skins.ghost = Boolean(legacyInventory.skins?.fantasma);
            save.inventory.skins.cyborg = Boolean(legacyInventory.skins?.ciborgue);
            const skinMap = { padrao: "default", neon: "neon", realeza: "royal", dourada: "royal", fantasma: "ghost", ciborgue: "cyborg" };
            save.inventory.equippedSkin = skinMap[legacyInventory.skinEquipada] || "default";
        }

        if (legacyPass) {
            save.pass.vip = Boolean(legacyPass.vip);
            const legacyMissions = Array.isArray(legacyPass.missoes) ? legacyPass.missoes : [];
            legacyMissions.slice(0, 4).forEach((mission, index) => {
                save.pass.missions[index].current = Number(mission.atual) || 0;
                save.pass.missions[index].target = Number(mission.meta) || save.pass.missions[index].target;
                save.pass.missions[index].reward = Number(mission.premio) || save.pass.missions[index].reward;
            });
        }

        return save;
    }

    let state = (() => {
        const current = safeParse(localStorage.getItem(STORAGE_KEY), null);
        if (current) return deepMerge(defaultSave(), current);
        const migrated = migrateLegacy();
        return migrated || defaultSave();
    })();

    function persist() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function addMissionProgress(id, value) {
        const mission = state.pass.missions.find((item) => item.id === id);
        if (!mission || mission.claimed) return;
        mission.current = Math.min(mission.target, mission.current + Math.max(0, value));
        persist();
    }

    function claimMission(id) {
        const mission = state.pass.missions.find((item) => item.id === id);
        if (!mission || mission.claimed || mission.current < mission.target) return false;
        state.diamonds += mission.reward;
        mission.claimed = true;
        persist();
        return true;
    }

    function getTier() {
        return Math.min(window.MAR_CONFIG.pass.tiers, Math.floor(state.diamonds / window.MAR_CONFIG.pass.diamondsPerTier));
    }

    function claimTier(tier, vip) {
        const currentTier = getTier();
        if (tier > currentTier || tier < 1) return false;
        if (vip && !state.pass.vip) return false;
        const list = vip ? state.pass.claimedVip : state.pass.claimedFree;
        if (list.includes(tier)) return false;

        if (vip) {
            if (tier === window.MAR_CONFIG.pass.tiers) {
                state.inventory.skins.cyborg = true;
                state.inventory.equippedSkin = "cyborg";
            } else {
                state.coins += tier * 65;
            }
        } else if (tier === window.MAR_CONFIG.pass.tiers) {
            state.coins += 1800;
        } else if (tier % 2 === 0) {
            state.coins += tier * 28;
        } else {
            state.diamonds += 12;
        }

        list.push(tier);
        persist();
        return true;
    }

    function buyVip() {
        if (state.pass.vip || state.coins < window.MAR_CONFIG.pass.vipCost) return false;
        state.coins -= window.MAR_CONFIG.pass.vipCost;
        state.pass.vip = true;
        persist();
        return true;
    }

    function buyStoreItem(item) {
        if (!item || state.coins < item.price) return false;
        if (item.skin) {
            if (state.inventory.skins[item.skin]) {
                state.inventory.equippedSkin = item.skin;
                persist();
                return true;
            }
            state.coins -= item.price;
            state.inventory.skins[item.skin] = true;
            state.inventory.equippedSkin = item.skin;
            persist();
            return true;
        }
        if (state.inventory[item.id]) return false;
        state.coins -= item.price;
        state.inventory[item.id] = true;
        persist();
        return true;
    }

    function equipSkin(skin) {
        if (!state.inventory.skins[skin]) return false;
        state.inventory.equippedSkin = skin;
        persist();
        return true;
    }

    function recordMatch(summary) {
        state.stats.matches += 1;
        state.stats.kills += summary.kills || 0;
        state.stats.damage += Math.round(summary.damage || 0);
        if (summary.victory) state.stats.wins += 1;
        if (summary.bossVictory) state.stats.bossWins += 1;
        state.coins += summary.coins || 0;
        if (summary.bossVictory) state.bossLevel = Math.min(99, state.bossLevel + 1);

        addMissionProgress("matches", 1);
        addMissionProgress("kills", summary.kills || 0);
        addMissionProgress("damage", summary.damage || 0);
        if (summary.victory || summary.bossVictory) addMissionProgress("wins", 1);
        persist();
    }

    function loadAiData() {
        return safeParse(localStorage.getItem(AI_KEY), null);
    }

    function saveAiData(data) {
        localStorage.setItem(AI_KEY, JSON.stringify(data));
    }

    function reset() {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(AI_KEY);
        ["br_moedas", "br_diamantes", "br_inventario", "br_nivel_chefe", "br_passe"].forEach((key) => localStorage.removeItem(key));
        state = defaultSave();
        persist();
    }

    persist();

    window.SaveSystem = {
        get data() { return state; },
        persist,
        addMissionProgress,
        claimMission,
        getTier,
        claimTier,
        buyVip,
        buyStoreItem,
        equipSkin,
        recordMatch,
        loadAiData,
        saveAiData,
        reset
    };
}());
