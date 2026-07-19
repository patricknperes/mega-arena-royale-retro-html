(function () {
    "use strict";

    let entityCounter = 0;

    function nextId(prefix) {
        entityCounter += 1;
        return `${prefix}-${entityCounter}`;
    }

    class Entity {
        constructor({ id, x, y, radius = 10 }) {
            this.id = id || nextId("entity");
            this.x = x;
            this.y = y;
            this.radius = radius;
            this.active = true;
        }

        distanceTo(other) {
            return Math.hypot(other.x - this.x, other.y - this.y);
        }
    }

    class Character extends Entity {
        constructor(options) {
            super(options);
            this.teamId = options.teamId;
            this.angle = options.angle || 0;
            this.speed = options.speed || 180;
            this.maxHp = options.maxHp || 100;
            this.hp = options.hp ?? this.maxHp;
            this.maxShield = options.maxShield || 100;
            this.shield = options.shield || 0;
            this.damage = options.damage || 10;
            this.skin = options.skin || "default";
            this.color = options.color || "#ffffff";
            this.velocity = { x: 0, y: 0 };
            this.lastDamageAt = 0;
            this.lastZoneDamageAt = 0;
        }

        takeDamage(amount, now) {
            let remaining = Math.max(0, amount);
            const shieldDamage = Math.min(this.shield, remaining);
            this.shield -= shieldDamage;
            remaining -= shieldDamage;
            this.hp = Math.max(0, this.hp - remaining);
            this.lastDamageAt = now;
            return { hpDamage: remaining, shieldDamage, dead: this.hp <= 0 };
        }

        heal(amount) {
            const before = this.hp;
            this.hp = Math.min(this.maxHp, this.hp + amount);
            return this.hp - before;
        }
    }

    class Player extends Character {
        constructor(options) {
            super({ ...options, id: "player" });
            this.fireCooldown = options.fireCooldown;
            this.lastShotAt = -Infinity;
            this.lastSwordAt = -Infinity;
            this.lastGrenadeAt = -Infinity;
            this.lastRocketAt = -Infinity;
            this.lastDodgeAt = -Infinity;
            this.dodgeUntil = 0;
            this.dodgeDirection = { x: 0, y: 0 };
            this.lastRegenAt = 0;
            this.rocketAmmo = options.rocketAmmo || 0;
            this.stats = { kills: 0, damage: 0, shots: 0, hits: 0, items: 0 };
        }
    }

    class Bot extends Character {
        constructor(options) {
            super(options);
            this.name = options.name || this.id;
            this.isBoss = Boolean(options.isBoss);
            this.role = options.role || "scout";
            this.genome = options.genome;
            this.ai = {
                state: "WANDER",
                previousState: null,
                stateSince: 0,
                targetId: null,
                targetPoint: null,
                lastKnownTarget: null,
                lastSeenAt: 0,
                nextThinkAt: 0,
                nextPathAt: 0,
                path: [],
                pathIndex: 0,
                patrolPoint: null,
                predictedPoint: null,
                hasLineOfSight: false,
                minimaxAction: "PRESSURE",
                minimaxScore: 0,
                nextMinimaxAt: 0
            };
            this.lastShotAt = -Infinity;
            this.stats = {
                damageDealt: 0,
                kills: 0,
                items: 0,
                survivalTime: 0,
                distanceTravelled: 0,
                shots: 0,
                hits: 0,
                fitness: 0
            };
        }
    }

    class Projectile extends Entity {
        constructor(options) {
            super({ ...options, radius: options.radius || 4 });
            this.ownerId = options.ownerId;
            this.teamId = options.teamId;
            this.angle = options.angle;
            this.speed = options.speed;
            this.damage = options.damage;
            this.life = options.life || 2.4;
            this.color = options.color || "#ffffff";
            this.criticalMultiplier = options.criticalMultiplier || 1.45;
        }
    }

    class Grenade extends Entity {
        constructor(options) {
            super({ ...options, radius: 7 });
            this.ownerId = options.ownerId;
            this.teamId = options.teamId;
            this.vx = options.vx;
            this.vy = options.vy;
            this.fuse = options.fuse || 1.35;
            this.damage = options.damage || 52;
            this.blastRadius = options.blastRadius || 92;
        }
    }

    class Rocket extends Entity {
        constructor(options) {
            super({ ...options, radius: 8 });
            this.ownerId = options.ownerId;
            this.teamId = options.teamId;
            this.angle = options.angle;
            this.speed = options.speed || 520;
            this.damage = options.damage || 82;
            this.blastRadius = options.blastRadius || 116;
            this.life = options.life || 3.2;
        }
    }

    class LootBox extends Entity {
        constructor(options) {
            super({ ...options, id: options.id || nextId("loot"), radius: 18 });
            this.type = options.type;
            this.size = 26;
        }
    }

    class Effect extends Entity {
        constructor(options) {
            super({ ...options, radius: options.radius || 10 });
            this.type = options.type || "particle";
            this.life = options.life || 1;
            this.maxLife = this.life;
            this.vx = options.vx || 0;
            this.vy = options.vy || 0;
            this.color = options.color || "#ffffff";
            this.text = options.text || "";
            this.size = options.size || 4;
        }
    }

    window.Entities = { Entity, Character, Player, Bot, Projectile, Grenade, Rocket, LootBox, Effect };
}());
