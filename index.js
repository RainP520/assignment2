// 网络冒险游戏：迷雾森林 · 水晶冒险
// 运行方式：在 index.html 中用 <script type="module" src="index.js"></script> 引入
// 测试方式：从本文件导入需要的类/函数

// ---------- 伪随机数生成器 ----------
// 同一个 seed 总是得到同一串数字
export function* pseudoRandom(seed = 1) {
  let state = seed >>> 0;
  while (true) {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    yield ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

// 取生成器产生的下一个整数，范围 [min, max]
export function nextInt(generator, min, max) {
  return Math.floor(generator.next().value * (max - min + 1)) + min;
}

// 从数组里随机挑一个元素
export function pick(generator, list) {
  return list[nextInt(generator, 0, list.length - 1)];
}

// ---------- 物品 ----------
// 物品：有名字、描述，以及一组可执行的动作
export class Item {
  constructor({
    name,
    description,
    actions = {},
    consumable = false,
    type = 'item',
    icon = 'assets/item.png',
  }) {
    this.name = name;
    this.description = description;
    this.actions = actions;
    this.consumable = consumable;
    this.type = type;
    this.icon = icon;
  }

  // 执行指定名称的动作，动作不存在时返回 false
  use(actionName, player, game) {
    const action = this.actions[actionName];
    if (typeof action !== 'function') {
      return false;
    }
    action(player, game);
    return true;
  }
}

// ---------- 危险 ----------
// 危险：玩家到达所在位置时触发
export class Danger {
  constructor({
    name,
    description,
    effect,
    once = true,
    icon = 'assets/danger.png',
  }) {
    this.name = name;
    this.description = description;
    this.effect = effect;
    this.once = once;
    this.icon = icon;
    this.triggered = false;
  }

  // 触发危险；如果已经触发过且只触发一次，就返回 false
  trigger(player, game) {
    if (this.once && this.triggered) {
      return false;
    }
    this.triggered = true;
    game.log(this.description, 'danger');
    this.effect(player, game);
    return true;
  }
}

// ---------- 地点 ----------
// 地点：游戏地图上的一个格子
export class Location {
  constructor({
    x,
    y,
    type = 'meadow',
    description = '',
    items = [],
    dangers = [],
  } = {}) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.description = description;
    this.items = items;
    this.dangers = dangers;
    this.visited = false;
  }

  // 用生成器遍历地点里的东西：先物品，后危险
  *[Symbol.iterator]() {
    yield* this.items;
    yield* this.dangers;
  }

  addItem(item) {
    this.items.push(item);
  }

  removeItem(item) {
    const index = this.items.indexOf(item);
    if (index === -1) {
      return false;
    }
    this.items.splice(index, 1);
    return true;
  }

  hasItem(name) {
    return this.items.some((item) => item.name === name);
  }
}

// ---------- 玩家 ----------
// 玩家：位置、生命值、背包
export class Player {
  constructor({
    name = '冒险者',
    x = 0,
    y = 0,
    health = 10,
    maxHealth = 10,
  } = {}) {
    this.name = name;
    this.x = x;
    this.y = y;
    this.health = health;
    this.maxHealth = maxHealth;
    this.inventory = [];
    this.steps = 0;
  }

  get isAlive() {
    return this.health > 0;
  }

  get position() {
    return { x: this.x, y: this.y };
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
    this.steps += 1;
    return this.position;
  }

  takeDamage(amount) {
    this.health = Math.max(0, this.health - amount);
    return this.health;
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
    return this.health;
  }

  addItem(item) {
    this.inventory.push(item);
  }

  removeItem(item) {
    const index = this.inventory.indexOf(item);
    if (index === -1) {
      return false;
    }
    this.inventory.splice(index, 1);
    return true;
  }

  hasItem(name) {
    return this.inventory.some((item) => item.name === name);
  }
}

// ---------- 游戏世界 ----------
export const TILE_TYPES = ['forest', 'meadow', 'cave', 'swamp', 'water'];

const DESCRIPTIONS = {
  forest: '一片安静的森林，树叶沙沙作响。',
  meadow: '开阔的草地，风吹过草丛。',
  cave: '阴冷的洞穴，深处传来滴水声。',
  swamp: '泥泞的沼泽，脚下冒着气泡。',
  water: '一片湖水，水面泛着微光。',
  portal: '古老的水晶传送门在面前缓缓旋转。',
};

function createCrystal() {
  return new Item({
    name: '水晶',
    description: '一颗发着微光的魔法水晶。',
    type: 'crystal',
    icon: 'assets/crystal.png',
  });
}

function createPotion() {
  return new Item({
    name: '治疗药水',
    description: '喝下后恢复 4 点生命。',
    type: 'potion',
    consumable: true,
    icon: 'assets/potion.png',
    actions: {
      use: (player, game) => {
        player.heal(4);
        game.log(`你喝下治疗药水，生命恢复到 ${player.health}。`, 'item');
      },
    },
  });
}

function createCompass() {
  return new Item({
    name: '指南针',
    description: '可以指出传送门的方向。',
    type: 'compass',
    icon: 'assets/compass.png',
    actions: {
      use: (player, game) => {
        const portal = game.world.getPortal();
        game.log(`指南针指向 (${portal.x}, ${portal.y})。`, 'info');
      },
    },
  });
}

function createWolf() {
  return new Danger({
    name: '野狼',
    description: '一只野狼从树后扑了出来！',
    icon: 'assets/wolf.png',
    effect: (player, game) => {
      player.takeDamage(3);
      game.log('你被野狼咬伤，失去 3 点生命。', 'danger');
    },
  });
}

function createTrap() {
  return new Danger({
    name: '陷阱',
    description: '你踩到了一个隐蔽的捕兽夹！',
    icon: 'assets/trap.png',
    effect: (player, game) => {
      player.takeDamage(2);
      game.log('你被陷阱夹伤，失去 2 点生命。', 'danger');
    },
  });
}

export class World {
  constructor({ width = 6, height = 6, seed = 1 } = {}) {
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.portal = null;
    this.locations = this.generateMap();
  }

  // 用伪随机生成器生成二维的地点数组
  generateMap() {
    const rng = pseudoRandom(this.seed);
    const map = [];

    for (let y = 0; y < this.height; y += 1) {
      const row = [];
      for (let x = 0; x < this.width; x += 1) {
        const type = pick(rng, TILE_TYPES);
        row.push(new Location({
          x,
          y,
          type,
          description: DESCRIPTIONS[type],
        }));
      }
      map.push(row);
    }

    const start = map[0][0];
    start.type = 'meadow';
    start.description = '冒险从这里开始。';

    const portal = map[this.height - 1][this.width - 1];
    portal.type = 'portal';
    portal.description = DESCRIPTIONS.portal;
    this.portal = portal;

    this.placeObjects(map, rng);
    return map;
  }

  // 把水晶、药水、指南针和危险放到随机的空格子上
  placeObjects(map, rng) {
    const candidates = [];
    for (const row of map) {
      for (const location of row) {
        const isStart = location.x === 0 && location.y === 0;
        const isPortal = location === this.portal;
        if (!isStart && !isPortal) {
          candidates.push(location);
        }
      }
    }

    const takeLocation = () => {
      if (candidates.length === 0) {
        return null;
      }
      const index = nextInt(rng, 0, candidates.length - 1);
      return candidates.splice(index, 1)[0];
    };

    const itemFactories = [
      createCrystal,
      createCrystal,
      createCrystal,
      createPotion,
      createCompass,
    ];

    for (const makeItem of itemFactories) {
      const location = takeLocation();
      if (location) {
        location.addItem(makeItem());
      }
    }

    for (const makeDanger of [createWolf, createTrap]) {
      const location = takeLocation();
      if (location) {
        location.dangers.push(makeDanger());
      }
    }
  }

  getLocation(x, y) {
    if (y < 0 || y >= this.height || x < 0 || x >= this.width) {
      return null;
    }
    return this.locations[y][x];
  }

  getStart() {
    return this.locations[0][0];
  }

  getPortal() {
    return this.portal;
  }

  // 行优先遍历所有地点
  *locationsInOrder() {
    for (const row of this.locations) {
      yield* row;
    }
  }

  [Symbol.iterator]() {
    return this.locationsInOrder();
  }
}

// ---------- 游戏主类 ----------
export const GAME_STATES = {
  WELCOME: 'welcome',
  PLAYING: 'playing',
  WON: 'won',
  LOST: 'lost',
};

export const GOAL = '收集 3 颗水晶，然后到达右下角的传送门。';

export class Game {
  constructor({ seed = 1, width = 6, height = 6, onChange = () => {} } = {}) {
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.onChange = onChange;
    this.world = new World({ width, height, seed });
    this.player = new Player({ x: 0, y: 0 });
    this.state = GAME_STATES.WELCOME;
    this.messages = [];
  }

  get currentLocation() {
    return this.world.getLocation(this.player.x, this.player.y);
  }

  get crystalCount() {
    return this.player.inventory.filter((item) => item.type === 'crystal').length;
  }

  log(message, type = 'info') {
    this.messages.push({ message, type });
    if (this.messages.length > 8) {
      this.messages.shift();
    }
  }

  emit() {
    this.onChange(this);
  }

  start() {
    if (this.state !== GAME_STATES.WELCOME) {
      return false;
    }
    this.state = GAME_STATES.PLAYING;
    this.log(GOAL, 'goal');
    this.log('冒险开始了！用方向键或 WASD 移动。', 'system');
    this.enterLocation(this.currentLocation, true);
    this.emit();
    return true;
  }

  restart(seed = Math.floor(Math.random() * 1000000)) {
    this.seed = seed;
    this.world = new World({ width: this.width, height: this.height, seed });
    this.player = new Player({ x: 0, y: 0 });
    this.state = GAME_STATES.WELCOME;
    this.messages = [];
    this.emit();
  }

  move(dx, dy) {
    if (this.state !== GAME_STATES.PLAYING) {
      return false;
    }
    const target = this.world.getLocation(this.player.x + dx, this.player.y + dy);
    if (!target) {
      this.log('那边走不通。', 'warn');
      this.emit();
      return false;
    }
    this.player.move(dx, dy);
    this.enterLocation(target, false);
    this.checkEnd();
    this.emit();
    return true;
  }

  enterLocation(location, isStart) {
    location.visited = true;
    this.log(location.description, 'info');
    if (isStart) {
      return;
    }
    for (const danger of location.dangers) {
      const triggered = danger.trigger(this.player, this);
      if (triggered && !this.player.isAlive) {
        break;
      }
    }
  }

  pickUp() {
    if (this.state !== GAME_STATES.PLAYING) {
      return false;
    }
    const location = this.currentLocation;
    const item = location.items[0];
    if (!item) {
      this.log('这里没有可以拾取的东西。', 'warn');
      this.emit();
      return false;
    }
    location.removeItem(item);
    this.player.addItem(item);
    this.log(`你拾取了「${item.name}」。${item.description}`, 'item');
    this.checkEnd();
    this.emit();
    return true;
  }

  useItem(index) {
    if (this.state !== GAME_STATES.PLAYING) {
      return false;
    }
    const item = this.player.inventory[index];
    if (!item) {
      this.log('这个物品格是空的。', 'warn');
      this.emit();
      return false;
    }
    const actionName = Object.keys(item.actions)[0];
    if (!actionName) {
      this.log(`「${item.name}」没有可以使用的动作。`, 'warn');
      this.emit();
      return false;
    }
    item.use(actionName, this.player, this);
    this.log(`你使用了「${item.name}」。`, 'item');
    if (item.consumable) {
      this.player.removeItem(item);
    }
    this.checkEnd();
    this.emit();
    return true;
  }

  checkEnd() {
    if (this.state !== GAME_STATES.PLAYING) {
      return this.state;
    }
    if (!this.player.isAlive) {
      return this.end(false);
    }
    if (this.crystalCount >= 3 && this.currentLocation.type === 'portal') {
      return this.end(true);
    }
    return this.state;
  }

  end(won) {
    this.state = won ? GAME_STATES.WON : GAME_STATES.LOST;
    this.log(
      won ? '你带着水晶穿过了传送门，冒险成功！' : '你的生命耗尽了，冒险失败……',
      won ? 'win' : 'lose',
    );
    this.emit();
    return this.state;
  }
}

// ---------- DOM 渲染 ----------
function createElement(doc, tag, className = '', text = '') {
  const element = doc.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text) {
    element.textContent = text;
  }
  return element;
}

// 生成单个格子的 DOM 节点：地皮 + 物品/危险/玩家标记
export function createTile(doc, location, player) {
  const classes = ['tile', `tile-${location.type}`];
  if (location.visited) {
    classes.push('visited');
  }

  const isPlayer = player.x === location.x && player.y === location.y;
  if (isPlayer) {
    classes.push('player-here');
  }

  const tile = createElement(doc, 'div', classes.join(' '));
  tile.dataset.x = String(location.x);
  tile.dataset.y = String(location.y);

  const item = location.items[0];
  if (item) {
    const itemMarker = createElement(doc, 'img', 'marker item-marker');
    itemMarker.src = item.icon;
    itemMarker.alt = item.name;
    tile.appendChild(itemMarker);
  }

  const activeDanger = location.dangers.find(
    (danger) => !(danger.once && danger.triggered),
  );
  if (activeDanger) {
    const dangerMarker = createElement(doc, 'img', 'marker danger-marker');
    dangerMarker.src = activeDanger.icon;
    dangerMarker.alt = activeDanger.name;
    tile.appendChild(dangerMarker);
  }

  if (isPlayer) {
    const playerMarker = createElement(doc, 'img', 'marker player-marker');
    playerMarker.src = 'assets/player.png';
    playerMarker.alt = '玩家';
    tile.appendChild(playerMarker);
  }

  return tile;
}

// 重新渲染整个地图
export function renderWorld(game, container, doc = document) {
  const tiles = [...game.world].map((location) =>
    createTile(doc, location, game.player));
  container.replaceChildren(...tiles);
}

// 更新 HUD、背包、消息和胜负遮罩
export function renderGame(game, refs, doc = document) {
  renderWorld(game, refs.worldMap, doc);

  refs.health.textContent = `生命 ${game.player.health} / ${game.player.maxHealth}`;
  refs.crystals.textContent = `水晶 ${game.crystalCount} / 3`;

  const inventoryNodes = game.player.inventory.map((item, index) =>
    createElement(doc, 'li', 'inventory-item', `${index + 1}. ${item.name}`));
  refs.inventory.replaceChildren(...inventoryNodes);

  const messageNodes = game.messages.map((entry) =>
    createElement(doc, 'p', `message message-${entry.type}`, entry.message));
  refs.messages.replaceChildren(...messageNodes);

  let overlayClass = 'overlay hidden';
  let overlayText = '';
  if (game.state === GAME_STATES.WON) {
    overlayClass = 'overlay win';
    overlayText = '你赢了！收集齐水晶并穿过了传送门。';
  }
  if (game.state === GAME_STATES.LOST) {
    overlayClass = 'overlay lose';
    overlayText = '你倒下了……生命值耗尽。';
  }
  refs.overlay.className = overlayClass;
  refs.overlayText.textContent = overlayText;
}

// ---------- 键盘输入 ----------
// 键盘按键与移动方向的对应关系
export const MOVES = {
  ArrowUp: [0, -1],
  w: [0, -1],
  W: [0, -1],
  ArrowDown: [0, 1],
  s: [0, 1],
  S: [0, 1],
  ArrowLeft: [-1, 0],
  a: [-1, 0],
  A: [-1, 0],
  ArrowRight: [1, 0],
  d: [1, 0],
  D: [1, 0],
};

// 把一次按键转成游戏操作，处理了返回 true
export function handleKey(game, key) {
  const move = MOVES[key];
  if (move) {
    game.move(move[0], move[1]);
    return true;
  }
  if (key === 'e' || key === 'E') {
    game.pickUp();
    return true;
  }
  if (/^[1-9]$/.test(key)) {
    game.useItem(Number(key) - 1);
    return true;
  }
  return false;
}

// 绑定 keydown 事件，返回取消绑定的函数
export function bindKeyboard(game, target = window) {
  const listener = (event) => {
    if (handleKey(game, event.key)) {
      event.preventDefault();
    }
  };
  target.addEventListener('keydown', listener);
  return () => target.removeEventListener('keydown', listener);
}

// ---------- 全屏切换 ----------
// 在窗口模式和全屏模式之间切换
export function toggleFullscreen(doc = document) {
  if (doc.fullscreenElement) {
    return doc.exitFullscreen();
  }
  return doc.documentElement.requestFullscreen();
}

// ---------- 浏览器入口 ----------
export function initGame(doc = document) {
  const refs = {
    welcomeScreen: doc.getElementById('welcome-screen'),
    gameScreen: doc.getElementById('game-screen'),
    startButton: doc.getElementById('start-button'),
    fullscreenButton: doc.getElementById('fullscreen-button'),
    restartButton: doc.getElementById('restart-button'),
    worldMap: doc.getElementById('world-map'),
    health: doc.getElementById('health'),
    crystals: doc.getElementById('crystals'),
    inventory: doc.getElementById('inventory'),
    messages: doc.getElementById('messages'),
    overlay: doc.getElementById('overlay'),
    overlayText: doc.getElementById('overlay-text'),
  };

  if (!refs.startButton || !refs.worldMap) {
    return null;
  }

  const game = new Game({
    seed: Date.now() % 1000000,
    onChange: () => renderGame(game, refs, doc),
  });

  refs.startButton.addEventListener('click', () => {
    refs.welcomeScreen.classList.add('hidden');
    refs.gameScreen.classList.remove('hidden');
    game.start();
  });

  refs.fullscreenButton.addEventListener('click', () => {
    toggleFullscreen(doc);
  });

  refs.restartButton.addEventListener('click', () => {
    game.restart();
    game.start();
  });

  bindKeyboard(game);
  return game;
}

// 只有浏览器环境才启动，Node 中测试导入时不会执行
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initGame(document));
  } else {
    initGame(document);
  }
}
