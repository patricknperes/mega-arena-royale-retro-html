(function () {
    "use strict";

    const walls = [
        { x: 650, y: 650, width: 200, height: 44 },
        { x: 728, y: 538, width: 44, height: 224 },
        { x: 285, y: 285, width: 180, height: 34 },
        { x: 285, y: 319, width: 34, height: 126 },
        { x: 500, y: 190, width: 34, height: 176 },
        { x: 1035, y: 285, width: 180, height: 34 },
        { x: 1181, y: 319, width: 34, height: 126 },
        { x: 966, y: 190, width: 34, height: 176 },
        { x: 285, y: 1181, width: 180, height: 34 },
        { x: 285, y: 1055, width: 34, height: 126 },
        { x: 500, y: 1134, width: 34, height: 176 },
        { x: 1035, y: 1181, width: 180, height: 34 },
        { x: 1181, y: 1055, width: 34, height: 126 },
        { x: 966, y: 1134, width: 34, height: 176 },
        { x: 90, y: 690, width: 58, height: 120 },
        { x: 1352, y: 690, width: 58, height: 120 },
        { x: 560, y: 420, width: 120, height: 30 },
        { x: 820, y: 420, width: 120, height: 30 },
        { x: 560, y: 1050, width: 120, height: 30 },
        { x: 820, y: 1050, width: 120, height: 30 }
    ];

    const lootSpawns = [
        { x: 400, y: 400, type: "weapon" },
        { x: 1100, y: 1200, type: "health" },
        { x: 750, y: 455, type: "shield" },
        { x: 245, y: 750, type: "speed" },
        { x: 1100, y: 400, type: "weapon" },
        { x: 400, y: 1200, type: "health" },
        { x: 750, y: 1215, type: "shield" },
        { x: 1255, y: 750, type: "speed" },
        { x: 750, y: 250, type: "health" },
        { x: 750, y: 950, type: "weapon" }
    ];

    const storeItems = [
        { id: "rifle", icon: "⌁", type: "Arma", name: "Rifle de Precisão", description: "Aumenta o dano inicial dos disparos de 13 para 18.", price: 350 },
        { id: "vest", icon: "◆", type: "Proteção", name: "Colete Tático", description: "Inicia cada partida com 55 pontos de escudo.", price: 260 },
        { id: "ninja", icon: "↯", type: "Mobilidade", name: "Treinamento Ninja", description: "Aumenta a velocidade-base e reduz o intervalo da esquiva.", price: 520 },
        { id: "sword", icon: "⚔", type: "Habilidade", name: "Espada de Plasma", description: "Libera um ataque corpo a corpo de alto impacto na tecla 1.", price: 640 },
        { id: "grenade", icon: "◉", type: "Habilidade", name: "Granadas", description: "Libera explosivos de área na tecla 2.", price: 820 },
        { id: "regen", icon: "+", type: "Sobrevivência", name: "Módulo Regenerador", description: "Recupera vida lentamente quando o jogador não está no máximo.", price: 1050 },
        { id: "boots", icon: "»", type: "Mobilidade", name: "Botas Vetoriais", description: "Aumenta permanentemente a velocidade de movimento.", price: 1250 },
        { id: "titanHeart", icon: "♥", type: "Sobrevivência", name: "Coração de Titã", description: "Eleva a vida máxima de 100 para 145.", price: 1580 },
        { id: "vampire", icon: "◈", type: "Passiva", name: "Vampirismo", description: "Recupera 18 de vida sempre que você elimina um oponente.", price: 2100 },
        { id: "skinNeon", icon: "✦", type: "Skin", name: "Operador Neon", description: "Visual ciano com projéteis luminosos.", price: 780, skin: "neon" },
        { id: "skinRoyal", icon: "♛", type: "Skin", name: "Comandante Real", description: "Visual violeta com acabamento dourado.", price: 1350, skin: "royal" },
        { id: "skinGhost", icon: "◌", type: "Skin", name: "Espectro", description: "Visual translúcido e silencioso.", price: 1700, skin: "ghost" }
    ];

    const difficulties = {
        1: { botSpeed: 0.92, cooldownScale: 1.22, accuracyScale: 0.76, thinkInterval: 620, reward: 1 },
        2: { botSpeed: 1.04, cooldownScale: 1.0, accuracyScale: 0.92, thinkInterval: 500, reward: 1.35 },
        3: { botSpeed: 1.16, cooldownScale: 0.86, accuracyScale: 1.04, thinkInterval: 390, reward: 1.75 },
        4: { botSpeed: 1.28, cooldownScale: 0.72, accuracyScale: 1.16, thinkInterval: 300, reward: 2.25 }
    };

    window.MAR_CONFIG = Object.freeze({
        version: "2.0.0",
        arena: { width: 1500, height: 1500, centerX: 750, centerY: 750 },
        walls,
        lootSpawns,
        storeItems,
        difficulties,
        colors: {
            cyan: "#2de2ff",
            blue: "#536cff",
            green: "#74f28c",
            amber: "#ffd84d",
            red: "#ff4f70",
            violet: "#b56cff",
            pink: "#ff4fa3",
            purple: "#9f55ff",
            space: "#08000f"
        },
        safeZone: {
            initialRadius: 1040,
            finalRadius: 150,
            shrinkPerSecond: 5.2,
            damagePerTick: 9,
            tickMs: 1000
        },
        projectile: {
            playerSpeed: 680,
            botSpeed: 590,
            lifetime: 2.4
        },
        player: {
            radius: 16,
            baseSpeed: 220,
            baseDamage: 13,
            fireCooldown: 0.26,
            dodgeDuration: 0.22,
            dodgeCooldown: 1.75
        },
        pass: {
            tiers: 20,
            diamondsPerTier: 100,
            vipCost: 8000
        }
    });
}());
