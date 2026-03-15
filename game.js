(function () {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const startButton = document.getElementById("start-button");
  const centerTitle = document.getElementById("center-title");
  const centerSubtitle = document.getElementById("center-subtitle");
  const coinsValueEl = document.getElementById("coins-value");
  const shopButton = document.getElementById("shop-button");
  const shopPanel = document.getElementById("shop-panel");
  const shopList = document.getElementById("shop-list");
  const shopClose = document.getElementById("shop-close");

  let width = 0;
  let height = 0;
  let dpr = window.devicePixelRatio || 1;

  const STATE = {
    READY: "ready",
    RUNNING: "running",
    GAME_OVER: "game_over",
  };
  let state = STATE.READY;

  const player = {
    x: 0,
    y: 0,
    w: 40,
    h: 40,
    color: "#4ef1ff",
    speed: 420,
    vx: 0,
  };

  const obstacles = [];
  const bonuses = [];
  const coins = [];
  const obstacleConfig = {
    baseSpeed: 200,
    speedMultiplier: 1,
    minWidth: 36,
    maxWidth: 76,
    height: 14,
    spawnInterval: 600,
    spawnTimer: 0,
  };

  let lastTime = 0;
  let elapsed = 0;
  let score = 0;
  let highScore = 0;
  let coinBalance = 0;

  const SKINS = [
    { id: "default", name: "Neon Cyan", color: "#4ef1ff", price: 0 },
    { id: "sunset", name: "Sunset Ember", color: "#ff6c5c", price: 40 },
    { id: "toxic", name: "Toxic Neon", color: "#54ff8a", price: 75 },
    { id: "royal", name: "Royal Violet", color: "#b47bff", price: 120 },
  ];

  let ownedSkins = new Set(["default"]);
  let currentSkinId = "default";
  let shieldActive = false;
  let shieldTimer = 0;
  const SHIELD_DURATION = 5; // seconds

  const keys = {
    left: false,
    right: false,
  };

  let touchActive = false;
  let touchTargetX = null;

  function resizeCanvas() {
    const container = document.getElementById("game-container");
    const rect = container.getBoundingClientRect();

    dpr = window.devicePixelRatio || 1;
    width = rect.width;
    height = rect.height;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    player.w = Math.max(28, Math.min(40, width * 0.06));
    player.h = player.w;
    player.y = height - player.h - 36;
    if (state === STATE.READY) {
      player.x = (width - player.w) / 2;
    } else {
      player.x = clamp(player.x, 0, width - player.w);
    }
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function handleKey(e, isDown) {
    const code = e.code || e.key;
    if (code === "ArrowLeft" || code === "KeyA") {
      keys.left = isDown;
      e.preventDefault();
    } else if (code === "ArrowRight" || code === "KeyD") {
      keys.right = isDown;
      e.preventDefault();
    }
  }

  function onKeyDown(e) {
    handleKey(e, true);
    if (state === STATE.READY) {
      startGame();
    } else if (state === STATE.GAME_OVER && (e.code === "Space" || e.code === "Enter")) {
      restartGame();
    }
  }

  function onKeyUp(e) {
    handleKey(e, false);
  }

  function canvasPointFromTouch(touch) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((touch.clientX - rect.left) / rect.width) * width,
      y: ((touch.clientY - rect.top) / rect.height) * height,
    };
  }

  function onTouchStart(e) {
    if (e.touches.length > 0) {
      const pt = canvasPointFromTouch(e.touches[0]);
      touchTargetX = pt.x;
      touchActive = true;

      if (state === STATE.READY) {
        startGame();
      } else if (state === STATE.GAME_OVER) {
        const target = e.target;
        if (target !== startButton) {
          restartGame();
        }
      }
    }
  }

  function onTouchMove(e) {
    if (e.touches.length > 0) {
      const pt = canvasPointFromTouch(e.touches[0]);
      touchTargetX = pt.x;
      touchActive = true;
    }
  }

  function onTouchEnd() {
    touchActive = false;
    touchTargetX = null;
  }

  function onMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    touchTargetX = x;
    touchActive = true;

    if (state === STATE.READY) {
      startGame();
    }
  }

  function onMouseMove(e) {
    if (!touchActive) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    touchTargetX = x;
  }

  function onMouseUp() {
    touchActive = false;
    touchTargetX = null;
  }

  function resetGame() {
    obstacles.length = 0;
    bonuses.length = 0;
    coins.length = 0;
    obstacleConfig.spawnTimer = 0;
    obstacleConfig.speedMultiplier = 1;
    elapsed = 0;
    score = 0;
    lastTime = performance.now();
    shieldActive = false;
    shieldTimer = 0;
    player.x = (width - player.w) / 2;
    player.vx = 0;

    applyCurrentSkin();

    centerTitle.textContent = "Tap or Press to Start";
    centerSubtitle.textContent =
      "Move the neon square to dodge the falling blocks.\nDesktop: ← → or A / D • Mobile: drag or tap left / right.";
  }

  function startGame() {
    if (state === STATE.RUNNING) return;
    state = STATE.RUNNING;
    centerTitle.style.display = "none";
    centerSubtitle.style.display = "none";
    startButton.style.display = "none";
    scoreEl.textContent = "Score: 0 | Best: " + Math.floor(highScore);
    lastTime = performance.now();
  }

  function gameOver() {
    state = STATE.GAME_OVER;
    centerTitle.style.display = "block";
    centerSubtitle.style.display = "block";
    startButton.style.display = "inline-flex";
    centerTitle.textContent = "Game Over";
    const best = Math.max(highScore, score);
    centerSubtitle.textContent =
      "Score: " + Math.floor(score) + "  •  Best: " + Math.floor(best) + "\nTap or press to try again.";
  }

  function restartGame() {
    resetGame();
    startGame();
  }

  function update(dt) {
    if (state !== STATE.RUNNING) return;

    elapsed += dt;
    const difficultyFactor = 1 + elapsed * 0.06;
    obstacleConfig.speedMultiplier = difficultyFactor;
    const effectiveSpawn = obstacleConfig.spawnInterval / difficultyFactor;

    // Shield timer
    if (shieldActive) {
      shieldTimer -= dt;
      if (shieldTimer <= 0) {
        shieldActive = false;
      }
    }

    let inputDir = 0;
    if (keys.left) inputDir -= 1;
    if (keys.right) inputDir += 1;

    if (inputDir !== 0) {
      player.vx = inputDir * player.speed;
    } else if (!touchActive) {
      player.vx = 0;
    }

    if (touchActive && touchTargetX != null) {
      const centerX = player.x + player.w / 2;
      const delta = touchTargetX - centerX;
      const maxSpeed = player.speed * 1.1;
      const accel = maxSpeed * 4;
      const dir = delta === 0 ? 0 : delta > 0 ? 1 : -1;
      const desiredVx = dir * maxSpeed;
      const dv = desiredVx - player.vx;
      const maxDv = accel * dt;
      if (Math.abs(dv) <= maxDv) {
        player.vx = desiredVx;
      } else {
        player.vx += Math.sign(dv) * maxDv;
      }
    }

    player.x += player.vx * dt;
    player.x = clamp(player.x, 0, width - player.w);

    obstacleConfig.spawnTimer -= dt * 1000;
    if (obstacleConfig.spawnTimer <= 0) {
      spawnObstacle();
      obstacleConfig.spawnTimer += effectiveSpawn;
    }

    const baseFallSpeed = obstacleConfig.baseSpeed * obstacleConfig.speedMultiplier;
    const bonusFallSpeed = baseFallSpeed * 0.75;
    const coinFallSpeed = baseFallSpeed * 0.85;

    // Obstacles
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      const oSpeed = (o.speed || 1) * baseFallSpeed;
      o.y += oSpeed * dt;
      if (o.y > height + o.h) {
        obstacles.splice(i, 1);
        continue;
      }
      if (rectsOverlap(player, o)) {
        if (!shieldActive) {
          gameOver();
          break;
        } else {
          // With shield: destroy obstacle and continue
          obstacles.splice(i, 1);
          continue;
        }
      }
    }

    // Bonuses
    for (let i = bonuses.length - 1; i >= 0; i--) {
      const b = bonuses[i];
      b.y += bonusFallSpeed * dt;
      if (b.y > height + b.size) {
        bonuses.splice(i, 1);
        continue;
      }
      if (rectsOverlap(player, { x: b.x, y: b.y, w: b.size, h: b.size })) {
        shieldActive = true;
        shieldTimer = SHIELD_DURATION;
        bonuses.splice(i, 1);
        continue;
      }
    }

    // Coins
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.y += coinFallSpeed * dt;
      if (c.y > height + c.size) {
        coins.splice(i, 1);
        continue;
      }
      if (rectsOverlap(player, { x: c.x, y: c.y, w: c.size, h: c.size })) {
        coins.splice(i, 1);
        addCoins(1);
        continue;
      }
    }

    score += dt * 10 * difficultyFactor;
    if (score > highScore) {
      highScore = score;
      try {
        localStorage.setItem("endless_dodge_highscore", String(Math.floor(highScore)));
      } catch (e) {
        // ignore storage errors (private mode, etc.)
      }
    }
    scoreEl.textContent =
      "Score: " + Math.floor(score) + " | Best: " + Math.floor(highScore);
  }

  function spawnObstacle() {
    const laneCount = Math.max(4, Math.floor(width / 90));
    const laneWidth = width / laneCount;

    const w =
      obstacleConfig.minWidth +
      Math.random() * (obstacleConfig.maxWidth - obstacleConfig.minWidth);
    const lane = Math.floor(Math.random() * laneCount);
    const margin = (laneWidth - w) * 0.5;
    const x = lane * laneWidth + margin;

    const speedFactor = 0.8 + Math.random() * 0.6; // between 0.8x and 1.4x

    obstacles.push({
      x,
      y: -obstacleConfig.height - 2,
      w,
      h: obstacleConfig.height,
      color: randomObstacleColor(),
      speed: speedFactor,
    });

    // Occasionally spawn a shield bonus or coin pickup
    const r = Math.random();
    if (r < 0.06) {
      spawnShieldBonus();
    } else if (r < 0.2) {
      spawnCoinPickup();
    }
  }

  function spawnShieldBonus() {
    const size = player.w * 0.8;
    const x = Math.random() * (width - size * 2) + size * 0.5;

    bonuses.push({
      x,
      y: -size - 10,
      size,
    });
  }

  function spawnCoinPickup() {
    const size = player.w * 0.7;
    const x = Math.random() * (width - size * 2) + size * 0.5;

    coins.push({
      x,
      y: -size - 10,
      size,
    });
  }

  function randomObstacleColor() {
    const palette = ["#ff4f6e", "#ffbf3c", "#9b6bff", "#3cffb0", "#ff6cf2"];
    return palette[Math.floor(Math.random() * palette.length)];
  }

  function render() {
    ctx.clearRect(0, 0, width, height);

    const grad = ctx.createLinearGradient(0, height * 0.6, 0, height);
    grad.addColorStop(0, "rgba(10, 10, 30, 0)");
    grad.addColorStop(1, "rgba(10, 10, 30, 0.9)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.6, width, height * 0.4);

    // Player glow (changes color when shield is active)
    const glowRadius = player.w * 1.6;
    const centerX = player.x + player.w / 2;
    const centerY = player.y + player.h / 2;
    const glowGrad = ctx.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      glowRadius
    );
    if (shieldActive) {
      glowGrad.addColorStop(0, "rgba(255, 255, 255, 0.7)");
      glowGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    } else {
      glowGrad.addColorStop(0, "rgba(78, 241, 255, 0.55)");
      glowGrad.addColorStop(1, "rgba(78, 241, 255, 0)");
    }
    ctx.fillStyle = glowGrad;
    ctx.fillRect(
      player.x - glowRadius,
      player.y - glowRadius,
      glowRadius * 2 + player.w,
      glowRadius * 2 + player.h
    );

    // Player body
    ctx.fillStyle = player.color;
    roundedRect(ctx, player.x, player.y, player.w, player.h, 6);

    // Shield ring when active
    if (shieldActive) {
      ctx.save();
      ctx.strokeStyle = "#ffe55c";
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.9;
      const r = player.w * 0.9;
      ctx.beginPath();
      ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Obstacles
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      ctx.fillStyle = o.color;
      roundedRect(ctx, o.x, o.y, o.w, o.h, 4);
    }

    // Bonuses (shield pickups)
    for (let i = 0; i < bonuses.length; i++) {
      const b = bonuses[i];
      const cx = b.x + b.size / 2;
      const cy = b.y + b.size / 2;
      const r = b.size / 2;

      const bonusGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      bonusGrad.addColorStop(0, "rgba(255, 229, 92, 1)");
      bonusGrad.addColorStop(1, "rgba(255, 176, 0, 0.1)");
      ctx.fillStyle = bonusGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Coins
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      const cx = c.x + c.size / 2;
      const cy = c.y + c.size / 2;
      const r = c.size / 2;

      const coinGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      coinGrad.addColorStop(0, "rgba(255, 245, 200, 1)");
      coinGrad.addColorStop(0.5, "rgba(255, 215, 94, 1)");
      coinGrad.addColorStop(1, "rgba(190, 120, 30, 0.15)");
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = "#4ef1ff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, player.y + player.h + 18);
    ctx.lineTo(width, player.y + player.h + 18);
    ctx.stroke();
    ctx.restore();
  }

  function roundedRect(c, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.lineTo(x + w - radius, y);
    c.quadraticCurveTo(x + w, y, x + w, y + radius);
    c.lineTo(x + w, y + h - radius);
    c.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    c.lineTo(x + radius, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - radius);
    c.lineTo(x, y + radius);
    c.quadraticCurveTo(x, y, x + radius, y);
    c.closePath();
    c.fill();
  }

  function loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;

    update(dt);
    render();

    window.requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", resizeCanvas);

  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp, { passive: false });

  canvas.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);

  canvas.addEventListener("touchstart", onTouchStart, { passive: false });
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });
  canvas.addEventListener("touchend", onTouchEnd, { passive: false });
  canvas.addEventListener("touchcancel", onTouchEnd, { passive: false });

  shopButton.addEventListener("click", function () {
    toggleShop(true);
  });

  shopClose.addEventListener("click", function () {
    toggleShop(false);
  });

  shopPanel.addEventListener("click", function (e) {
    if (e.target === shopPanel) {
      toggleShop(false);
    }
  });

  shopList.addEventListener("click", function (e) {
    const btn = e.target.closest(".skin-action");
    if (!btn) return;
    const skinId = btn.getAttribute("data-skin-id");
    if (!skinId) return;
    handleSkinAction(skinId);
  });

  startButton.addEventListener("click", function () {
    if (state === STATE.READY) {
      startGame();
    } else if (state === STATE.GAME_OVER) {
      restartGame();
    }
  });

  // Load stored high score if available
  try {
    const stored = localStorage.getItem("endless_dodge_highscore");
    const storedCoins = localStorage.getItem("endless_dodge_coins");
    const storedOwned = localStorage.getItem("endless_dodge_skins_owned");
    const storedCurrentSkin = localStorage.getItem("endless_dodge_skin_current");

    if (stored != null) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        highScore = parsed;
      }
    }

    if (storedCoins != null) {
      const parsedCoins = parseInt(storedCoins, 10);
      if (!isNaN(parsedCoins) && parsedCoins >= 0) {
        coinBalance = parsedCoins;
      }
    }

    if (storedOwned) {
      try {
        const arr = JSON.parse(storedOwned);
        if (Array.isArray(arr)) {
          ownedSkins = new Set(arr);
        }
      } catch (_) {
        ownedSkins = new Set(["default"]);
      }
    }

    if (storedCurrentSkin && typeof storedCurrentSkin === "string") {
      currentSkinId = storedCurrentSkin;
    }
  } catch (e) {
    highScore = 0;
    coinBalance = 0;
    ownedSkins = new Set(["default"]);
    currentSkinId = "default";
  }

  resizeCanvas();
  resetGame();
  scoreEl.textContent =
    "Score: 0 | Best: " + Math.floor(highScore);
  updateCoinsUI();
  applyCurrentSkin();
  buildShopUI();
  window.requestAnimationFrame(loop);

  // ---- Shop & coins helpers ----

  function addCoins(amount) {
    coinBalance += amount;
    if (coinBalance < 0) coinBalance = 0;
    updateCoinsUI();
    try {
      localStorage.setItem("endless_dodge_coins", String(coinBalance));
    } catch (_) {}
  }

  function updateCoinsUI() {
    if (coinsValueEl) {
      coinsValueEl.textContent = String(coinBalance);
    }
  }

  function getSkinById(id) {
    return SKINS.find((s) => s.id === id) || SKINS[0];
  }

  function applyCurrentSkin() {
    const skin = getSkinById(currentSkinId);
    player.color = skin.color;
  }

  function saveSkins() {
    try {
      localStorage.setItem(
        "endless_dodge_skins_owned",
        JSON.stringify(Array.from(ownedSkins))
      );
      localStorage.setItem("endless_dodge_skin_current", currentSkinId);
    } catch (_) {}
  }

  function buildShopUI() {
    if (!shopList) return;
    shopList.innerHTML = "";
    SKINS.forEach((skin) => {
      const owned = ownedSkins.has(skin.id);
      const isCurrent = currentSkinId === skin.id;
      const item = document.createElement("div");
      item.className = "skin-item";
      item.innerHTML = [
        '<div class="skin-main">',
        `  <div class="skin-preview" style="background:${skin.color};"></div>`,
        '  <div class="skin-text">',
        `    <div class="skin-name">${skin.name}${isCurrent ? " · Equipped" : ""}</div>`,
        skin.price > 0
          ? `    <div class="skin-price"><span class="skin-price-icon"></span>${skin.price} coins</div>`
          : '    <div class="skin-owned-label">Default skin</div>',
        "  </div>",
        "</div>",
        '<div>',
        owned
          ? `<button class="skin-action" data-skin-id="${skin.id}"${
              isCurrent ? " disabled" : ""
            }>${isCurrent ? "Equipped" : "Equip"}</button>`
          : `<button class="skin-action" data-skin-id="${skin.id}">Buy</button>`,
        "</div>",
      ].join("\n");
      shopList.appendChild(item);
    });
  }

  function handleSkinAction(skinId) {
    const skin = getSkinById(skinId);
    if (!skin) return;

    const owned = ownedSkins.has(skin.id);
    if (owned) {
      currentSkinId = skin.id;
      applyCurrentSkin();
      saveSkins();
      buildShopUI();
      return;
    }

    if (coinBalance >= skin.price) {
      addCoins(-skin.price);
      ownedSkins.add(skin.id);
      currentSkinId = skin.id;
      applyCurrentSkin();
      saveSkins();
      buildShopUI();
    } else {
      // Not enough coins: subtle feedback by briefly shaking shop card could be added later
    }
  }

  function toggleShop(open) {
    if (!shopPanel) return;
    shopPanel.style.display = open ? "flex" : "none";
  }
})();
