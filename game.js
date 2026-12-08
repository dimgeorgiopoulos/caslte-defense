(() => {
  "use strict";

  const canvas = document.getElementById("game-board");
  const ctx = canvas.getContext("2d");
  const cols = 12;
  const rows = 8;
  const tileW = canvas.width / cols;
  const tileH = canvas.height / rows;
  const pathCells = [
    [0, 3], [1, 3], [2, 3], [3, 3], [4, 3],
    [4, 2], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1],
    [8, 2], [8, 3], [8, 4], [8, 5], [9, 5], [10, 5], [11, 5]
  ];
  const path = pathCells.map(([x, y]) => ({ x: (x + 0.5) * tileW, y: (y + 0.5) * tileH }));
  const pathSet = new Set(pathCells.map(([x, y]) => `${x},${y}`));
  const towerTypes = {
    archer: { name: "Ranger post", cost: 60, range: 160, damage: 15, cooldown: 0.65, color: "#b8ca92", icon: "➶", reward: 18 },
    cannon: { name: "Siege mortar", cost: 100, range: 135, damage: 38, cooldown: 1.5, color: "#dfa36d", icon: "✹", reward: 26 },
    frost: { name: "Frost shrine", cost: 85, range: 145, damage: 7, cooldown: 0.95, color: "#8bc9c9", icon: "❄", reward: 23 }
  };
  const ui = {
    coins: document.getElementById("coin-value"),
    health: document.getElementById("health-value"),
    kills: document.getElementById("kill-value"),
    stage: document.getElementById("stage-number"),
    waveLabel: document.getElementById("wave-label"),
    waveTitle: document.getElementById("wave-title"),
    waveDescription: document.getElementById("wave-description"),
    waveState: document.getElementById("wave-state-text"),
    waveButton: document.getElementById("wave-button"),
    waveButtonLabel: document.getElementById("wave-button-label"),
    waveStatus: document.getElementById("wave-status"),
    hint: document.getElementById("board-hint"),
    banner: document.getElementById("wave-banner"),
    details: document.getElementById("tower-details"),
    towerName: document.getElementById("selected-tower-name"),
    towerLevel: document.getElementById("tower-level"),
    towerPower: document.getElementById("tower-power"),
    towerRange: document.getElementById("tower-range"),
    upgradeButton: document.getElementById("upgrade-button"),
    upgradeCost: document.getElementById("upgrade-cost"),
    sellButton: document.getElementById("sell-button")
  };

  let coins = 190;
  let health = 20;
  let kills = 0;
  let stage = 1;
  let mode = "build";
  let selectedType = null;
  let selectedTower = null;
  let towers = [];
  let enemies = [];
  let particles = [];
  let projectiles = [];
  let wave = { active: false, spawned: 0, total: 0, timer: 0, completed: false };
  let lastTime = 0;
  let gameSpeed = 1;
  let bannerTimeout = null;
  let pointerCell = null;
  let gameOver = false;

  function updateHud() {
    ui.coins.textContent = coins;
    ui.health.textContent = health;
    ui.kills.textContent = kills;
    ui.stage.textContent = String(stage).padStart(2, "0");
    ui.waveLabel.textContent = `STAGE ${String(stage).padStart(2, "0")}`;
    ui.waveTitle.textContent = stage === 1 ? "The first raiders" : stage % 5 === 0 ? "A warband approaches" : "Orcs at the pass";
    ui.waveDescription.textContent = stage === 1
      ? "A scout party is gathering beyond the pass."
      : stage % 5 === 0
        ? "A hulking brute leads this stage's warband."
        : "A larger raiding party is closing in.";

    if (gameOver) {
      ui.waveState.textContent = "FALLEN";
      ui.waveButtonLabel.textContent = "TRY AGAIN";
      ui.waveButton.disabled = false;
      ui.waveStatus.textContent = "THE KEEP HAS FALLEN";
    } else if (wave.active) {
      ui.waveState.textContent = "UNDER ATTACK";
      ui.waveButtonLabel.textContent = "STAGE IN PROGRESS";
      ui.waveButton.disabled = true;
      ui.waveStatus.textContent = `STAGE ${String(stage).padStart(2, "0")} · ${Math.min(wave.spawned, wave.total)} / ${wave.total} RAIDERS`;
    } else if (wave.completed) {
      ui.waveState.textContent = "CLEARED";
      ui.waveButtonLabel.textContent = "NEXT STAGE";
      ui.waveButton.disabled = false;
      ui.waveStatus.textContent = `STAGE ${String(stage).padStart(2, "0")} CLEARED`;
    } else {
      ui.waveState.textContent = "READY";
      ui.waveButtonLabel.textContent = "START STAGE";
      ui.waveButton.disabled = false;
      ui.waveStatus.textContent = "AWAITING YOUR COMMAND";
    }
    updateTowerPanel();
  }

  function updateTowerPanel() {
    const tower = selectedTower;
    if (!tower || !towers.includes(tower)) {
      ui.details.hidden = true;
      return;
    }
    const type = towerTypes[tower.type];
    const nextUpgrade = upgradePrice(tower);
    ui.details.hidden = false;
    ui.towerName.textContent = type.name;
    ui.towerLevel.textContent = `LEVEL ${tower.level}`;
    ui.towerPower.textContent = towerDamage(tower);
    ui.towerRange.textContent = `${Math.round(towerRange(tower) / 10)}m`;
    ui.upgradeCost.textContent = tower.level >= 4 ? "MAX LEVEL" : `◈ ${nextUpgrade}`;
    ui.upgradeButton.disabled = tower.level >= 4 || coins < nextUpgrade || gameOver;
  }

  function upgradePrice(tower) {
    return 55 + tower.level * 45;
  }

  function towerDamage(tower) {
    return Math.round(towerTypes[tower.type].damage * (1 + (tower.level - 1) * 0.55));
  }

  function towerRange(tower) {
    return towerTypes[tower.type].range + (tower.level - 1) * 11;
  }

  function showBanner(text) {
    ui.banner.textContent = text;
    ui.banner.classList.add("visible");
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => ui.banner.classList.remove("visible"), 1600);
  }

  function startWave() {
    if (gameOver) {
      coins = 190;
      health = 20;
      kills = 0;
      stage = 1;
      towers = [];
      enemies = [];
      particles = [];
      projectiles = [];
      selectedTower = null;
      selectedType = null;
      document.querySelectorAll(".tower-card").forEach(card => {
        card.classList.remove("selected");
        card.setAttribute("aria-pressed", "false");
      });
      gameOver = false;
      wave = { active: false, spawned: 0, total: 0, timer: 0, completed: false };
    }
    if (wave.active || !wave.completed && wave.total > 0) return;
    if (wave.completed) stage++;
    wave = { active: true, spawned: 0, total: 8 + stage * 2, timer: 0.25, completed: false };
    showBanner(`STAGE ${String(stage).padStart(2, "0")}`);
    updateHud();
  }

  function makeEnemy() {
    const boss = stage % 5 === 0 && wave.spawned === wave.total;
    const heavy = !boss && wave.spawned % 4 === 0;
    const baseHp = boss ? 340 + stage * 35 : heavy ? 90 + stage * 14 : 42 + stage * 9;
    const stageGrowth = stage - 1;
    const hp = Math.ceil(baseHp * (1 + stageGrowth * 0.12));
    const baseReward = boss ? 110 : heavy ? 28 : 15;
    enemies.push({
      x: path[0].x - 30,
      y: path[0].y,
      pathIndex: 0,
      hp,
      maxHp: hp,
      speed: boss ? 34 : heavy ? 47 : 58 + Math.min(stage * 1.5, 24),
      reward: baseReward + stageGrowth * (boss ? 15 : heavy ? 6 : 4),
      castleDamage: 1 + Math.floor(stageGrowth / 2) + (heavy ? 1 : 0) + (boss ? 2 : 0),
      radius: boss ? 18 : heavy ? 12 : 10,
      boss,
      heavy,
      slow: 0,
      anim: Math.random() * Math.PI * 2
    });
  }

  function placeTower(col, row) {
    if (pathSet.has(`${col},${row}`)) return;
    const existing = towers.find(tower => tower.col === col && tower.row === row);
    if (existing) {
      selectedTower = existing;
      selectedType = null;
      document.querySelectorAll(".tower-card").forEach(card => {
        card.classList.remove("selected");
        card.setAttribute("aria-pressed", "false");
      });
      updateHud();
      return;
    }
    if (!selectedType || gameOver) return;
    const type = towerTypes[selectedType];
    if (coins < type.cost) {
      showBanner("NOT ENOUGH GOLD");
      return;
    }
    coins -= type.cost;
    const tower = { type: selectedType, col, row, level: 1, cooldown: 0, anim: 0 };
    towers.push(tower);
    selectedTower = tower;
    updateHud();
  }

  function fireTower(tower) {
    const type = towerTypes[tower.type];
    const origin = { x: (tower.col + 0.5) * tileW, y: (tower.row + 0.5) * tileH };
    const target = enemies
      .filter(enemy => enemy.hp > 0 && Math.hypot(enemy.x - origin.x, enemy.y - origin.y) <= towerRange(tower))
      .sort((a, b) => b.pathIndex - a.pathIndex)[0];
    if (!target) return;

    tower.cooldown = type.cooldown * Math.max(0.55, 1 - (tower.level - 1) * 0.12);
    tower.anim = 0.18;
    projectiles.push({
      x: origin.x, y: origin.y, target, type: tower.type, color: type.color, life: 0.14
    });
    if (tower.type === "cannon") {
      enemies.forEach(enemy => {
        if (enemy.hp > 0 && Math.hypot(enemy.x - target.x, enemy.y - target.y) < 52) {
          damageEnemy(enemy, towerDamage(tower) * (enemy === target ? 1 : 0.55), tower.type);
        }
      });
      particles.push({ x: target.x, y: target.y, life: 0.25, maxLife: 0.25, color: "#e7ae76", burst: true });
    } else {
      damageEnemy(target, towerDamage(tower), tower.type);
      if (tower.type === "frost") target.slow = 1.4;
    }
  }

  function damageEnemy(enemy, damage, type) {
    if (enemy.hp <= 0) return;
    enemy.hp -= damage;
    particles.push({ x: enemy.x, y: enemy.y - enemy.radius, life: 0.35, maxLife: 0.35, color: type === "frost" ? "#a5eeee" : "#f4d28e", text: `-${Math.round(damage)}` });
    if (enemy.hp <= 0) {
      coins += enemy.reward;
      kills++;
      particles.push({ x: enemy.x, y: enemy.y - 8, life: 0.8, maxLife: 0.8, color: "#f0d184", text: `+${enemy.reward} ◈` });
      enemy.dead = true;
    }
  }

  function update(dt) {
    if (wave.active && wave.spawned < wave.total) {
      wave.timer -= dt;
      if (wave.timer <= 0) {
        wave.spawned++;
        makeEnemy();
        wave.timer = Math.max(0.48, 1.15 - stage * 0.025);
      }
    }

    enemies.forEach(enemy => {
      if (enemy.dead || enemy.hp <= 0) return;
      enemy.anim += dt * 5;
      if (enemy.slow > 0) enemy.slow -= dt;
      const target = path[enemy.pathIndex + 1];
      if (!target) {
        enemy.dead = true;
        health = Math.max(0, health - enemy.castleDamage);
        if (health <= 0) {
          gameOver = true;
          wave.active = false;
          showBanner("THE KEEP HAS FALLEN");
        }
        return;
      }
      const dx = target.x - enemy.x;
      const dy = target.y - enemy.y;
      const distance = Math.hypot(dx, dy);
      const speed = enemy.speed * (enemy.slow > 0 ? 0.53 : 1);
      if (distance <= speed * dt) {
        enemy.x = target.x;
        enemy.y = target.y;
        enemy.pathIndex++;
      } else {
        enemy.x += dx / distance * speed * dt;
        enemy.y += dy / distance * speed * dt;
      }
    });
    enemies = enemies.filter(enemy => !enemy.dead && enemy.hp > 0);

    towers.forEach(tower => {
      tower.cooldown -= dt;
      tower.anim = Math.max(0, tower.anim - dt);
      if (tower.cooldown <= 0) fireTower(tower);
    });
    projectiles.forEach(projectile => {
      projectile.life -= dt;
      if (projectile.target && projectile.target.hp > 0) {
        projectile.x += (projectile.target.x - projectile.x) * Math.min(1, dt * 14);
        projectile.y += (projectile.target.y - projectile.y) * Math.min(1, dt * 14);
      }
    });
    projectiles = projectiles.filter(projectile => projectile.life > 0);
    particles.forEach(particle => { particle.life -= dt; });
    particles = particles.filter(particle => particle.life > 0);

    if (wave.active && wave.spawned >= wave.total && enemies.length === 0 && !gameOver) {
      wave.active = false;
      wave.completed = true;
      const bonus = 40 + stage * 10;
      coins += bonus;
      showBanner(`STAGE CLEARED · +${bonus} GOLD`);
    }
    updateHud();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGround();
    drawPath();
    drawCastle();
    drawTowers();
    drawProjectiles();
    drawEnemies();
    drawParticles();
    if (pointerCell) drawPointer();
    if (gameOver) {
      ctx.fillStyle = "#0b100dcc";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#efd59e";
      ctx.font = "600 34px Georgia";
      ctx.fillText("THE KEEP HAS FALLEN", canvas.width / 2, canvas.height / 2 - 7);
      ctx.fillStyle = "#d1d5c9";
      ctx.font = "12px sans-serif";
      ctx.fillText("Your defenders fought bravely. Rally them and try again.", canvas.width / 2, canvas.height / 2 + 23);
    }
  }

  function drawGround() {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * tileW;
        const y = row * tileH;
        const variation = (col * 13 + row * 7) % 4;
        const shades = ["#344835", "#374a37", "#354735", "#394a38"];
        ctx.fillStyle = shades[variation];
        ctx.fillRect(x, y, tileW, tileH);
        ctx.fillStyle = "#dce6cc08";
        ctx.beginPath();
        ctx.arc(x + 13 + (col * 19 % 51), y + 16 + (row * 17 % 42), 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#d2dfc60d";
        ctx.strokeRect(x, y, tileW, tileH);
      }
    }
    ctx.fillStyle = "#18241c66";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawPath() {
    ctx.beginPath();
    path.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#554a37";
    ctx.lineWidth = 68;
    ctx.stroke();
    ctx.strokeStyle = "#8b7956";
    ctx.lineWidth = 59;
    ctx.stroke();
    ctx.setLineDash([5, 11]);
    ctx.strokeStyle = "#b39a6b55";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    path.forEach(point => {
      ctx.fillStyle = "#c0aa7855";
      ctx.beginPath();
      ctx.arc(point.x, point.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#efe2c0";
    ctx.font = "700 9px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("ORC TRAIL", 13, path[0].y - 39);
  }

  function drawCastle() {
    const point = path[path.length - 1];
    const x = point.x + 14;
    const y = point.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#33352e";
    ctx.fillRect(-21, -28, 42, 56);
    ctx.fillStyle = "#a9a58b";
    ctx.fillRect(-24, -23, 48, 7);
    ctx.fillRect(-20, -35, 10, 13);
    ctx.fillRect(-5, -35, 10, 13);
    ctx.fillRect(10, -35, 10, 13);
    ctx.fillStyle = "#6b725d";
    ctx.fillRect(-14, -17, 28, 31);
    ctx.fillStyle = "#c6b16f";
    ctx.fillRect(-4, 2, 8, 17);
    ctx.beginPath();
    ctx.moveTo(0, -50); ctx.lineTo(0, -35); ctx.strokeStyle = "#d6c082"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#b25342";
    ctx.beginPath(); ctx.moveTo(1, -49); ctx.lineTo(15, -45); ctx.lineTo(1, -40); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawTowers() {
    towers.forEach(tower => {
      const x = (tower.col + 0.5) * tileW;
      const y = (tower.row + 0.5) * tileH;
      const type = towerTypes[tower.type];
      const radius = 19;
      if (selectedTower === tower) {
        ctx.beginPath();
        ctx.arc(x, y, towerRange(tower), 0, Math.PI * 2);
        ctx.fillStyle = `${type.color}14`;
        ctx.fill();
        ctx.strokeStyle = `${type.color}65`;
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = "#18241c";
      ctx.beginPath(); ctx.arc(x, y + 4, radius + 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = type.color;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = selectedTower === tower ? "#f5d992" : "#18241c";
      ctx.lineWidth = selectedTower === tower ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = "#1d291e";
      ctx.font = "bold 22px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(type.icon, x, y + (tower.anim > 0 ? -3 : 1));
      ctx.textBaseline = "alphabetic";
      if (tower.level > 1) {
        ctx.fillStyle = "#e7d090";
        ctx.font = "bold 9px sans-serif";
        ctx.fillText("★".repeat(tower.level - 1), x, y + 31);
      }
    });
  }

  function drawEnemies() {
    enemies.forEach(enemy => {
      const bob = Math.sin(enemy.anim) * 2;
      const radius = enemy.radius;
      ctx.save();
      ctx.translate(enemy.x, enemy.y + bob);
      ctx.fillStyle = "#172018";
      ctx.beginPath(); ctx.ellipse(0, radius + 4, radius * 1.1, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = enemy.boss ? "#863f35" : enemy.heavy ? "#80623b" : "#527449";
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = enemy.boss ? "#ddb66b" : "#d3d5a5";
      ctx.beginPath(); ctx.arc(3, -2, Math.max(2, radius * 0.2), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#382c22";
      ctx.fillRect(-radius * 0.65, radius + 1, 5, 7);
      ctx.fillRect(radius * 0.2, radius + 1, 5, 7);
      if (enemy.slow > 0) {
        ctx.strokeStyle = "#a8eceb";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, radius + 4, 0, Math.PI * 2); ctx.stroke();
      }
      const barW = enemy.boss ? 43 : 30;
      ctx.fillStyle = "#211c18";
      ctx.fillRect(-barW / 2, -radius - 10, barW, 4);
      ctx.fillStyle = enemy.hp / enemy.maxHp > 0.5 ? "#9db778" : "#d7795b";
      ctx.fillRect(-barW / 2, -radius - 10, barW * Math.max(0, enemy.hp / enemy.maxHp), 4);
      ctx.restore();
    });
  }

  function drawProjectiles() {
    projectiles.forEach(projectile => {
      ctx.fillStyle = projectile.color;
      ctx.shadowColor = projectile.color;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(projectile.x, projectile.y, projectile.type === "cannon" ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawParticles() {
    particles.forEach(particle => {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = alpha;
      if (particle.burst) {
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, (1 - alpha) * 36 + 8, 0, Math.PI * 2);
        ctx.stroke();
      } else if (particle.text) {
        ctx.fillStyle = particle.color;
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(particle.text, particle.x, particle.y - (1 - alpha) * 24);
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawPointer() {
    const { col, row } = pointerCell;
    const x = col * tileW;
    const y = row * tileH;
    const valid = selectedType && !pathSet.has(`${col},${row}`) && !towers.some(tower => tower.col === col && tower.row === row);
    ctx.fillStyle = valid ? "#d7d99b24" : "#d9796724";
    ctx.fillRect(x, y, tileW, tileH);
    ctx.strokeStyle = valid ? "#d7d99b99" : "#d9796799";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, tileW - 4, tileH - 4);
  }

  function frame(time) {
    const dt = Math.min((time - lastTime) / 1000 || 0, 0.05) * gameSpeed;
    lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  document.querySelectorAll(".tower-card").forEach(card => {
    card.addEventListener("click", () => {
      if (gameOver) return;
      const type = card.dataset.tower;
      selectedType = selectedType === type ? null : type;
      selectedTower = null;
      document.querySelectorAll(".tower-card").forEach(other => {
        const active = other.dataset.tower === selectedType;
        other.classList.toggle("selected", active);
        other.setAttribute("aria-pressed", String(active));
      });
      ui.hint.textContent = selectedType ? `PLACE ${towerTypes[selectedType].name.toUpperCase()} · CLICK OPEN GROUND` : "CHOOSE A TOWER TO BEGIN BUILDING";
      updateHud();
    });
  });

  document.querySelectorAll(".speed-button").forEach(button => {
    button.addEventListener("click", () => {
      gameSpeed = Number(button.dataset.speed);
      document.querySelectorAll(".speed-button").forEach(option => {
        const active = option === button;
        option.classList.toggle("selected", active);
        option.setAttribute("aria-pressed", String(active));
      });
    });
  });

  canvas.addEventListener("pointermove", event => {
    const rect = canvas.getBoundingClientRect();
    pointerCell = {
      col: Math.floor((event.clientX - rect.left) / rect.width * cols),
      row: Math.floor((event.clientY - rect.top) / rect.height * rows)
    };
  });
  canvas.addEventListener("pointerleave", () => { pointerCell = null; });
  canvas.addEventListener("pointerdown", event => {
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor((event.clientX - rect.left) / rect.width * cols);
    const row = Math.floor((event.clientY - rect.top) / rect.height * rows);
    if (col >= 0 && col < cols && row >= 0 && row < rows) placeTower(col, row);
  });

  ui.waveButton.addEventListener("click", startWave);
  ui.upgradeButton.addEventListener("click", () => {
    if (!selectedTower || selectedTower.level >= 4) return;
    const cost = upgradePrice(selectedTower);
    if (coins < cost) return;
    coins -= cost;
    selectedTower.level++;
    updateHud();
  });
  ui.sellButton.addEventListener("click", () => {
    if (!selectedTower) return;
    const type = towerTypes[selectedTower.type];
    const refund = Math.floor(type.cost * 0.5 + (selectedTower.level - 1) * 25);
    coins += refund;
    towers = towers.filter(tower => tower !== selectedTower);
    selectedTower = null;
    updateHud();
  });

  updateHud();
  requestAnimationFrame(frame);
})();
