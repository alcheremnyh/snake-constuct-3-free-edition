runOnStartup(async (runtime) => {
	const mapSize = { width: 40, height: 22 };
	const cellPx = 8;

	const map = Array.from({ length: mapSize.width }, () =>
		Array.from({ length: mapSize.height }, () => ({ block: 0, rotation: 0 }))
	);
	const cellsGrid = Array.from({ length: mapSize.width }, () =>
		Array.from({ length: mapSize.height }, () => null)
	);

	const DIRS = {
		up: { x: 0, y: -1, q: 0 },
		right: { x: 1, y: 0, q: 1 },
		down: { x: 0, y: 1, q: 2 },
		left: { x: -1, y: 0, q: 3 }
	};
	const quarterToRadians = (q) => q * (Math.PI / 2);
	const eq = (a, b) => a.x === b.x && a.y === b.y;
	const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
	const wrap = (p) => ({
		x: ((p.x % mapSize.width) + mapSize.width) % mapSize.width,
		y: ((p.y % mapSize.height) + mapSize.height) % mapSize.height
	});

	const diffToroidal = (a, b) => {
		let dx = a.x - b.x;
		let dy = a.y - b.y;
		if (dx > 1) dx -= mapSize.width;
		if (dx < -1) dx += mapSize.width;
		if (dy > 1) dy -= mapSize.height;
		if (dy < -1) dy += mapSize.height;
		return { x: Math.sign(dx), y: Math.sign(dy) };
	};
	const vecToQ = (v) => {
		if (v.x === 0 && v.y === -1) return 0;
		if (v.x === 1 && v.y === 0) return 1;
		if (v.x === 0 && v.y === 1) return 2;
		return 3;
	};
	const pairKey = (v1, v2) => {
		const a = vecToQ(v1);
		const b = vecToQ(v2);
		const s = [a, b].sort((x, y) => x - y);
		return `${s[0]}_${s[1]}`;
	};
  	const isOpposite = (a, b) => a.x + b.x === 0 && a.y + b.y === 0;

	let snake = [];
	let dir = DIRS.right;
	let pendingDir = null;
	let apple = null;
	let alive = false;
	let stepMs = 120;
	let accMs = 0;

	globalThis.Init = function () {
		for (let j = 0; j < mapSize.height; j++) {
		for (let i = 0; i < mapSize.width; i++) {
			const cell = runtime.objects.cells.createInstance(0, i * cellPx + 4, j * cellPx + 4);
			cell.instVars.xPos = i;
			cell.instVars.yPos = j;
			cellsGrid[i][j] = cell;
			cell.animationFrame = 0;
			cell.angle = 0;
		}
		}
		globalThis.StartGame();
	};

  	function clearMap() {
		for (let j = 0; j < mapSize.height; j++) {
			for (let i = 0; i < mapSize.width; i++) {
				map[i][j].block = 0;
				map[i][j].rotation = 0;
			}
		}
  	}

	function drawAll() {
		for (let j = 0; j < mapSize.height; j++) {
			for (let i = 0; i < mapSize.width; i++) {
				const cell = cellsGrid[i][j];
				const t = map[i][j];
				cell.animationFrame = t.block;
				cell.angle = quarterToRadians(t.rotation);
			}
		}
	}

	function placeApple() {
		const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
		const pool = [];
		for (let j = 0; j < mapSize.height; j++) {
			for (let i = 0; i < mapSize.width; i++) {
				if (!occupied.has(`${i},${j}`)) pool.push({ x: i, y: j });
			}
		}
		if (pool.length === 0) return;
		apple = pool[(Math.random() * pool.length) | 0];
	}

	function rebuildVisuals() {
		clearMap();

		if (apple) {
			map[apple.x][apple.y].block = 6;
			map[apple.x][apple.y].rotation = 0;
		}
		if (snake.length === 0) return;

		if (snake.length === 1) {
			const s = snake[0];
			map[s.x][s.y].block = 1;
			map[s.x][s.y].rotation = dir.q;
			return;
		}

		const head = snake[0];
		map[head.x][head.y].block = 2;
		map[head.x][head.y].rotation = dir.q;

		for (let i = 1; i < snake.length - 1; i++) {
			const prev = snake[i - 1];
			const cur = snake[i];
			const next = snake[i + 1];
			const v1 = diffToroidal(prev, cur);
			const v2 = diffToroidal(next, cur);
			const straight = (v1.x === -v2.x && v1.y === -v2.y);
			if (straight) {
				const q = v1.x !== 0 ? 1 : 0;
				map[cur.x][cur.y].block = 3;
				map[cur.x][cur.y].rotation = q;
			} else {
				const key = pairKey(v1, v2);
				let q = 0;
				if (key === "0_1") q = 3;
				else if (key === "1_2") q = 0;
				else if (key === "2_3") q = 1;
				else if (key === "0_3") q = 2;
				map[cur.x][cur.y].block = 4;
				map[cur.x][cur.y].rotation = q;
				console.log(key, q)
			}
		}

		const tail = snake[snake.length - 1];
		const beforeTail = snake[snake.length - 2];
		const tailDir = diffToroidal(beforeTail, tail);
		map[tail.x][tail.y].block = 5;
		map[tail.x][tail.y].rotation = vecToQ(tailDir);
	}

	function occupiedExceptTail(p) {
		for (let i = 0; i < snake.length - 1; i++) {
		if (snake[i].x === p.x && snake[i].y === p.y) return true;
		}
		return false;
	}

	function step() {
		if (!alive) return;

		if (pendingDir && !isOpposite(dir, pendingDir)) dir = pendingDir;
		pendingDir = null;

		const nextHead = wrap(add(snake[0], dir));
		if (occupiedExceptTail(nextHead)) {
		alive = false;
		return;
		}
		const eat = apple && eq(nextHead, apple);
		snake.unshift(nextHead);
		if (!eat) {
		snake.pop();
		} else {
		placeApple();
		}
		rebuildVisuals();
		drawAll();
	}

	function setDirByKey(k) {
		let want = null;
		if (k === "ArrowUp" || k === "w" || k === "W") want = DIRS.up;
		else if (k === "ArrowRight" || k === "d" || k === "D") want = DIRS.right;
		else if (k === "ArrowDown" || k === "s" || k === "S") want = DIRS.down;
		else if (k === "ArrowLeft" || k === "a" || k === "A") want = DIRS.left;
		if (!want) return;
		if (!pendingDir && !isOpposite(dir, want)) pendingDir = want;
	}

	globalThis.StartGame = function () {
		alive = true;
		dir = DIRS.right;
		pendingDir = null;
		const cx = (mapSize.width / 2) | 0;
		const cy = (mapSize.height / 2) | 0;
		snake = [{ x: cx, y: cy }];
		placeApple();
		rebuildVisuals();
		drawAll();
	};

	globalThis.ResetMap = function () {
		snake = [];
		apple = null;
		alive = false;
		clearMap();
		drawAll();
	};

  	document.addEventListener("keydown", (e) => setDirByKey(e.key));

	runtime.addEventListener("beforeprojectstart", () =>
    	OnBeforeProjectStart(runtime)
  	);

	function gameTick(dt) {
		if (!alive) return;
			accMs += dt * 1000;
			while (accMs >= stepMs) {
				accMs -= stepMs;
				step();
			}
	}

	document.addEventListener("keydown", (e) => {
	if (!alive && (e.key === "r" || e.key === "R" || e.key === "Enter" || e.key === " ")) {
		StartGame();
		return;
	}
	setDirByKey(e.key);
	});

  	runtime.addEventListener("tick", () => gameTick(runtime.dt));
});

async function OnBeforeProjectStart(runtime) {}
