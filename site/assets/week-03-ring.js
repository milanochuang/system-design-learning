// 沿用參考範例的節點識別碼、測試鍵與 FNV-1a，畫面以 A 到 F 代表各台伺服器。
(() => {
  const ids = ['nairobi', 'london', 'lagos', 'ny', 'tokyo', 'mumbai'];
  const colors = ['blue', 'orange', 'green', 'purple', 'red', 'indigo'];
  const defaults = ['product:101', 'session:abc', 'user:1001', 'user:2091', 'cart:user1001', 'product:204', 'session:def'];
  const letters = 'ABCDEF';
  const get = id => document.getElementById(id);
  const art = get('ring-art');
  const virtual = get('ring-virtual');
  const input = get('ring-form').querySelector('input');
  let keys, selected, count, points, previous;

  function hash(value) {
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function buildPoints() {
    points = [];
    for (let node = 0; node < count; node++) {
      for (let slot = 0; slot < (virtual.checked ? 8 : 1); slot++) {
        const id = slot ? slot + ':' + ids[node] : ids[node];
        points.push({node, pos: hash(id)});
      }
    }
    points.sort((a,b) => a.pos - b.pos);
  }

  function owner(key) {
    const pos = hash(key);
    return points.find(point => point.pos >= pos) || points[0];
  }

  function changeNodes(next) {
    previous = { count, shares: ringShares(), owners: new Map(keys.map(key => [key, owner(key).node])) };
    count = next;
    buildPoints();
    render();
  }

  const size = 2 ** 32;
  const color = node => 'var(--' + colors[node] + ')';
  function xy(pos, radius) {
    const angle = pos / size * 2 * Math.PI;
    return [170 + radius * Math.sin(angle), 170 - radius * Math.cos(angle)];
  }
  function shape(tag, attributes, text) {
    const element = document.createElementNS(art.namespaceURI, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text) element.textContent = text;
    art.append(element);
  }
  function arc(from, to, radius, stroke, width, arrow = false) {
    if (to <= from) to += size;
    const large = to - from > size / 2 ? 1 : 0;
    const d = 'M' + xy(from, radius) + ' A' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + xy(to, radius);
    shape('path', {d, fill:'none', stroke, 'stroke-width':width, 'marker-end':arrow ? 'url(#ring-arrow)' : 'none'});
  }

  function drawRing(target) {
    art.replaceChildren();
    // 每段弧由順時針方向的終點負責。單一位置用完整圓，避免 SVG 起點與終點重合。
    points.forEach(({pos, node}, i) => {
      const prev = points[(i + points.length - 1) % points.length];
      if (points.length === 1) shape('circle', {cx:170, cy:170, r:120, fill:'none', stroke:color(node), 'stroke-width':7});
      else arc(prev.pos, pos, 120, color(node), 7);
      const [x1,y1] = xy(pos, 124);
      const [x2,y2] = xy(pos, 131);
      shape('line', {x1, y1, x2, y2, stroke:color(node), 'stroke-width':2});
    });
    ids.slice(0,count).forEach((id, node) => {
      const [cx, cy] = xy(hash(id), 148);
      shape('circle', {cx, cy, r:15, fill:'var(--card)', stroke:color(node), 'stroke-width':node === target.node ? 4 : 2});
      shape('text', {x:cx, y:cy, class:'dg-text'}, letters[node]);
    });
    for (const key of keys) {
      if (key === selected) continue;
      const [cx, cy] = xy(hash(key), 108);
      shape('circle', {cx, cy, r:4, fill:color(owner(key).node), 'data-key':key});
    }
    const start = hash(selected);
    const [cx, cy] = xy(start, 108);
    shape('path', {d:'M0 -8L8 0L0 8L-8 0Z', transform:'translate(' + cx + ' ' + cy + ')', fill:color(target.node), stroke:'var(--text)', 'stroke-width':1.5, 'data-key':selected});
    if (target.pos !== start) arc(start, target.pos, 94, 'var(--text)', 3, true);
    shape('line', {x1:xy(target.pos,94)[0], y1:xy(target.pos,94)[1],
      x2:xy(target.pos,130)[0], y2:xy(target.pos,130)[1], stroke:color(target.node), 'stroke-width':2});
    const [tx, ty] = xy(target.pos, 120);
    shape('circle', {cx:tx, cy:ty, r:5, fill:color(target.node), stroke:'var(--text)', 'stroke-width':1.5});
    shape('text', {x:170, y:145, class:'dg-sub'}, virtual.checked ? '虛擬節點' : '順時針查找');
    shape('text', {x:170, y:169, class:'dg-text'}, '伺服器 ' + letters[target.node]);
    shape('text', {x:170, y:193, class:'dg-sub'}, count + ' 台 · ' + points.length + ' 個位置');
  }

  // 每個位置負責前一個位置到自己的區間，同一台的虛擬節點要加總。
  function ringShares() {
    const shares = Array(count).fill(0);
    points.forEach(({pos, node}, i) => {
      const start = i ? points[i - 1].pos : points[points.length - 1].pos - size;
      shares[node] += (pos - start) / size;
    });
    return shares;
  }

  const percent = fraction => (fraction * 100).toFixed(1) + '%';

  function showDistribution(totals, moved, modulo) {
    const shares = ringShares();
    const before = previous ? Array(previous.count).fill(0) : [];
    if (previous) previous.owners.forEach(node => before[node]++);
    const rows = get('ring-counts');
    rows.replaceChildren();
    const summary = get('ring-comparison');
    summary.hidden = !previous;
    get('ring-distribution').textContent = previous ? '各台負責的資料分布（變更前 → 變更後）' : '各台負責的資料分布';

    function cell(row, value) {
      const element = document.createElement('span');
      element.textContent = value;
      row.append(element);
      return element;
    }
    function distribution(label, values) {
      const row = document.createElement('div');
      row.className = 'ring-band';
      cell(row, label);
      const bar = document.createElement('div');
      bar.setAttribute('aria-hidden', 'true');
      values.forEach((fraction, i) => {
        const part = cell(bar, fraction >= 0.1 ? letters[i] : '');
        part.style.width = fraction * 100 + '%';
        part.style.background = color(i);
        part.title = letters[i] + ' · ' + percent(fraction);
      });
      row.append(bar);
      rows.append(row);
    }
    if (previous) distribution('變更前', previous.shares);
    distribution(previous ? '變更後' : '目前', shares);
    const header = document.createElement('div');
    header.className = 'ring-row';
    for (const label of ['節點', '範例鍵數', '雜湊環占比']) cell(header, label);
    rows.append(header);
    for (let i = 0; i < Math.max(before.length, count); i++) {
      const row = document.createElement('div');
      row.className = 'ring-row';
      const badge = cell(row, letters[i]);
      badge.style.borderColor = color(i);
      const compare = (oldValue, value) => previous ? oldValue + ' → ' + value : value;
      cell(row, compare(before[i] ?? 0, totals[i] ?? 0));
      cell(row, compare(percent(previous?.shares[i] ?? 0), percent(shares[i] ?? 0)));
      rows.append(row);
    }
    if (!previous) return;
    // 每次只增減一台，因此改變歸屬的區間正好是該台新增或交出的全部區間。
    const added = count > previous.count;
    const changed = Math.max(count, previous.count) - 1;
    const affected = (added ? shares : previous.shares)[changed];
    get('ring-transition').textContent = (added ? '新增 ' : '移除 ') + letters[changed] +
      '（' + previous.count + ' 台 → ' + count + ' 台）';
    get('ring-area').textContent = percent(affected);
    const format = n => percent(n / keys.length) + '（' + n + '/' + keys.length + '）';
    get('ring-changes').textContent = format(moved);
    get('mod-changes').textContent = format(modulo);
  }

  function render() {
    const target = owner(selected);
    drawRing(target);
    get('ring-add').disabled = count === ids.length;
    get('ring-remove').disabled = count === 1;
    get('ring-add').textContent = count === ids.length ? '已達上限' : '＋ 加入 ' + letters[count];
    get('ring-remove').textContent = '− 移除 ' + letters[count-1];
    const status = selected + ' → ' + letters[target.node] + '。' +
      (target.pos < hash(selected) ? '越過十二點後繼續順時針查找。' : '順時針遇到的第一個位置由 ' + letters[target.node] + ' 負責。');
    get('ring-status').textContent = status;
    get('ring-description').textContent = status;
    const totals = Array(count).fill(0);
    const changes = [];
    let modulo = 0;
    const buttons = keys.map(key => {
      const node = owner(key).node;
      totals[node]++;
      const before = previous?.owners.get(key);
      const moved = before !== undefined && before !== node;
      if (moved) changes.push(key + '：' + letters[before] + ' → ' + letters[node]);
      if (before !== undefined && hash(key) % previous.count !== hash(key) % count) modulo++;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.style.setProperty('--owner', color(node));
      button.setAttribute('aria-pressed', String(key === selected));
      button.textContent = key + ' → ' + letters[node] + (moved ? ' ＊' : '');
      button.onclick = () => {
        selected = key;
        render();
        get('ring-keys').children[keys.indexOf(key)].focus({preventScroll:true});
      };
      return button;
    });
    get('ring-keys').replaceChildren(...buttons);
    showDistribution(totals, changes.length, modulo);
    const empty = totals.flatMap((n, i) => n === 0 ? [letters[i]] : []);
    get('ring-empty').textContent = empty.length
      ? empty.join('、') + ' 有負責的區間，但目前這 ' + keys.length + ' 個鍵都沒落在那些區間，所以鍵數是 0。'
      : '';
    get('ring-delta').textContent = previous
      ? (changes.length ? '＊ 改變歸屬的鍵：' + changes.join('、') : '這批範例鍵都在變動區間之外，所以沒有鍵改變歸屬。')
      : '加入或移除一台伺服器，比較同一批鍵在兩種分配方式下的變化。';
  }

  function reset() {
    count = 3;
    keys = [...defaults];
    selected = keys[1];
    previous = null;
    virtual.checked = false;
    input.value = '';
    buildPoints();
    render();
  }
  get('ring-reset').onclick = reset;
  get('ring-add').onclick = () => changeNodes(count + 1);
  get('ring-remove').onclick = () => changeNodes(count - 1);
  virtual.onchange = () => { previous = null; buildPoints(); render(); };
  get('ring-form').onsubmit = event => {
    event.preventDefault();
    const key = input.value.trim();
    if (!key) return;
    if (!keys.includes(key)) {
      keys.push(key);
      previous = null;
    }
    selected = key;
    input.value = '';
    render();
  };
  reset();
})();
