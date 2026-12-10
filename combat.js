(() => {
  'use strict';

  const roster = [
    { name: 'The Sentinel', style: 'Measured · balanced', arena: 'The Ember Gate', color: '#fab485', speed: 131, reach: 1, heavy: .33, guard: .25, health: 94 },
    { name: 'Vesper', style: 'Swift · aggressive', arena: 'The Ember Gate', color: '#a9d7dd', speed: 199, reach: .94, heavy: .19, guard: .16, health: 105 },
    { name: 'The Ash Warden', style: 'Heavy · defensive', arena: 'The Ember Gate', color: '#f68c94', speed: 120, reach: 1.16, heavy: .66, guard: .51, health: 118 },
  ];
  const difficulties = {
    story: { damage: .55, health: .76, speed: .86, thought: .36, guard: .45 },
    duelist: { damage: .85, health: 1, speed: 1, thought: .16, guard: 1 },
    master: { damage: 1.19, health: 1.2, speed: 1.13, thought: .075, guard: 1.2 },
  };
  const attacks = {
    light: { windup: .14, active: .13, total: .42, range: 116, damage: 15, cost: 10, stun: .24, advance: 103, guard: 16 },
    heavy: { windup: .34, active: .17, total: .83, range: 147, damage: 27, cost: 24, stun: .42, advance: 115, guard: 40 },
  };
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const fighter = (x, facing, hp, color) => ({
    x, facing, hp, maxHp: hp, color, y: 0, vy: 0, stamina: 100,
    move: 0, walk: 0, attack: null, dodge: 0, dodgeDirection: 0, guard: false,
    stun: 0, hurt: 0, knockback: 0, regenDelay: 0, combo: 0, comboTime: 0,
  });

  class Duel {
    constructor(opponent, difficulty, training, onEvent) {
      this.opponent = opponent;
      this.tuning = difficulties[difficulty];
      this.training = training;
      this.emit = onEvent;
      this.score = [0, 0];
      this.round = 0;
      this.nextRound();
    }

    nextRound() {
      this.round += 1;
      this.player = fighter(340, 1, 100, '#f5c78d');
      this.enemy = fighter(660, -1, Math.round(this.opponent.health * this.tuning.health), this.opponent.color);
      this.timer = 55;
      this.phase = 'ready';
      this.remaining = 1.45;
      this.think = .3;
      this.behavior = 'approach';
      this.roundResult = '';
      this.roundNumber = this.score[0] + this.score[1] + 1;
      this.emit('ready');
    }

    action(f, kind, move = 0) {
      if (this.phase !== 'fight' || f.stun || f.dodge || f.attack) return false;
      if (kind === 'jump' && f.y === 0) {
        f.vy = 365;
        f.y = .1;
        this.emit('jump', f);
        return true;
      }
      if (kind === 'dodge' && f.stamina >= 22 && f.y === 0) {
        f.stamina -= 22;
        f.dodge = .38;
        f.dodgeDirection = move || -f.facing;
        f.regenDelay = .45;
        this.emit('dodge', f);
        return true;
      }
      const spec = attacks[kind];
      if (!spec || f.stamina < spec.cost) return false;
      f.stamina -= spec.cost;
      f.regenDelay = .33;
      f.attack = { kind, spec, time: 0, hit: false, swung: false };
      this.emit('windup', f, kind);
      return true;
    }

    steer(f, movement, guard, speed, dt) {
      if (!f.hp) return;
      f.stun = Math.max(0, f.stun - dt);
      f.hurt = Math.max(0, f.hurt - dt);
      f.comboTime = Math.max(0, f.comboTime - dt);
      if (!f.comboTime) f.combo = 0;
      f.dodge = Math.max(0, f.dodge - dt);
      f.regenDelay = Math.max(0, f.regenDelay - dt);
      f.guard = Boolean(guard && !f.stun && !f.attack && !f.dodge && f.y === 0 && f.stamina > 1);
      if (!f.guard && !f.regenDelay) f.stamina = Math.min(100, f.stamina + (f.attack ? 13 : 29) * dt);
      f.move = f.guard || f.stun || f.attack || f.dodge ? 0 : movement;
      f.walk += Math.abs(f.move) * dt * (f === this.player ? 10 : speed / 16);
      f.x += (f.move * speed + f.knockback) * dt;
      f.knockback *= Math.exp(-10 * dt);
      if (f.dodge) f.x += f.dodgeDirection * (230 + 190 * f.dodge) * dt;
      if (f.attack) {
        const { spec, time } = f.attack;
        if (time >= spec.windup && time < spec.windup + spec.active) f.x += f.facing * spec.advance * dt;
      }
      if (f.y > 0) {
        f.y += f.vy * dt;
        f.vy -= 1030 * dt;
        if (f.y <= 0) {
          f.y = 0;
          f.vy = 0;
          this.emit('land', f);
        }
      }
      f.x = clamp(f.x, 58, 942);
    }

    separate() {
      const { player, enemy } = this;
      if (player.y > 59 || enemy.y > 59) return;
      const spacing = 71;
      const distance = enemy.x - player.x;
      if (Math.abs(distance) >= spacing) return;
      const direction = Math.sign(distance) || player.facing;
      const push = (spacing - Math.abs(distance)) / 2;
      player.x = clamp(player.x - push * direction, 58, 942);
      enemy.x = clamp(enemy.x + push * direction, 58, 942);
      if (Math.abs(enemy.x - player.x) < spacing) {
        if (player.x === 58 || player.x === 942) enemy.x = player.x + spacing * direction;
        else player.x = enemy.x - spacing * direction;
      }
    }

    evaluateAttack(f, target, dt) {
      const attack = f.attack;
      if (!attack) return null;
      attack.time += dt;
      const { spec, time } = attack;
      if (time >= spec.total) f.attack = null;
      if (time < spec.windup || time > spec.windup + spec.active) return null;
      if (!attack.swung) {
        attack.swung = true;
        this.emit('swing', f, attack.kind);
      }
      const distance = (target.x - f.x) * f.facing;
      const reach = spec.range * (f === this.enemy ? this.opponent.reach : 1);
      if (attack.hit || distance < -9 || distance > reach || Math.abs(f.y - target.y) > 58) return null;
      if (target.dodge > .06) return null;
      attack.hit = true;
      return { f, target, spec, kind: attack.kind, blocked: target.guard && (f.x - target.x) * target.facing > 0 };
    }

    impact({ f, target, spec, kind, blocked }) {
      const breaks = blocked && target.stamina < spec.guard;
      const damage = spec.damage * (f === this.enemy ? this.tuning.damage : 1);
      target.hp = Math.max(0, target.hp - Math.round(damage * (blocked && !breaks ? .17 : 1)));
      target.knockback = f.facing * (blocked && !breaks ? 80 : kind === 'heavy' ? 230 : 138);
      target.stun = blocked && !breaks ? .14 : breaks ? .65 : spec.stun;
      target.hurt = blocked && !breaks ? 0 : .17;
      target.attack = null;
      target.combo = 0;
      target.comboTime = 0;
      if (blocked) {
        target.stamina = Math.max(0, target.stamina - spec.guard);
        target.regenDelay = .62;
      }
      if (!blocked || breaks) {
        f.combo += 1;
        f.comboTime = 1.45;
      }
      this.emit(breaks ? 'break' : blocked ? 'block' : 'hit', target, kind, f);
    }

    decide(dt) {
      const { enemy, player, opponent, tuning } = this;
      const distance = Math.abs(enemy.x - player.x);
      if (this.training) return [0, false];
      this.think -= dt;
      if (this.think <= 0 && !enemy.attack && !enemy.stun && !enemy.dodge) {
        this.think = tuning.thought + Math.random() * .21;
        if (distance > 122 * opponent.reach) this.behavior = 'approach';
        else if (player.attack && Math.random() < opponent.guard * tuning.guard) this.behavior = 'guard';
        else if (enemy.stamina < 23) this.behavior = 'retreat';
        else {
          const strike = distance > 111 * opponent.reach || Math.random() < opponent.heavy ? 'heavy' : 'light';
          if (this.action(enemy, strike)) this.think = attacks[strike].total + tuning.thought + Math.random() * .25;
          this.behavior = 'hold';
        }
      }
      const move = this.behavior === 'approach' ? enemy.facing : this.behavior === 'retreat' ? -enemy.facing : 0;
      return [move, this.behavior === 'guard'];
    }

    finishRound() {
      const playerHealth = this.player.hp / this.player.maxHp;
      const enemyHealth = this.enemy.hp / this.enemy.maxHp;
      const winner = playerHealth === enemyHealth ? -1 : Number(enemyHealth > playerHealth);
      if (winner >= 0) this.score[winner] += 1;
      this.roundResult = winner === 0 ? 'Round won' : winner === 1 ? 'Round lost' : 'Draw';
      this.phase = 'result';
      this.remaining = 1.65;
      this.emit('roundEnd', winner);
    }

    tick(dt, input, pending) {
      if (this.phase === 'complete') return;
      if (this.phase !== 'fight') {
        this.remaining -= dt;
        if (this.remaining > 0) return;
        if (this.phase === 'ready') {
          this.phase = 'fight';
          this.emit('fight');
        } else if (Math.max(...this.score) === 2) {
          this.phase = 'complete';
          this.emit('complete', this.score[0] === 2);
        } else this.nextRound();
        return;
      }

      const { player, enemy } = this;
      const movement = Number(input.has('right')) - Number(input.has('left'));
      for (const f of [player, enemy]) {
        const other = f === player ? enemy : player;
        if (!f.attack && !f.dodge && f.x !== other.x) f.facing = Math.sign(other.x - f.x);
      }
      const command = pending?.();
      if (command && this.action(player, command, movement)) pending(true);
      const [enemyMove, enemyGuard] = this.decide(dt);
      this.steer(player, movement, input.has('guard'), 228, dt);
      this.steer(enemy, enemyMove, enemyGuard, this.opponent.speed * this.tuning.speed, dt);
      this.separate();

      const playerStrike = this.evaluateAttack(player, enemy, dt);
      const enemyStrike = this.evaluateAttack(enemy, player, dt);
      if (playerStrike) this.impact(playerStrike);
      if (enemyStrike) this.impact(enemyStrike);
      if (this.training) {
        if (!enemy.hp) enemy.hp = enemy.maxHp;
        return;
      }
      this.timer = Math.max(0, this.timer - dt);
      if (!player.hp || !enemy.hp || !this.timer) this.finishRound();
    }
  }

  window.Nightfall = { roster, difficulties, attacks, fighter, Duel };
})();
