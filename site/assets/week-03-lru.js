// 對照第 6.3 節的 Python 範例。每一步保留操作後的快照，方便往回比較。
(() => {
  const get = id => document.getElementById(id);
  const remove = ['node.prev.next = node.next', 'node.next.prev = node.prev'];
  const insert = ['node.next = self.head.next', 'node.prev = self.head',
    'self.head.next.prev = node', 'self.head.next = node'];
  const init = [
    'self.cap = capacity',
    'self.cache: dict[int, Node] = {}',
    'self.head = Node(0, 0)',
    'self.tail = Node(0, 0)',
    'self.head.next = self.tail',
    'self.tail.prev = self.head'
  ];
  const steps = [
    {
      op: '定義 Node', code: [
        'class Node:',
        '    def __init__(self, key, val):',
        '        self.key = key',
        '        self.val = val',
        '        self.prev = None',
        '        self.next = None'
      ],
      note: 'Node 是一個節點的設計圖。key 和 val 保存鍵和值，prev 和 next 指向前後節點。定義類別時還沒有建立任何節點。'
    },
    {
      op: '定義 LRUCache', code: [
        'class LRUCache:',
        '    def __init__(self, capacity):',
        '        if capacity < 1:',
        '            raise ValueError("容量必須大於零")',
        '        self.cap = capacity',
        '        ...'
      ],
      note: 'LRUCache 管理整份快取。__init__ 是初始化方法，self 代表正在初始化的物件，capacity 是最多能存幾筆。這段程式碼要等建立物件時才會執行。'
    },
    {
      op: '建立快取物件', code: ['cache = LRUCache(2)', '# 進入 __init__，通過檢查後', 'self.cap = capacity'], line: [0, 2],
      note: '呼叫 LRUCache(2) 後進入 __init__。數字 2 傳給 capacity，通過容量檢查後存入 self.cap。此時還沒建立雜湊表或串列。'
    },
    {
      op: '建立雜湊表', code: init, line: 1, keys: [],
      note: 'Python 的字典（dict）在這裡用作雜湊表。整數鍵會對應到 Node 物件。空字典 {} 表示現在還沒有任何快取資料。'
    },
    {
      op: '建立頭尾節點', code: init, line: [2, 3], keys: [], order: [], links: 0,
      note: '呼叫兩次 Node(0, 0)，建立兩個獨立的輔助節點（Sentinel nodes）。兩個 0 只是占位值。這兩個節點沒有登記到字典，也不占用兩格容量。'
    },
    {
      op: '從頭連到尾', code: init, line: 4, keys: [], order: [], links: 1,
      note: '把 head.next 指向 tail，現在可以從左往右走。tail.prev 仍是 None，還不能從右往左走。'
    },
    {
      op: '從尾連回頭', code: init, line: 5, keys: [], order: [],
      note: '把 tail.prev 指回 head，空的雙向鏈結串列就完成了。__init__ 結束後，變數 cache 指向這個物件。下一步才會寫入第一筆資料。'
    },
    {
      op: '第一次寫入', code: ['cache.put(1, 10)'],
      keys: [1], order: [1], focus: 1,
      note: '建立鍵 1、值 10 的節點，將它登記到雜湊表，再接到 head 和 tail 之間。還能放一筆。'
    },
    {
      op: '第二次寫入', code: ['cache.put(2, 20)'],
      keys: [1, 2], order: [2, 1], focus: 2,
      note: '第二筆寫入後，快取剛好滿了。節點上方是鍵，下方是值。鍵 2 最晚寫入，所以排在 head 旁邊。'
    },
    {
      op: 'get(1)', code: ['node = self.cache[key]', 'self._move_to_front(node)', 'return node.val'], line: 0,
      keys: [1, 2], order: [2, 1], focus: 1,
      note: '雜湊表直接找到鍵 1 對應的節點，值是 10。此時串列還沒改變。接著進入 _move_to_front。'
    },
    {
      op: '_remove(節點 1)', code: remove,
      keys: [1, 2], order: [2], focus: 1,
      note: '把節點 2 的 next 改成 tail，再把 tail 的 prev 改成節點 2。節點 1 暫時離開串列，但雜湊表仍然指向它。'
    },
    {
      op: '_insert_front(節點 1)', code: insert,
      keys: [1, 2], order: [1, 2], focus: 1,
      note: '先讓節點 1 指向節點 2 和 head，再讓兩邊都指回節點 1。get(1) 回傳 10，現在最久沒用的是鍵 2。'
    },
    {
      op: 'put(3, 30)', code: ['if len(self.cache) == self.cap:', '    lru = self.tail.prev', '    self._remove(lru)', '    del self.cache[lru.key]'], line: 1,
      keys: [1, 2], order: [1, 2], focus: 2,
      note: '鍵 3 還不存在，兩格都滿了。沿著 tail.prev 直接找到最久沒用的節點 2，不需要走訪整條串列。'
    },
    {
      op: '_remove(節點 2)', code: remove,
      keys: [1, 2], order: [1], focus: 2,
      note: '節點 1 和 tail 直接相連。此時雜湊表仍能找到節點 2，淘汰操作還沒完成。'
    },
    {
      op: '刪除鍵 2', code: ['self._remove(lru)', 'del self.cache[lru.key]'], line: 1,
      keys: [1], order: [1],
      note: '從雜湊表刪掉鍵 2。這和剛才移動節點 1 不同，鍵 2 已經無法透過雜湊表找到。'
    },
    {
      op: '建立節點 3', code: ['node = Node(key, value)', 'self.cache[key] = node'],
      keys: [1, 3], order: [1], focus: 3,
      note: '建立鍵為 3、值為 30 的節點。先把它登記到雜湊表，下一步才接到串列裡。'
    },
    {
      op: '_insert_front(節點 3)', code: insert,
      keys: [1, 3], order: [3, 1], focus: 3,
      note: '把節點 3 接到 head 和節點 1 之間。寫入完成，雜湊表和串列都包含鍵 1 和 3。'
    },
    {
      op: 'get(2)', code: ['if key not in self.cache:', '    return -1'],
      keys: [1, 3], order: [3, 1],
      note: '雜湊表裡已經沒有鍵 2，因此回傳 -1（未命中）。串列順序不變。'
    }
  ];

  const diagram = get('trace-nodes');
  function svg(parent, tag, attrs, text) {
    const element = document.createElementNS(diagram.namespaceURI, tag);
    for (const [attr, value] of Object.entries(attrs)) element.setAttribute(attr, value);
    if (text) element.textContent = text;
    parent.append(element);
    return element;
  }

  function drawList({order, focus, links = 2}) {
    diagram.replaceChildren();
    if (!order) {
      get('trace-desc').textContent = '尚未建立串列';
      svg(diagram, 'text', {class:'dg-text', x:170, y:46}, '尚未建立串列');
      return;
    }
    const nodes = ['head', ...order, 'tail'];
    get('trace-desc').textContent = nodes.join(['（尚未連接）', ' → ', ' ↔ '][links]);
    const spacing = 276 / (nodes.length - 1);
    nodes.forEach((key, index) => {
      const x = 32 + index * spacing;
      if (index) {
        const left = x - spacing + 28;
        const right = x - 28;
        if (links >= 1) svg(diagram, 'path', {class:'dg-edge', d:'M' + left + ' 44H' + right, 'marker-end':'url(#trace-arrow)'});
        if (links === 2) svg(diagram, 'path', {class:'dg-edge', d:'M' + right + ' 60H' + left, 'marker-end':'url(#trace-arrow)'});
      }
      const group = svg(diagram, 'g', {class:key === focus ? 'dg-node hl' : 'dg-node', 'data-k':key});
      svg(group, 'rect', {class:'dg-box', x:x-26, y:27, width:52, height:50, rx:8});
      const data = typeof key === 'number';
      svg(group, 'text', {class:'dg-text', x, y:data ? 42 : 52}, data ? '鍵 ' + key : key);
      if (data) {
        svg(group, 'text', {class:'dg-sub', x, y:62}, '值 ' + key * 10);
        svg(group, 'text', {class:'dg-sub', x, y:13}, order.length === 1 ? '唯一節點' : index === 1 ? 'MRU' : 'LRU');
      }
    });
  }

  let index = 0;
  function render() {
    const step = steps[index];
    get('trace-operation').textContent = (index + 1) + ' / ' + steps.length + '　' + step.op;
    get('trace-prev').disabled = index === 0;
    get('trace-next').textContent = index === steps.length - 1 ? '重新開始' : '下一步';
    get('trace-code').replaceChildren(...step.code.map((text, i) => {
      const line = document.createElement('code');
      line.textContent = text;
      if (step.line === undefined || [step.line].flat().includes(i)) line.className = 'current';
      return line;
    }));
    get('trace-map').replaceChildren(...(step.keys || []).map(key => {
      const item = document.createElement('code');
      item.textContent = key + ' → 節點 ' + key + (step.order.includes(key) ? '' : '（未連接）');
      if (key === step.focus) item.className = 'selected';
      return item;
    }));
    if (!step.keys) get('trace-map').textContent = '尚未建立雜湊表';
    else if (!step.keys.length) get('trace-map').textContent = 'self.cache = {}（空的雜湊表）';
    drawList(step);
    get('trace-note').textContent = step.note;
  }
  get('trace-prev').onclick = () => { index--; render(); };
  get('trace-next').onclick = () => { index = (index + 1) % steps.length; render(); };
  render();
})();
