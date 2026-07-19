(function () {
    "use strict";

    const CONFIG = window.MAR_CONFIG;

    const AI_STATES = Object.freeze({
        WANDER: "WANDER",
        ATTACK: "ATTACK",
        FLEE: "FLEE",
        SEARCH: "SEARCH",
        SEEK_ITEM: "SEEK_ITEM",
        RETURN_ZONE: "RETURN_ZONE"
    });

    const STATE_LABELS = Object.freeze({
        WANDER: "Explorar",
        ATTACK: "Atacar",
        FLEE: "Fugir",
        SEARCH: "Procurar",
        SEEK_ITEM: "Buscar item",
        RETURN_ZONE: "Voltar à zona"
    });

    const ROLES = ["suppressor", "flanker", "scout"];

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function randomRange(min, max) {
        return min + Math.random() * (max - min);
    }

    function distance(a, b) {
        return Math.hypot(b.x - a.x, b.y - a.y);
    }

    function normalize(x, y) {
        const length = Math.hypot(x, y);
        if (length < 0.0001) return { x: 0, y: 0 };
        return { x: x / length, y: y / length };
    }

    function pointInsideRect(x, y, rect, padding = 0) {
        return x >= rect.x - padding && x <= rect.x + rect.width + padding && y >= rect.y - padding && y <= rect.y + rect.height + padding;
    }

    function segmentIntersectsRect(x1, y1, x2, y2, rect, padding = 0) {
        const left = rect.x - padding;
        const right = rect.x + rect.width + padding;
        const top = rect.y - padding;
        const bottom = rect.y + rect.height + padding;

        if (pointInsideRect(x1, y1, rect, padding) || pointInsideRect(x2, y2, rect, padding)) return true;

        const dx = x2 - x1;
        const dy = y2 - y1;
        let t0 = 0;
        let t1 = 1;
        const checks = [
            [-dx, x1 - left],
            [dx, right - x1],
            [-dy, y1 - top],
            [dy, bottom - y1]
        ];

        for (const [p, q] of checks) {
            if (Math.abs(p) < 1e-9) {
                if (q < 0) return false;
                continue;
            }
            const r = q / p;
            if (p < 0) {
                if (r > t1) return false;
                if (r > t0) t0 = r;
            } else {
                if (r < t0) return false;
                if (r < t1) t1 = r;
            }
        }
        return true;
    }

    function hasLineOfSight(from, to, walls, padding = 2) {
        return !walls.some((wall) => segmentIntersectsRect(from.x, from.y, to.x, to.y, wall, padding));
    }

    function makeGenome() {
        return {
            idealRange: randomRange(180, 330),
            fleeThreshold: randomRange(0.18, 0.42),
            attackRange: randomRange(380, 580),
            shotCooldown: randomRange(0.42, 0.92),
            accuracy: randomRange(0.68, 0.96),
            leadFactor: randomRange(0.68, 1.18),
            aggression: randomRange(0.38, 0.9),
            itemBias: randomRange(0.25, 0.85),
            flankBias: randomRange(0.2, 0.9),
            searchPersistence: randomRange(2.5, 6.5)
        };
    }

    function normalizeGenome(genome) {
        const base = makeGenome();
        const merged = { ...base, ...(genome || {}) };
        merged.idealRange = clamp(merged.idealRange, 130, 390);
        merged.fleeThreshold = clamp(merged.fleeThreshold, 0.1, 0.58);
        merged.attackRange = clamp(merged.attackRange, 280, 680);
        merged.shotCooldown = clamp(merged.shotCooldown, 0.24, 1.3);
        merged.accuracy = clamp(merged.accuracy, 0.48, 0.995);
        merged.leadFactor = clamp(merged.leadFactor, 0.35, 1.55);
        merged.aggression = clamp(merged.aggression, 0.15, 1);
        merged.itemBias = clamp(merged.itemBias, 0.05, 1);
        merged.flankBias = clamp(merged.flankBias, 0, 1);
        merged.searchPersistence = clamp(merged.searchPersistence, 1.5, 9);
        return merged;
    }

    class AStarNavigator {
        constructor(arena, walls, cellSize = 50, clearance = 20) {
            this.arena = arena;
            this.walls = walls;
            this.cellSize = cellSize;
            this.clearance = clearance;
            this.cols = Math.ceil(arena.width / cellSize);
            this.rows = Math.ceil(arena.height / cellSize);
            this.blocked = new Set();
            this.buildGrid();
        }

        key(col, row) {
            return `${col},${row}`;
        }

        buildGrid() {
            this.blocked.clear();
            for (let row = 0; row < this.rows; row += 1) {
                for (let col = 0; col < this.cols; col += 1) {
                    const center = this.cellToWorld(col, row);
                    if (this.walls.some((wall) => pointInsideRect(center.x, center.y, wall, this.clearance))) {
                        this.blocked.add(this.key(col, row));
                    }
                }
            }
        }

        worldToCell(point) {
            return {
                col: clamp(Math.floor(point.x / this.cellSize), 0, this.cols - 1),
                row: clamp(Math.floor(point.y / this.cellSize), 0, this.rows - 1)
            };
        }

        cellToWorld(col, row) {
            return {
                x: clamp(col * this.cellSize + this.cellSize / 2, 12, this.arena.width - 12),
                y: clamp(row * this.cellSize + this.cellSize / 2, 12, this.arena.height - 12)
            };
        }

        isBlocked(col, row) {
            if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return true;
            return this.blocked.has(this.key(col, row));
        }

        findNearestOpen(cell) {
            if (!this.isBlocked(cell.col, cell.row)) return cell;
            for (let radius = 1; radius <= 5; radius += 1) {
                for (let row = cell.row - radius; row <= cell.row + radius; row += 1) {
                    for (let col = cell.col - radius; col <= cell.col + radius; col += 1) {
                        if (!this.isBlocked(col, row)) return { col, row };
                    }
                }
            }
            return cell;
        }

        heuristic(a, b) {
            const dx = Math.abs(a.col - b.col);
            const dy = Math.abs(a.row - b.row);
            return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
        }

        neighbors(node) {
            const result = [];
            const directions = [
                [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
                [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
            ];
            for (const [dc, dr, cost] of directions) {
                const col = node.col + dc;
                const row = node.row + dr;
                if (this.isBlocked(col, row)) continue;
                if (dc !== 0 && dr !== 0 && (this.isBlocked(node.col + dc, node.row) || this.isBlocked(node.col, node.row + dr))) continue;
                result.push({ col, row, cost });
            }
            return result;
        }

        findPath(startPoint, endPoint) {
            let start = this.findNearestOpen(this.worldToCell(startPoint));
            let goal = this.findNearestOpen(this.worldToCell(endPoint));
            const startKey = this.key(start.col, start.row);
            const goalKey = this.key(goal.col, goal.row);
            if (startKey === goalKey) return [{ x: endPoint.x, y: endPoint.y }];

            const open = [{ ...start, g: 0, f: this.heuristic(start, goal) }];
            const openByKey = new Map([[startKey, open[0]]]);
            const closed = new Set();
            const cameFrom = new Map();
            const gScore = new Map([[startKey, 0]]);
            let iterations = 0;

            while (open.length && iterations < 4000) {
                iterations += 1;
                let bestIndex = 0;
                for (let i = 1; i < open.length; i += 1) {
                    if (open[i].f < open[bestIndex].f) bestIndex = i;
                }
                const current = open.splice(bestIndex, 1)[0];
                const currentKey = this.key(current.col, current.row);
                openByKey.delete(currentKey);

                if (currentKey === goalKey) {
                    const cells = [{ col: current.col, row: current.row }];
                    let walkKey = currentKey;
                    while (cameFrom.has(walkKey)) {
                        const parent = cameFrom.get(walkKey);
                        cells.push(parent);
                        walkKey = this.key(parent.col, parent.row);
                    }
                    cells.reverse();
                    const points = cells.slice(1).map((cell) => this.cellToWorld(cell.col, cell.row));
                    points.push({ x: endPoint.x, y: endPoint.y });
                    return this.smoothPath(startPoint, points);
                }

                closed.add(currentKey);
                for (const neighbor of this.neighbors(current)) {
                    const neighborKey = this.key(neighbor.col, neighbor.row);
                    if (closed.has(neighborKey)) continue;
                    const tentativeG = current.g + neighbor.cost;
                    if (tentativeG >= (gScore.get(neighborKey) ?? Infinity)) continue;
                    cameFrom.set(neighborKey, { col: current.col, row: current.row });
                    gScore.set(neighborKey, tentativeG);
                    const f = tentativeG + this.heuristic(neighbor, goal);
                    if (openByKey.has(neighborKey)) {
                        const existing = openByKey.get(neighborKey);
                        existing.g = tentativeG;
                        existing.f = f;
                    } else {
                        const record = { col: neighbor.col, row: neighbor.row, g: tentativeG, f };
                        open.push(record);
                        openByKey.set(neighborKey, record);
                    }
                }
            }
            return [];
        }

        smoothPath(startPoint, path) {
            if (path.length < 3) return path;
            const smoothed = [];
            let anchor = { x: startPoint.x, y: startPoint.y };
            let index = 0;
            while (index < path.length) {
                let furthest = index;
                for (let candidate = path.length - 1; candidate > index; candidate -= 1) {
                    if (hasLineOfSight(anchor, path[candidate], this.walls, this.clearance * 0.72)) {
                        furthest = candidate;
                        break;
                    }
                }
                smoothed.push(path[furthest]);
                anchor = path[furthest];
                index = furthest + 1;
            }
            return smoothed;
        }
    }

    class PlayerModel {
        constructor(savedModel) {
            this.samples = 0;
            this.averageDistance = 270;
            this.itemApproaches = 0;
            this.itemOpportunities = 0;
            this.dodgeLeft = 0;
            this.dodgeRight = 0;
            this.straightMovement = 0;
            this.lastPosition = null;
            this.lastVelocity = { x: 0, y: 0 };
            this.lastObservedAt = 0;
            this.recentPositions = [];
            if (savedModel) Object.assign(this, savedModel);
        }

        observe(player, enemies, loot, now, dt) {
            if (!player || player.hp <= 0) return;
            const nearestEnemyDistance = enemies.length ? Math.min(...enemies.map((enemy) => distance(player, enemy))) : this.averageDistance;
            const alpha = this.samples < 20 ? 0.12 : 0.025;
            this.averageDistance = lerp(this.averageDistance, nearestEnemyDistance, alpha);
            this.samples += 1;

            if (this.lastPosition && dt > 0) {
                const vx = (player.x - this.lastPosition.x) / dt;
                const vy = (player.y - this.lastPosition.y) / dt;
                this.lastVelocity = { x: vx, y: vy };
            }
            this.lastPosition = { x: player.x, y: player.y };
            this.lastObservedAt = now;
            this.recentPositions.push({ x: player.x, y: player.y, time: now });
            if (this.recentPositions.length > 36) this.recentPositions.shift();

            if (loot.length) {
                const nearestLoot = loot.reduce((best, item) => distance(player, item) < distance(player, best) ? item : best, loot[0]);
                const toLoot = normalize(nearestLoot.x - player.x, nearestLoot.y - player.y);
                const velocity = normalize(this.lastVelocity.x, this.lastVelocity.y);
                this.itemOpportunities += dt;
                if (distance(player, nearestLoot) < 300 && (toLoot.x * velocity.x + toLoot.y * velocity.y) > 0.62) {
                    this.itemApproaches += dt;
                }
            }
        }

        recordDodge(player, threatOrigin) {
            if (!player || !threatOrigin) return;
            const toPlayer = normalize(player.x - threatOrigin.x, player.y - threatOrigin.y);
            const cross = toPlayer.x * player.velocity.y - toPlayer.y * player.velocity.x;
            if (cross > 0.05) this.dodgeLeft += 1;
            else if (cross < -0.05) this.dodgeRight += 1;
            else this.straightMovement += 1;
        }

        get dodgeBias() {
            const total = this.dodgeLeft + this.dodgeRight + this.straightMovement;
            if (total < 4) return 0;
            return clamp((this.dodgeLeft - this.dodgeRight) / total, -1, 1);
        }

        get itemSeekingRate() {
            if (this.itemOpportunities <= 0.1) return 0;
            return clamp(this.itemApproaches / this.itemOpportunities, 0, 1);
        }

        predict(target, shooter, projectileSpeed, leadFactor, difficultyAccuracy = 1) {
            const targetVelocity = target.velocity || this.lastVelocity || { x: 0, y: 0 };
            const relativeX = target.x - shooter.x;
            const relativeY = target.y - shooter.y;
            const a = targetVelocity.x ** 2 + targetVelocity.y ** 2 - projectileSpeed ** 2;
            const b = 2 * (relativeX * targetVelocity.x + relativeY * targetVelocity.y);
            const c = relativeX ** 2 + relativeY ** 2;
            let interceptTime = Math.sqrt(c) / Math.max(1, projectileSpeed);
            const discriminant = b * b - 4 * a * c;
            if (Math.abs(a) > 1e-6 && discriminant >= 0) {
                const root = Math.sqrt(discriminant);
                const t1 = (-b - root) / (2 * a);
                const t2 = (-b + root) / (2 * a);
                const candidates = [t1, t2].filter((time) => time > 0);
                if (candidates.length) interceptTime = Math.min(...candidates);
            }
            interceptTime = clamp(interceptTime, 0, 1.25) * leadFactor;
            const perpendicular = normalize(-relativeY, relativeX);
            const dodgeOffset = this.dodgeBias * 42 * difficultyAccuracy;
            return {
                x: target.x + targetVelocity.x * interceptTime + perpendicular.x * dodgeOffset,
                y: target.y + targetVelocity.y * interceptTime + perpendicular.y * dodgeOffset,
                interceptTime
            };
        }

        snapshot() {
            return {
                samples: this.samples,
                averageDistance: this.averageDistance,
                itemApproaches: this.itemApproaches,
                itemOpportunities: this.itemOpportunities,
                dodgeLeft: this.dodgeLeft,
                dodgeRight: this.dodgeRight,
                straightMovement: this.straightMovement
            };
        }
    }

    class GeneticEvolution {
        constructor(populationSize = 16) {
            this.populationSize = populationSize;
            const saved = window.SaveSystem?.loadAiData?.();
            this.generation = saved?.generation || 1;
            this.population = Array.isArray(saved?.population) && saved.population.length
                ? saved.population.map(normalizeGenome)
                : Array.from({ length: populationSize }, makeGenome);
            while (this.population.length < populationSize) this.population.push(makeGenome());
            this.lastSummary = saved?.lastSummary || null;
            this.savedPlayerModel = saved?.playerModel || null;
        }

        assignGenome(index) {
            return normalizeGenome(this.population[index % this.population.length]);
        }

        fitnessFor(bot, matchDuration) {
            const stats = bot.stats;
            const survivalRatio = clamp(stats.survivalTime / Math.max(1, matchDuration), 0, 1.2);
            const accuracy = stats.shots > 0 ? stats.hits / stats.shots : 0;
            const fitness =
                stats.damageDealt * 0.42 +
                stats.kills * 170 +
                stats.items * 42 +
                survivalRatio * 115 +
                accuracy * 75;
            stats.fitness = Math.round(fitness);
            return fitness;
        }

        crossover(a, b) {
            const child = {};
            Object.keys(a).forEach((key) => {
                const blend = Math.random();
                child[key] = lerp(a[key], b[key], blend);
            });
            return normalizeGenome(child);
        }

        mutate(genome, rate = 0.24, magnitude = 0.13) {
            const child = { ...genome };
            Object.keys(child).forEach((key) => {
                if (Math.random() > rate) return;
                const scale = Math.abs(child[key]) > 2 ? child[key] : 1;
                child[key] += randomRange(-magnitude, magnitude) * scale;
            });
            return normalizeGenome(child);
        }

        evolve(bots, matchDuration, playerModel) {
            if (!bots.length) {
                return { generation: this.generation, bestFitness: 0, averageFitness: 0, evolved: false };
            }
            const ranked = bots.map((bot) => ({ genome: bot.genome, fitness: this.fitnessFor(bot, matchDuration), bot }))
                .sort((a, b) => b.fitness - a.fitness);
            const eliteCount = Math.max(2, Math.ceil(ranked.length * 0.3));
            const elites = ranked.slice(0, eliteCount);
            const next = elites.map((entry) => normalizeGenome(entry.genome));

            while (next.length < this.populationSize) {
                const parentA = elites[Math.floor(Math.random() * elites.length)].genome;
                const parentB = elites[Math.floor(Math.random() * elites.length)].genome;
                next.push(this.mutate(this.crossover(parentA, parentB)));
            }

            this.population = next;
            this.generation += 1;
            const average = ranked.reduce((sum, entry) => sum + entry.fitness, 0) / ranked.length;
            this.lastSummary = {
                generation: this.generation,
                bestFitness: Math.round(ranked[0].fitness),
                averageFitness: Math.round(average),
                bestGenome: normalizeGenome(ranked[0].genome)
            };
            window.SaveSystem?.saveAiData?.({
                generation: this.generation,
                population: this.population,
                lastSummary: this.lastSummary,
                playerModel: playerModel?.snapshot?.() || null
            });
            return { ...this.lastSummary, evolved: true };
        }
    }

    class TeamBlackboard {
        constructor() {
            this.teams = new Map();
        }

        getTeam(teamId) {
            if (!this.teams.has(teamId)) {
                this.teams.set(teamId, {
                    lastKnownTarget: null,
                    lastSeenAt: 0,
                    targetId: null,
                    roleAssignments: new Map()
                });
            }
            return this.teams.get(teamId);
        }

        assignRoles(bots) {
            const grouped = new Map();
            bots.forEach((bot) => {
                if (!grouped.has(bot.teamId)) grouped.set(bot.teamId, []);
                grouped.get(bot.teamId).push(bot);
            });
            grouped.forEach((members, teamId) => {
                const team = this.getTeam(teamId);
                members.forEach((bot, index) => {
                    bot.role = members.length === 1 ? "independent" : ROLES[index % ROLES.length];
                    team.roleAssignments.set(bot.id, bot.role);
                });
            });
        }

        reportTarget(teamId, target, now) {
            const team = this.getTeam(teamId);
            team.lastKnownTarget = { x: target.x, y: target.y };
            team.lastSeenAt = now;
            team.targetId = target.id;
        }
    }

    function evaluateBossAction(state, action, playerResponse) {
        const hpRatio = state.bossHp / Math.max(1, state.bossMaxHp);
        const playerHpRatio = state.playerHp / Math.max(1, state.playerMaxHp);
        const distanceScore = clamp(state.distance / 650, 0, 1.5);
        const coverBonus = state.playerCovered ? 0.22 : 0;
        const responseEffects = {
            APPROACH: { pressure: 0.22, barrage: -0.2, charge: 0.28, retreat: 0.05 },
            RETREAT: { pressure: -0.1, barrage: 0.3, charge: -0.18, retreat: -0.12 },
            STRAFE: { pressure: 0.06, barrage: -0.08, charge: -0.08, retreat: 0.02 }
        }[playerResponse];

        const baseScores = {
            PRESSURE: (1 - distanceScore) * 0.2 + (1 - playerHpRatio) * 0.62 + hpRatio * 0.18 + responseEffects.pressure,
            BARRAGE: distanceScore * 0.46 + (1 - coverBonus) * 0.28 + (1 - playerHpRatio) * 0.24 + responseEffects.barrage,
            CHARGE: (1 - distanceScore) * 0.48 + hpRatio * 0.26 + (1 - playerHpRatio) * 0.18 + responseEffects.charge,
            RETREAT: (1 - hpRatio) * 0.72 + distanceScore * 0.1 + coverBonus * 0.2 + responseEffects.retreat
        };
        return baseScores[action] || 0;
    }

    function chooseBossAction(state, depth = 2) {
        const actions = ["PRESSURE", "BARRAGE", "CHARGE", "RETREAT"];
        const responses = ["APPROACH", "RETREAT", "STRAFE"];
        let nodes = 0;

        function search(level, maximizing, alpha, beta, action) {
            nodes += 1;
            if (level <= 0) {
                const response = responses[Math.floor(nodes % responses.length)];
                return evaluateBossAction(state, action, response);
            }
            if (maximizing) {
                let value = -Infinity;
                for (const nextAction of actions) {
                    value = Math.max(value, search(level - 1, false, alpha, beta, nextAction));
                    alpha = Math.max(alpha, value);
                    if (beta <= alpha) break;
                }
                return value;
            }
            let value = Infinity;
            for (const response of responses) {
                value = Math.min(value, evaluateBossAction(state, action, response));
                beta = Math.min(beta, value);
                if (beta <= alpha) break;
            }
            return value;
        }

        let bestAction = actions[0];
        let bestScore = -Infinity;
        let alpha = -Infinity;
        const beta = Infinity;
        for (const action of actions) {
            const score = search(depth - 1, false, alpha, beta, action);
            if (score > bestScore) {
                bestScore = score;
                bestAction = action;
            }
            alpha = Math.max(alpha, bestScore);
        }
        return { action: bestAction, score: bestScore, nodes };
    }

    class BotController {
        constructor({ navigator, playerModel, blackboard, difficulty }) {
            this.navigator = navigator;
            this.playerModel = playerModel;
            this.blackboard = blackboard;
            this.difficulty = difficulty;
        }

        selectTarget(bot, context) {
            const enemies = context.characters.filter((character) => character.active && character.hp > 0 && character.teamId !== bot.teamId);
            if (!enemies.length) return null;
            let best = null;
            let bestScore = -Infinity;
            for (const enemy of enemies) {
                const d = distance(bot, enemy);
                const visible = hasLineOfSight(bot, enemy, context.walls, 4);
                const lowHpBonus = (1 - enemy.hp / enemy.maxHp) * 145;
                const playerBonus = enemy.id === "player" ? 20 : 0;
                const score = -d + lowHpBonus + playerBonus + (visible ? 90 : 0);
                if (score > bestScore) {
                    bestScore = score;
                    best = enemy;
                }
            }
            return best;
        }

        valuableLoot(bot, loot) {
            let best = null;
            let bestScore = -Infinity;
            for (const item of loot) {
                const d = distance(bot, item);
                if (d > 470) continue;
                let need = 0.2;
                if (item.type === "health") need = 1 - bot.hp / bot.maxHp;
                if (item.type === "shield") need = 1 - bot.shield / bot.maxShield;
                if (item.type === "weapon") need = bot.damage < 18 ? 0.75 : 0.12;
                if (item.type === "speed") need = 0.44;
                const score = need * 450 * bot.genome.itemBias - d;
                if (score > bestScore) {
                    bestScore = score;
                    best = item;
                }
            }
            return bestScore > -120 ? best : null;
        }

        transition(bot, nextState, now) {
            if (bot.ai.state === nextState) return;
            bot.ai.previousState = bot.ai.state;
            bot.ai.state = nextState;
            bot.ai.stateSince = now;
            bot.ai.path = [];
            bot.ai.pathIndex = 0;
        }

        determineState(bot, target, loot, context) {
            const hpRatio = bot.hp / bot.maxHp;
            const outOfZone = context.mode !== "boss" && distance(bot, context.safeZone) > context.safeZone.radius - 55;
            const visible = target ? hasLineOfSight(bot, target, context.walls, 4) : false;
            const targetDistance = target ? distance(bot, target) : Infinity;
            const teamData = this.blackboard.getTeam(bot.teamId);

            bot.ai.hasLineOfSight = visible;
            if (visible && target) {
                bot.ai.lastKnownTarget = { x: target.x, y: target.y };
                bot.ai.lastSeenAt = context.now;
                this.blackboard.reportTarget(bot.teamId, target, context.now);
            } else if (teamData.lastKnownTarget && context.now - teamData.lastSeenAt < bot.genome.searchPersistence * 1000) {
                bot.ai.lastKnownTarget = { ...teamData.lastKnownTarget };
                bot.ai.lastSeenAt = teamData.lastSeenAt;
            }

            if (outOfZone) return AI_STATES.RETURN_ZONE;
            if (hpRatio <= bot.genome.fleeThreshold && targetDistance < 520) return AI_STATES.FLEE;
            if (loot && (hpRatio < 0.72 || bot.shield < 20 || bot.damage < 18) && Math.random() < bot.genome.itemBias) return AI_STATES.SEEK_ITEM;
            if (visible && targetDistance <= bot.genome.attackRange) return AI_STATES.ATTACK;
            if (bot.ai.lastKnownTarget && context.now - bot.ai.lastSeenAt < bot.genome.searchPersistence * 1000) return AI_STATES.SEARCH;
            return AI_STATES.WANDER;
        }

        getFleePoint(bot, target, context) {
            if (!target) return { x: CONFIG.arena.centerX, y: CONFIG.arena.centerY };
            const away = normalize(bot.x - target.x, bot.y - target.y);
            const lateral = { x: -away.y, y: away.x };
            const sign = bot.role === "flanker" ? 1 : -1;
            return {
                x: clamp(bot.x + away.x * 300 + lateral.x * 90 * sign, 40, CONFIG.arena.width - 40),
                y: clamp(bot.y + away.y * 300 + lateral.y * 90 * sign, 40, CONFIG.arena.height - 40)
            };
        }

        getFlankPoint(bot, target) {
            const toTarget = normalize(target.x - bot.x, target.y - bot.y);
            const lateral = { x: -toTarget.y, y: toTarget.x };
            const sign = bot.id.split("-").join("").length % 2 === 0 ? 1 : -1;
            const radius = bot.genome.idealRange * (bot.role === "flanker" ? 1.0 : 0.72);
            return {
                x: clamp(target.x - toTarget.x * radius + lateral.x * radius * bot.genome.flankBias * sign, 32, CONFIG.arena.width - 32),
                y: clamp(target.y - toTarget.y * radius + lateral.y * radius * bot.genome.flankBias * sign, 32, CONFIG.arena.height - 32)
            };
        }

        ensurePatrolPoint(bot) {
            if (bot.ai.patrolPoint && distance(bot, bot.ai.patrolPoint) > 55) return bot.ai.patrolPoint;
            const angle = Math.random() * Math.PI * 2;
            const radius = randomRange(180, 480);
            bot.ai.patrolPoint = {
                x: clamp(bot.x + Math.cos(angle) * radius, 50, CONFIG.arena.width - 50),
                y: clamp(bot.y + Math.sin(angle) * radius, 50, CONFIG.arena.height - 50)
            };
            return bot.ai.patrolPoint;
        }

        separation(bot, context) {
            let x = 0;
            let y = 0;
            let count = 0;
            context.characters.forEach((other) => {
                if (other === bot || other.teamId !== bot.teamId || other.hp <= 0) return;
                const d = distance(bot, other);
                if (d > 0 && d < 68) {
                    x += (bot.x - other.x) / d;
                    y += (bot.y - other.y) / d;
                    count += 1;
                }
            });
            if (!count) return { x: 0, y: 0 };
            return normalize(x / count, y / count);
        }

        planPath(bot, goal, context, force = false) {
            if (!goal) return;
            const goalMoved = !bot.ai.targetPoint || Math.hypot(goal.x - bot.ai.targetPoint.x, goal.y - bot.ai.targetPoint.y) > 70;
            if (!force && context.now < bot.ai.nextPathAt && !goalMoved && bot.ai.path.length) return;
            bot.ai.targetPoint = { x: goal.x, y: goal.y };
            bot.ai.path = this.navigator.findPath(bot, goal);
            bot.ai.pathIndex = 0;
            bot.ai.nextPathAt = context.now + randomRange(480, 820);
        }

        pathDirection(bot) {
            if (!bot.ai.path.length) return null;
            while (bot.ai.pathIndex < bot.ai.path.length && distance(bot, bot.ai.path[bot.ai.pathIndex]) < 26) {
                bot.ai.pathIndex += 1;
            }
            const waypoint = bot.ai.path[bot.ai.pathIndex];
            if (!waypoint) return null;
            return normalize(waypoint.x - bot.x, waypoint.y - bot.y);
        }

        shoot(bot, target, context) {
            if (!target || !bot.ai.hasLineOfSight) return;
            const cooldown = bot.genome.shotCooldown * this.difficulty.cooldownScale;
            if (context.nowSeconds - bot.lastShotAt < cooldown) return;
            const prediction = this.playerModel.predict(
                target,
                bot,
                CONFIG.projectile.botSpeed,
                bot.genome.leadFactor,
                this.difficulty.accuracyScale
            );
            bot.ai.predictedPoint = { x: prediction.x, y: prediction.y };
            const baseAngle = Math.atan2(prediction.y - bot.y, prediction.x - bot.x);
            const inaccuracy = (1 - bot.genome.accuracy * this.difficulty.accuracyScale) * 0.42;
            const angle = baseAngle + randomRange(-inaccuracy, inaccuracy);
            context.spawnProjectile(bot, angle, bot.damage, CONFIG.projectile.botSpeed);
            bot.lastShotAt = context.nowSeconds;
            bot.stats.shots += 1;
        }

        updateBoss(bot, target, context) {
            if (!target) return { x: 0, y: 0 };
            const targetDistance = distance(bot, target);
            bot.ai.hasLineOfSight = hasLineOfSight(bot, target, context.walls, 8);
            if (context.now >= bot.ai.nextMinimaxAt) {
                const decision = chooseBossAction({
                    bossHp: bot.hp,
                    bossMaxHp: bot.maxHp,
                    playerHp: target.hp,
                    playerMaxHp: target.maxHp,
                    distance: targetDistance,
                    playerCovered: !bot.ai.hasLineOfSight
                }, 2);
                bot.ai.minimaxAction = decision.action;
                bot.ai.minimaxScore = decision.score;
                bot.ai.nextMinimaxAt = context.now + 1250;
            }

            const action = bot.ai.minimaxAction;
            let direction = { x: 0, y: 0 };
            const toward = normalize(target.x - bot.x, target.y - bot.y);
            if (action === "RETREAT") {
                direction = { x: -toward.x, y: -toward.y };
                this.transition(bot, AI_STATES.FLEE, context.now);
            } else if (action === "CHARGE") {
                direction = toward;
                this.transition(bot, AI_STATES.ATTACK, context.now);
                if (targetDistance < 105 && context.nowSeconds - bot.lastShotAt > 1.1) {
                    context.bossMelee(bot, target);
                    bot.lastShotAt = context.nowSeconds;
                }
            } else if (action === "BARRAGE") {
                this.transition(bot, AI_STATES.ATTACK, context.now);
                if (targetDistance < 260) direction = { x: -toward.x, y: -toward.y };
                if (bot.ai.hasLineOfSight && context.nowSeconds - bot.lastShotAt > 1.25) {
                    context.spawnRocket(bot, Math.atan2(target.y - bot.y, target.x - bot.x));
                    bot.lastShotAt = context.nowSeconds;
                }
            } else {
                this.transition(bot, AI_STATES.ATTACK, context.now);
                const lateral = { x: -toward.y, y: toward.x };
                direction = normalize(toward.x * 0.42 + lateral.x * 0.9, toward.y * 0.42 + lateral.y * 0.9);
                if (bot.ai.hasLineOfSight) this.shoot(bot, target, context);
            }
            bot.angle = Math.atan2(target.y - bot.y, target.x - bot.x);
            return direction;
        }

        update(bot, context) {
            if (!bot.active || bot.hp <= 0) return;
            const target = this.selectTarget(bot, context);
            bot.ai.targetId = target?.id || null;

            if (bot.isBoss) {
                const bossDirection = this.updateBoss(bot, target, context);
                context.moveCharacter(bot, bossDirection.x * bot.speed * context.dt, bossDirection.y * bot.speed * context.dt);
                return;
            }

            const loot = this.valuableLoot(bot, context.loot);
            if (context.now >= bot.ai.nextThinkAt) {
                const state = this.determineState(bot, target, loot, context);
                this.transition(bot, state, context.now);
                bot.ai.nextThinkAt = context.now + this.difficulty.thinkInterval;
            }

            let goal = null;
            let directDirection = null;
            const targetDistance = target ? distance(bot, target) : Infinity;

            switch (bot.ai.state) {
                case AI_STATES.RETURN_ZONE:
                    goal = { x: context.safeZone.x, y: context.safeZone.y };
                    break;
                case AI_STATES.FLEE:
                    goal = this.getFleePoint(bot, target, context);
                    break;
                case AI_STATES.SEEK_ITEM:
                    goal = loot || bot.ai.lastKnownTarget || this.ensurePatrolPoint(bot);
                    break;
                case AI_STATES.SEARCH:
                    goal = bot.ai.lastKnownTarget || this.ensurePatrolPoint(bot);
                    if (goal && distance(bot, goal) < 50) {
                        bot.ai.lastKnownTarget = null;
                        this.transition(bot, AI_STATES.WANDER, context.now);
                    }
                    break;
                case AI_STATES.ATTACK:
                    if (target) {
                        const toward = normalize(target.x - bot.x, target.y - bot.y);
                        if (!bot.ai.hasLineOfSight) {
                            goal = bot.ai.lastKnownTarget || target;
                        } else if (targetDistance > bot.genome.idealRange * 1.14) {
                            if (bot.role === "flanker") goal = this.getFlankPoint(bot, target);
                            else directDirection = toward;
                        } else if (targetDistance < bot.genome.idealRange * 0.68) {
                            directDirection = { x: -toward.x, y: -toward.y };
                        } else {
                            const side = bot.role === "flanker" ? 1 : -1;
                            directDirection = normalize(-toward.y * side, toward.x * side);
                        }
                        bot.angle = Math.atan2(target.y - bot.y, target.x - bot.x);
                        this.shoot(bot, target, context);
                    }
                    break;
                case AI_STATES.WANDER:
                default:
                    goal = this.ensurePatrolPoint(bot);
                    break;
            }

            if (goal) {
                const canGoDirect = hasLineOfSight(bot, goal, context.walls, bot.radius + 3);
                if (canGoDirect && bot.ai.state !== AI_STATES.SEARCH) {
                    directDirection = normalize(goal.x - bot.x, goal.y - bot.y);
                    bot.ai.targetPoint = { x: goal.x, y: goal.y };
                    bot.ai.path = [];
                } else {
                    this.planPath(bot, goal, context);
                    directDirection = this.pathDirection(bot) || normalize(goal.x - bot.x, goal.y - bot.y);
                }
            }

            if (!directDirection) directDirection = { x: 0, y: 0 };
            const separation = this.separation(bot, context);
            const movement = normalize(directDirection.x + separation.x * 0.78, directDirection.y + separation.y * 0.78);
            const speedScale = this.difficulty.botSpeed * (bot.ai.state === AI_STATES.FLEE ? 1.1 : 1);
            const beforeX = bot.x;
            const beforeY = bot.y;
            context.moveCharacter(bot, movement.x * bot.speed * speedScale * context.dt, movement.y * bot.speed * speedScale * context.dt);
            bot.stats.distanceTravelled += Math.hypot(bot.x - beforeX, bot.y - beforeY);
            if (movement.x || movement.y) bot.angle = Math.atan2(movement.y, movement.x);
        }
    }

    window.GameAI = {
        AI_STATES,
        STATE_LABELS,
        AStarNavigator,
        PlayerModel,
        GeneticEvolution,
        TeamBlackboard,
        BotController,
        hasLineOfSight,
        segmentIntersectsRect,
        chooseBossAction,
        normalizeGenome,
        utilities: { clamp, lerp, distance, normalize }
    };
}());
