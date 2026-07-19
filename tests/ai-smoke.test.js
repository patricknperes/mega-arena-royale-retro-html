"use strict";

const fs = require("fs");
const vm = require("vm");
const path = require("path");

const root = path.resolve(__dirname, "..");
global.window = global;
global.localStorage = {
    data: new Map(),
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; },
    setItem(key, value) { this.data.set(key, String(value)); },
    removeItem(key) { this.data.delete(key); }
};

function load(file) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    vm.runInThisContext(source, { filename: file });
}

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

load("js/config.js");
window.SaveSystem = {
    ai: null,
    loadAiData() { return this.ai; },
    saveAiData(value) { this.ai = value; }
};
load("js/ai.js");

const { AStarNavigator, PlayerModel, GeneticEvolution, hasLineOfSight, chooseBossAction } = window.GameAI;

const navigator = new AStarNavigator(window.MAR_CONFIG.arena, window.MAR_CONFIG.walls, 50, 22);
const pathResult = navigator.findPath({ x: 600, y: 670 }, { x: 900, y: 670 });
assert(pathResult.length > 1, "A* deveria produzir um caminho ao redor da parede central.");
assert(pathResult.every((point) => !window.MAR_CONFIG.walls.some((wall) => point.x >= wall.x && point.x <= wall.x + wall.width && point.y >= wall.y && point.y <= wall.y + wall.height)), "O caminho A* não pode conter pontos dentro de paredes.");

assert(hasLineOfSight({ x: 500, y: 500 }, { x: 550, y: 500 }, window.MAR_CONFIG.walls), "Uma linha curta sem obstáculos deveria estar livre.");
assert(!hasLineOfSight({ x: 600, y: 670 }, { x: 900, y: 670 }, window.MAR_CONFIG.walls), "A parede central deveria bloquear a linha de visão.");

const model = new PlayerModel();
model.dodgeLeft = 8;
model.dodgeRight = 1;
const prediction = model.predict(
    { x: 300, y: 100, velocity: { x: 120, y: 0 } },
    { x: 100, y: 100 },
    600,
    1,
    1
);
assert(prediction.x > 300, "A mira preditiva deve mirar à frente de um alvo em movimento.");
assert(Math.abs(prediction.y - 100) > 0.1, "A modelagem de esquiva deve deslocar a previsão lateralmente.");

const decision = chooseBossAction({ bossHp: 800, bossMaxHp: 1000, playerHp: 45, playerMaxHp: 100, distance: 420, playerCovered: false }, 2);
assert(["PRESSURE", "BARRAGE", "CHARGE", "RETREAT"].includes(decision.action), "Minimax deve escolher uma ação tática válida.");
assert(Number.isFinite(decision.score), "A avaliação minimax deve retornar um valor numérico.");

const evolution = new GeneticEvolution(8);
const bots = Array.from({ length: 6 }, (_, index) => ({
    genome: evolution.assignGenome(index),
    stats: {
        damageDealt: 100 + index * 70,
        kills: index % 3,
        items: index % 2,
        survivalTime: 35 + index * 4,
        shots: 20,
        hits: 7 + index,
        fitness: 0
    }
}));
const oldGeneration = evolution.generation;
const result = evolution.evolve(bots, 60, model);
assert(result.evolved, "A população deveria evoluir quando há bots avaliados.");
assert(evolution.generation === oldGeneration + 1, "A geração precisa ser incrementada ao final da evolução.");
assert(evolution.population.length === 8, "O tamanho da população genética deve permanecer estável.");
assert(window.SaveSystem.ai && window.SaveSystem.ai.generation === evolution.generation, "A nova população precisa ser persistida.");

console.log("AI smoke tests: OK");
console.log(JSON.stringify({
    pathNodes: pathResult.length,
    predictedPoint: { x: Math.round(prediction.x), y: Math.round(prediction.y) },
    bossAction: decision.action,
    minimaxNodes: decision.nodes,
    generation: evolution.generation,
    bestFitness: result.bestFitness
}, null, 2));
