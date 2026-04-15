// Simple Flappy Bird (vanilla JS)
// Controls: Enter to start, ArrowUp (or Space) to flap.

const bird = document.getElementById('bird-1');
const message = document.querySelector('.message');
const scoreTitle = document.querySelector('.score_title');
const scoreVal = document.querySelector('.score_val');
const bestTitle = document.querySelector('.best_title');
const bestVal = document.querySelector('.best_val');
const userNameEl = document.getElementById('user-name');
const coinsValEl = document.getElementById('coins');
const modal = document.getElementById('username-modal');
const form = document.getElementById('username-form');
const input = document.getElementById('username-input');
const btnPause = document.getElementById('btn-pause');
const btnMute = document.getElementById('btn-mute');
const btnBack = document.getElementById('btn-back');
const menu = document.getElementById('start-menu');
// merged menu elements
const menuForm = document.getElementById('start-form');
const menuNameInput = document.getElementById('menu-name');
const menuSound = document.getElementById('menu-sound');
const lbModal = document.getElementById('lb-modal');
const openLbBtn = document.getElementById('open-lb');
const closeLbBtn = document.getElementById('close-lb');
const lbList = document.getElementById('lb-list');
const shieldInd = document.getElementById('shield-ind');
const toast = document.getElementById('toast');
// removed magnet indicator

let gameRunning = false;
let gamePaused = false;
let gameOver = false;
let animationId = null;

let birdY = window.innerHeight * 0.4;
let birdVy = 0;
const gravity = 0.5; // px/frame^2
const flapVy = -8;   // px/frame

let pipeGap = 180; // px (will vary with difficulty)
const pipeWidth = 64; // match CSS
let pipeSpeed = 3; // px/frame (will vary with difficulty)
let selectedDifficulty = 'low';
let pipes = []; // {x, topHeight, elTop, elBottom, passed}
let score = 0;
let coins = 0;
let best = 0;
let currentUser = null; // { name, best, coins }
// removed magnet state
// removed streak feature
let shieldCharges = 0;
let shieldSpawnedThisRun = false;
let invulnUntil = 0;

function storageKeyFor(user) { return `fb_user_${user}`; }
function loadUser(name) {
    const raw = localStorage.getItem(storageKeyFor(name));
    if (raw) {
        try { return JSON.parse(raw); } catch {}
    }
    return { name, best: 0, coins: 0 };
}
function saveUser(user) {
    localStorage.setItem(storageKeyFor(user.name), JSON.stringify(user));
}

// --- Audio ---
let audioEnabled = true;
let audioCtx = null;
function ensureAudio() {
	if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}
function playTone(freq, duration, type = 'sine', gain = 0.03) {
	if (!audioEnabled) return;
	ensureAudio();
	const osc = audioCtx.createOscillator();
	const g = audioCtx.createGain();
	osc.type = type;
	osc.frequency.value = freq;
	g.gain.value = gain;
	osc.connect(g).connect(audioCtx.destination);
	osc.start();
	osc.stop(audioCtx.currentTime + duration);
}
const sfx = {
	flap() { playTone(650, 0.08, 'square', 0.04); },
	score() { playTone(880, 0.12, 'triangle', 0.04); },
	hit() { playTone(120, 0.25, 'sawtooth', 0.05); }
};

function setBirdPosition(y) {
	birdY = y;
	bird.style.top = `${birdY}px`;
}

function updateHud() {
	scoreTitle.textContent = 'Score:';
	scoreVal.dataset.score = String(score);
	bestTitle.textContent = 'Best:';
    bestVal.dataset.best = String(best);
    if (coinsValEl) coinsValEl.textContent = String(coins);
    if (userNameEl) userNameEl.textContent = currentUser ? currentUser.name : '';
    if (shieldInd) shieldInd.style.opacity = shieldCharges > 0 ? '1' : '0.35';
}

function showToast(text, kind = 'info') {
    if (!toast) return;
    toast.textContent = text;
    toast.className = `toast show ${kind}`;
    setTimeout(() => {
        if (toast.classList.contains('show')) toast.classList.remove('show');
    }, 1600);
}

function resetGame() {
	// Reset state
	pipes.forEach(p => { p.elTop.remove(); p.elBottom.remove(); });
	pipes = [];
	score = 0;
    coins = 0;
    // remove any coins from previous run
    if (typeof coinsOnField !== 'undefined') {
        coinsOnField.forEach(c => c.el.remove());
        coinsOnField = [];
    }
	setBirdPosition(window.innerHeight * 0.4);
	birdVy = 0;
	gameOver = false;
    gamePaused = false;
    shieldCharges = 0;
    invulnUntil = 0;
    shieldSpawnedThisRun = false;
    // clear shields on field
    if (typeof shieldsOnField !== 'undefined') {
        shieldsOnField.forEach(s => s.el.remove());
        shieldsOnField = [];
    }
	updateHud();
}

function startGame() {
	if (gameRunning) return;
    if (!currentUser) {
        openNameModal();
        return;
    }
    closeMenu();
    resetGame();
	gameRunning = true;
	message.classList.add('hidden');
	loop();
}

function endGame() {
	gameRunning = false;
	gameOver = true;
	// Update best score
    if (score > best) {
        best = score;
        if (currentUser) {
            currentUser.best = Math.max(currentUser.best, best);
            saveUser(currentUser);
        }
    }
    if (currentUser) {
        currentUser.coins += coins;
        saveUser(currentUser);
    }
	updateHud();
	sfx.hit();
	message.classList.remove('hidden');
	message.innerHTML = 'Game Over<p>Press Enter to Restart</p>';
	if (animationId) cancelAnimationFrame(animationId);
}

function spawnPipe() {
	const minTop = 60;
	const maxTop = window.innerHeight - 200;
	const gapTop = Math.floor(Math.random() * (maxTop - minTop) + minTop);
	const topHeight = gapTop;
	const bottomTop = gapTop + pipeGap;

	const elTop = document.createElement('div');
	elTop.className = 'pipe top';
	elTop.style.left = `${window.innerWidth + pipeWidth}px`;
	elTop.style.height = `${topHeight}px`;
	document.body.appendChild(elTop);

	const elBottom = document.createElement('div');
	elBottom.className = 'pipe bottom';
	elBottom.style.left = `${window.innerWidth + pipeWidth}px`;
	elBottom.style.top = `${bottomTop}px`;
	document.body.appendChild(elBottom);

	pipes.push({ x: window.innerWidth + pipeWidth, topHeight, elTop, elBottom, passed: false });

    // Spawn a coin in the middle of the gap for every pipe
    const gapCenterY = bottomTop - (pipeGap / 2);
    const startX = window.innerWidth + pipeWidth + 20;
    spawnCoin(gapCenterY, startX);

    // occasionally spawn a shield power-up (once per run)
    if (!shieldSpawnedThisRun && Math.random() < 0.1) {
        spawnShield(gapCenterY, startX + 70);
        shieldSpawnedThisRun = true;
    }
}

let lastSpawn = 0;
function loop(timestamp) {
	animationId = requestAnimationFrame(loop);
    if (gamePaused) return; // freeze world but keep RAF alive for quick resume

	// Bird physics
	birdVy += gravity;
	setBirdPosition(birdY + birdVy);

	// Spawn pipes ~ every 1.4s
	if (!lastSpawn) lastSpawn = performance.now();
	if (performance.now() - lastSpawn > 1400) {
		spawnPipe();
		lastSpawn = performance.now();
	}

    // Move pipes and check collisions
	const birdRect = bird.getBoundingClientRect();
    let handledCollision = false;
    pipes.forEach(p => {
		p.x -= pipeSpeed;
		p.elTop.style.left = `${p.x}px`;
		p.elBottom.style.left = `${p.x}px`;

		const topRect = p.elTop.getBoundingClientRect();
		const bottomRect = p.elBottom.getBoundingClientRect();

        if (!handledCollision && (rectsOverlap(birdRect, topRect) || rectsOverlap(birdRect, bottomRect))) {
            // ignore if currently invulnerable
            if (performance.now() < invulnUntil) return;
            if (shieldCharges > 0) {
                shieldCharges -= 1;
                bird.classList.add('invuln');
                updateHud();
                invulnUntil = performance.now() + 900;
                setTimeout(() => bird.classList.remove('invuln'), 900);
                // knockback
                birdVy = Math.min(birdVy, -6);
                handledCollision = true;
            } else {
                endGame();
            }
        }

        if (!p.passed && p.x + pipeWidth < birdRect.left) {
			p.passed = true;
			score += 1;
			updateHud();
			sfx.score();
            if (score > best) {
                showToast('New Best Score!', 'success');
            }
		}
	});

	// Move coins and check collection
	updateCoins(birdRect);

    // no power-ups
    updateShields(birdRect);

	// Remove offscreen pipes
	pipes = pipes.filter(p => {
		if (p.x + pipeWidth < -10) {
			p.elTop.remove();
			p.elBottom.remove();
			return false;
		}
		return true;
	});

    // Ground collision: only when bird bottom touches the bottom of the screen
    const birdBottom = bird.getBoundingClientRect().bottom;
    if (birdBottom >= window.innerHeight) {
        if (performance.now() < invulnUntil) {
            // allow brief invulnerability at ground if shield just used
        } else if (shieldCharges > 0) {
            shieldCharges -= 1;
            bird.classList.add('invuln');
            updateHud();
            invulnUntil = performance.now() + 900;
            setTimeout(() => bird.classList.remove('invuln'), 900);
            birdVy = Math.min(birdVy, -6);
        } else {
            endGame();
        }
    }
}

// --- Coins ---
let coinsOnField = []; // {el, x}
function spawnCoin(gapCenterY, startX) {
    const el = document.createElement('div');
    el.className = 'coin';
    el.style.left = `${startX}px`;
    el.style.top = `${gapCenterY - 12}px`;
    document.body.appendChild(el);
    coinsOnField.push({ el, x: startX });
}
function updateCoins(birdRect) {
    coinsOnField.forEach(c => {
        c.x -= pipeSpeed;
        c.el.style.left = `${c.x}px`;
        const r = c.el.getBoundingClientRect();
        if (rectsOverlap(birdRect, r)) {
            const prevRunCoins = coins;
            coins += 1;       // coin counter
            score += 1;       // fixed +1 per coin
            updateHud();
            sfx.score();
            if (currentUser && (currentUser.coins || 0) + (coins - prevRunCoins) > (currentUser.coins || 0) && coins % 20 === 0) {
                showToast('Coin Milestone!', 'info');
            }
            c.el.remove();
            c.collected = true;
        }
    });

    // Move coins and check collection
    coinsOnField = coinsOnField.filter(c => !c.collected && c.x > -40);
}

// --- Shield power-up ---
let shieldsOnField = [];
function spawnShield(centerY, startX) {
    const el = document.createElement('div');
    el.className = 'shieldPU';
    el.style.left = `${startX}px`;
    el.style.top = `${centerY - 12}px`;
    document.body.appendChild(el);
    shieldsOnField.push({ el, x: startX });
}
function updateShields(birdRect) {
    shieldsOnField.forEach(s => {
        s.x -= pipeSpeed;
        s.el.style.left = `${s.x}px`;
        const r = s.el.getBoundingClientRect();
        if (rectsOverlap(birdRect, r)) {
            shieldCharges = Math.min(1, shieldCharges + 1); // single charge
            updateHud();
            s.el.remove();
            s.collected = true;
        }
    });
    shieldsOnField = shieldsOnField.filter(s => !s.collected && s.x > -40);
}

function rectsOverlap(a, b) {
	return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function flap() {
	if (!gameRunning) return;
    if (gamePaused) return;
	birdVy = flapVy;
	sfx.flap();
}

window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startGame();
    if (e.code === 'ArrowUp' || e.code === 'Space') flap();
    if (e.key === 'm' || e.key === 'M') {
        audioEnabled = !audioEnabled;
        if (btnMute) btnMute.textContent = audioEnabled ? '🔊' : '🔇';
    }
});

// Mouse/touch
window.addEventListener('pointerdown', flap);

// Buttons (mouse-only). Prevent bubbling to avoid flap.
if (btnPause) btnPause.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    togglePause();
});
if (btnMute) btnMute.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    audioEnabled = !audioEnabled;
    btnMute.textContent = audioEnabled ? '🔊' : '🔇';
});

// Back to menu
if (btnBack) btnBack.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    gameRunning = false;
    cancelAnimationFrame(animationId);
    openMenu();
});

function togglePause() {
    if (!gameRunning || gameOver) return;
    gamePaused = !gamePaused;
    btnPause && (btnPause.textContent = gamePaused ? '▶' : 'II');
}

// Username modal
function openNameModal() {
    if (!modal) return;
    modal.classList.add('show');
    message.classList.add('hidden');
    setTimeout(() => input && input.focus(), 0);
}
function closeNameModal() {
    if (!modal) return;
    modal.classList.remove('show');
}
if (form) {
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = (input?.value || '').trim().slice(0, 16) || 'Player';
        currentUser = loadUser(name);
        best = currentUser.best || 0;
        userNameEl && (userNameEl.textContent = currentUser.name);
        updateHud();
        closeNameModal();
        openMenu();
    });
}

// Start Menu + Difficulty
function openMenu() {
    if (!menu) return;
    menu.classList.add('show');
}
function closeMenu() {
    if (!menu) return;
    menu.classList.remove('show');
}
// New merged menu form submit
if (menuForm) {
    menuForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = (menuNameInput?.value || '').trim().slice(0, 16) || 'Player';
        currentUser = loadUser(name) || { name, best: 0, coins: 0 };
        best = currentUser.best || 0;
        userNameEl && (userNameEl.textContent = currentUser.name);
        // difficulty
        const fd = new FormData(menuForm);
        const diff = (fd.get('menu-mode') || 'low');
        selectedDifficulty = diff;
        if (diff === 'low') { pipeGap = 200; pipeSpeed = 2.6; } else { pipeGap = 140; pipeSpeed = 3.8; }
        // sound
        audioEnabled = !!menuSound?.checked;
        btnMute && (btnMute.textContent = audioEnabled ? '🔊' : '🔇');
        // persist
        localStorage.setItem('fb_last_player', currentUser.name);
        localStorage.setItem('fb_selected_mode', String(diff));
        localStorage.setItem('fb_pref_sound', audioEnabled ? '1' : '0');
        saveUser(currentUser);
        closeMenu();
        startGame();
    });
}

// Leaderboard rendering in merged page
function renderLeaderboard() {
    if (!lbList) return;
    const keys = Object.keys(localStorage).filter(k => k.startsWith('fb_user_'));
    const users = keys.map(k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }).filter(Boolean);
    users.sort((a,b) => (b.best||0) - (a.best||0));
    const top = users.slice(0, 10);
    lbList.innerHTML = '';
    if (!top.length) { lbList.innerHTML = '<li>No scores yet. Be the first!</li>'; return; }
    for (const p of top) {
        const li = document.createElement('li');
        li.innerHTML = `<span>${p.name}</span><span>Best: ${p.best||0} • Coins: ${p.coins||0}</span>`;
        lbList.appendChild(li);
    }
}
openLbBtn?.addEventListener('click', () => { lbModal?.classList.add('show'); renderLeaderboard(); });
closeLbBtn?.addEventListener('click', () => { lbModal?.classList.remove('show'); });
lbModal?.addEventListener('click', (e) => { if (e.target === lbModal) lbModal.classList.remove('show'); });
document.getElementById('clear-lb')?.addEventListener('click', () => {
    // remove all fb_user_* entries
    const keys = Object.keys(localStorage).filter(k => k.startsWith('fb_user_'));
    keys.forEach(k => localStorage.removeItem(k));
    renderLeaderboard();
});
// removed tabs and reset button wiring

// Auto-open name modal on first load
window.addEventListener('load', () => {
    // If launched from the new menu, read name + mode
    const selectedMode = localStorage.getItem('fb_selected_mode');
    const last = localStorage.getItem('fb_last_player');
    if (selectedMode) {
        selectedDifficulty = selectedMode;
        if (selectedMode === 'low') { pipeGap = 200; pipeSpeed = 2.6; } else { pipeGap = 140; pipeSpeed = 3.8; }
    }
    const soundPref = localStorage.getItem('fb_pref_sound');
    if (soundPref !== null) audioEnabled = soundPref === '1';
    if (btnMute) btnMute.textContent = audioEnabled ? '🔊' : '🔇';
    if (last) {
        currentUser = loadUser(last);
        best = currentUser?.best || 0;
        userNameEl && (userNameEl.textContent = currentUser?.name || '');
        updateHud();
        openMenu();
    } else {
        openMenu();
    }
});

// Persist last player when user set
const origSaveUser = saveUser;
saveUser = function(user){
    localStorage.setItem('fb_last_player', user.name);
    origSaveUser(user);
};

// Handle missing bird image by substituting a simple circle
bird.addEventListener('error', () => {
	const fallback = document.createElement('div');
	fallback.style.width = '48px';
	fallback.style.height = '38px';
	fallback.style.borderRadius = '50%';
	fallback.style.background = 'radial-gradient(circle at 30% 35%, #ffe680, #ffb703 60%)';
	fallback.style.position = 'absolute';
	fallback.style.left = bird.style.left || '22vw';
	fallback.style.top = bird.style.top || '40vh';
	fallback.style.transform = 'translate(-50%, -50%)';
	fallback.style.filter = 'drop-shadow(0 6px 10px rgba(0,0,0,0.25))';
	bird.replaceWith(fallback);
});

// Initialize HUD
updateHud();
message.classList.remove('hidden');