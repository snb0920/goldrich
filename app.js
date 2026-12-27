'use strict';
// Common helpers
const KEY = 'goldrich-analyzer-v1';
const fmt = n => Number(n).toLocaleString('ko-KR');
const pct = n => Number.isFinite(n) ? (n * 100).toFixed(2) + '%' : '—';
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const el = id => document.getElementById(id);
const safe = s => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

// Published CSV and browser preferences
// Local preferences are separate from the published CSV.
let data = [];
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (Array.isArray(saved)) data = saved;
} catch {}

// Load the deployment's combined CSV; no winning numbers are hard-coded.
async function loadPublishedRounds() {
  const response = await fetch('rounds.csv', {
    cache: 'no-cache'
  });
  if (!response.ok) throw Error('CSV HTTP ' + response.status);
  const rows = parseCSV(await response.text());
  const headers = rows.shift();
  const ri = headers.indexOf('round');
  const ni = headers.indexOf('number');
  const vi = headers.indexOf('published_revision');
  if (ri < 0 || ni < 0 || vi < 0) throw Error('공용 CSV 형식 오류');
  const groups = new Map();
  for (const row of rows) {
    const r = Number(row[ri]), n = Number(row[ni]);
    if (!Number.isInteger(r) || r < 1 || r > 35 || !Number.isSafeInteger(n) || n < 1 || n > 9999999) {
      throw Error('공용 CSV의 당첨번호 형식 오류');
    }
    if (!groups.has(r)) groups.set(r, {
      id: 'r' + r,
      round: String(r),
      prize: '',
      selected: true,
      nums: [],
      publishedRevision: ''
    });
    const entry = groups.get(r);
    entry.nums.push(n);
    if (row[vi]) entry.publishedRevision = row[vi];
  }
  if (!groups.size) throw Error('공용 CSV에 데이터가 없습니다.');
  for (const entry of groups.values()) {
    if (!entry.publishedRevision || entry.nums.length > 1000 || new Set(entry.nums).size !== entry.nums.length) {
      throw Error('공용 CSV 데이터 검증 실패');
    }
    entry.nums.sort((a, b) => a - b);
  }
  return [...groups.values()];
}

function mergePublished(published) {
  // Correct the old, mislabeled round 2 data only on an exact match.
  const original2 = published.find(d => d.round === '2');
  const wrong3 = original2 && data.find(d => Number(d.round) === 3 && d.nums.length === original2.nums.length && d.nums.every((n,
  i) => n === original2.nums[i]));
  if (wrong3) {
    if (data.some(d => Number(d.round) === 2)) data = data.filter(d => d !== wrong3);
    else {
      wrong3.round = '2';
      wrong3.id = 'r2';
      wrong3.prize = '';
    }
  }
  for (const d of published) {
    const existing = data.find(x => Number(x.round) === Number(d.round));
    if (existing && existing.publishedRevision !== d.publishedRevision) {
      existing.nums = [...d.nums];
      existing.publishedRevision = d.publishedRevision;
      if (d.prize) existing.prize = d.prize;
    } else if (!existing) {
      // Restore every published round that was removed locally.
      data.push({
        ...d, nums: [...d.nums]
      });
    }
  }
  data.sort((a, b) => a.round.localeCompare(b.round, 'ko', {
    numeric: true
  }));
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    // Discard the obsolete list that kept deleted public rounds hidden.
    localStorage.removeItem(KEY + '-seeded');
  } catch {}
}

async function initialize() {
  render();
  status('공용 CSV 불러오는 중');
  try {
    mergePublished(await loadPublishedRounds());
    render();
    status('');
  } catch (e) {
    render();
    status('공용 CSV를 불러오지 못했습니다. 기존 저장 데이터 또는 CSV 추가를 이용하세요.', true);
  }
}

let tab = 'overall', activeWeek = 1, nextId = Date.now();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    status('브라우저 저장 실패. CSV 내보내기로 백업하세요.', true)
  }
}
function status(s, e = false) {
  el('status').textContent = s;
  el('status').className = 'status' + (e ? ' error': '')
}
const ROTATION = ['열쇠', '에르다', 'exp', '심환불', '블큐', '명훈', '화에큐'];
const rotation = r => {
  const n = Number(String(r).trim());
  return Number.isSafeInteger(n) && n >= 1 ? ROTATION[(n - 1) % 7]: null
};
const name = d => rotation(d.round) || d.prize.trim() || '미지정';
const selected = () => data.filter(d => d.selected);
const groups = () => [...new Set(selected().map(name))].sort((a, b) => a.localeCompare(b, 'ko'));
const weekOf = d => {
  const n = Number(d.round);
  return Number.isSafeInteger(n) && n >= 1 ? Math.floor((n - 1) / 7) + 1: null
};
function scope() {
  return selected()
}
function weekList() {
  return [...new Set(selected().map(weekOf).filter(x => x !== null))].sort((a, b) => a - b)
}
function bounds(ds) {
  return [1, Math.max(1, ...ds.map(d => d.nums.at(- 1) || 1))]
}
function validBounds(lo, hi) {
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi
}
function subset(d, lo, hi) {
  return d.nums.filter(n => n >= lo && n <= hi)
}
// 데이터 목록 렌더링
function datasetList() {
  el('selectedCount').textContent = selected().length + ' / ' + data.length + ' 선택';
  el('dataList').innerHTML = data.length ? data.map(d => {
    const prize = rotation(d.round), range = fmt(d.nums[0]) + '~' + fmt(d.nums.at(- 1)), incomplete = d.nums.length !== 1000;
    return '<div class="dataset" data-id="' + safe(d.id) + '" title="' + safe(d.round + ' 라운드 · ' + fmt(d.nums.length) + '개 · '
    + range) + '"><input type="checkbox" data-action="select" aria-label="' + safe(d.round) + ' 라운드 선택" ' + (d.selected ? 'checked': '')
    + '><span class="name">' + safe(d.round) + '라운드</span>' + (prize ? '<span class="compactPrize">' + safe(prize) + '</span>': '<input class="compactPrize" type="text" data-action="prize" list="prizes" placeholder="상품" aria-label="상품명" value="'
    + safe(d.prize) + '">') + '<span class="compactRange' + (incomplete ? ' incomplete': '') + '">' + (incomplete ? '! ': '') + range
    + '</span><button class="danger" data-action="remove" title="삭제" aria-label="' + safe(d.round) + ' 라운드 삭제">×</button></div>'
  }).join(''): '<div class="empty">CSV를 추가하세요.</div>';

  el('prizes').innerHTML = [...new Set(data.map(d => d.prize).filter(Boolean))].map(p => '<option value="' + safe(p) + '"></option>').join('');
}
el('dataList').addEventListener('change', e => {
  const d = data.find(d => d.id === e.target.closest('[data-id]')?.dataset.id);
  if(!d)return;
  if(e.target.dataset.action === 'select')d.selected = e.target.checked;
  else if(e.target.dataset.action === 'prize')d.prize = e.target.value.trim();
  save();
  render()
})
el('dataList').addEventListener('click', e => {
  if(e.target.dataset.action !== 'remove')return;
  const d = data.find(d => d.id === e.target.closest('[data-id]').dataset.id);
  if(!d)return;
  const message = d.publishedRevision
    ? d.round + ' 라운드를 목록에서 삭제할까요? 새로고침하면 복구됩니다.'
    : d.round + ' 라운드 데이터를 삭제할까요?';
  if(confirm(message)) {
    data = data.filter(k => k !== d);
    save();
    render();
  }
})
el('all').onclick = () => {
  data.forEach(d => d.selected = true);
  save();
  render()
};
el('none').onclick = () => {
  data.forEach(d => d.selected = false);
  save();
  render()
};
el('add').onclick = () => el('file').click();
// CSV 파싱 및 직접 입력
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let fields = [], field = '', quoted = false;
  for(let i = 0;i < text.length;i++) {
    const c = text[i];
    if(c === '"') {
      if(quoted && text[i + 1] === '"') {
        field+='"';
        i++
      } else quoted = !quoted
    } else if(c === ',' && !quoted) {
      fields.push(field);
      field = ''
    } else if((c === '\n' || c === '\r') && !quoted) {
      if(c === '\r' && text[i + 1] === '\n')i++;
      fields.push(field);
      if(fields.some(v => v.trim()))rows.push(fields);
      fields = [];
      field = ''
    } else field+=c
  }
  if(quoted)throw Error('따옴표가 닫히지 않은 CSV');
  fields.push(field);
  if(fields.some(v => v.trim()))rows.push(fields);
  return rows
}
function importText(txt, filename) {
  const rows = parseCSV(txt);
  if(!rows.length)throw Error('빈 파일');
  const headers = rows[0].map(x => x.trim().toLowerCase());
  const ni = headers.findIndex(h => ['number', '번호', '당첨번호', 'winning_number'].includes(h)), ri = headers.findIndex(h => ['round',
  '라운드', '회차'].includes(h)), pi = headers.findIndex(h => ['prize', '상품', '보상', '상품명'].includes(h));
  const rank = headers.findIndex(h => ['rank', '순위'].includes(h));
  if(ni < 0)throw Error('number 열이 없습니다.');
  const fallback = filename.match(/(?:round|라운드|r)[_ -]*(\d+)/i)?.[1] || filename.replace(/\.[^.]+$/, '');
  const m = new Map();
  let invalid = 0, dup = 0;
  for(const row of rows.slice(1)) {
    const raw = (row[ni] || '').trim(), n = Number(raw);
    if(!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < 1 || n > 9999999) {
      invalid++;
      continue
    }
    let r = (row[ri] || fallback).trim(), p = (row[pi] || '').trim();
    if(!m.has(r))m.set(r, {
      round: r,
      prize: p,
      nums: new Set()
    });
    const v = m.get(r);
    if(v.nums.has(n))dup++;
    v.nums.add(n);
    if(!v.prize && p)v.prize = p
  }
  if(!m.size)throw Error('유효한 당첨번호가 없습니다.');
  let added = 0;
  for(const v of m.values()) {
    const nums = [...v.nums].sort((a, b) => a - b);
    const existing = data.find(d => d.round === v.round);
    if(existing) {
      if(existing.nums.length === nums.length && existing.nums.every((n, i) => n === nums[i])) {
        if(v.prize && !existing.prize)existing.prize = v.prize;
        continue
      }
      if(!confirm(v.round + ' 라운드가 이미 있습니다. 기존 데이터를 새 파일로 교체할까요?'))continue;
      existing.nums = nums;
      if(v.prize)existing.prize = v.prize;
      existing.selected = true
    } else data.push({
      id: 'D' + nextId++,
      round: v.round,
      prize: v.prize,
      selected: true,
      nums
    });
    added++
  }
  return {
    added,
    invalid,
    dup
  }
}
el('file').onchange = async e => {
  let notes = [];
  for(const file of e.target.files) {
    try {
      const s = importText(await file.text(), file.name);
      notes.push(file.name + ': ' + s.added + '개 라운드 추가/교체' + (s.invalid ? ' · 잘못된 행 ' + s.invalid + '개': '') + (s.dup ? ' · 중복 '
      + s.dup + '개 제거': ''))
    } catch(err) {
      notes.push(file.name + ': ' + err.message)
    }
  }
  e.target.value = '';
  save();
  render();
  status(notes.join(' / '))
};
el('export').onclick = () => {
  const ds = selected();
  if(!ds.length) {
    status('선택된 데이터가 없습니다.', true);
    return
  }
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const rows = ['round,rank,number,prize'];
  for(const d of ds)d.nums.forEach((n, i) => rows.push([q(d.round), i + 1, n, q(name(d))].join(',')));
  const u = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8'
  }));
  const a = document.createElement('a');
  a.href = u;
  a.download = 'goldrich_selected.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000)
};
el('tabs').onclick = e => {
  if(!e.target.dataset.tab)return;
  tab = e.target.dataset.tab;
  render()
};
el('weekChoices').onclick = e => {
  const b = e.target.closest('[data-week]');
  if(!b)return;
  activeWeek = Number(b.dataset.week);
  renderComparison()
};

el('histMode').onchange = () => renderComparison();
el('futureRound').addEventListener('input', renderPrediction);
for(const id of ['predictCount', 'predictMode'])el(id).addEventListener(id === 'predictMode' ? 'change': 'input', renderPrediction);

el('runPrediction').onclick = runPrediction;
// 집계 함수
function cap(d, lo, hi) {
  return Math.max(0, Math.min(hi, d.nums.at(- 1)) - lo + 1)
}
function digitPrefix(n, place, base, digit) {
  if(n < 0)return 0;
  let count = n + 1, cycle = place * base;
  return Math.floor(count / cycle) * place + Math.max(0, Math.min(place, count % cycle - digit * place))
}
function exposure(ds, lo, hi, place, base, k) {
  let count = 0;
  for(const d of ds) {
    const end = Math.min(hi, d.nums.at(- 1));
    if(end >= lo)count+=digitPrefix(end, place, base, k) - digitPrefix(lo - 1, place, base, k)
  }
  return count
}
function value(c) {
  return c
}
function valFmt(v) {
  return Number.isFinite(v) ? fmt(v): '—'
}
function stats(ds, lo, hi) {
  const values = ds.flatMap(d => subset(d, lo, hi)), total = values.length;
  return {
    values,
    total,
    exposure: ds.reduce((s, d) => s + cap(d, lo, hi), 0)
  }
}
function median(values) {
  const a = [...values].sort((x, y) => x - y);
  return a.length ? (a[(a.length - 1)>>1] + a[a.length>>1]) / 2: NaN
}
function weeklyData(ds) {
  const weeks = new Map();
  for(const d of ds) {
    const r = Number(d.round);
    if(!Number.isSafeInteger(r) || r < 1)continue;
    const w = Math.floor((r - 1) / 7) + 1, k = (r - 1) % 7;
    if(!weeks.has(w))weeks.set(w, Array(7).fill(null));
    weeks.get(w)[k] = d
  }
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([w, items]) => {
    const maxima = items.filter(Boolean).map(d => d.nums.at(- 1));
    const med = median(maxima);
    const complete = items.every(d => d && d.nums.length === 1000);
    const entries = items.map(d => {
      if(!d)return null;
      const max = d.nums.at(- 1);
      return {
        max,
        rank: 1 + maxima.filter(x => x > max).length,
        index: maxima.length > 1 ? 100 * max / med: NaN,
        count: d.nums.length
      }
    });
    return {
      w,
      entries,
      observed: maxima.length,
      complete
    }
  });
}
// 보상 및 주차별 비교
function renderComparison() {
  const weeks = weeklyData(selected()), full = weeks.filter(w => w.complete), ws = weekList();

  const stats = ROTATION.map((p, i) => ({
    p,
    rank: mean(full.map(w => w.entries[i].rank)),
    index: mean(full.map(w => w.entries[i].index))
  })).sort((a, b) => a.rank - b.rank);
  const top = Math.max(100, ...stats.map(x => x.index).filter(Number.isFinite)) * 1.05;
  el('hierarchy').innerHTML = full.length ? '<div class="hierRow labels"><span>상품</span><span>상대 지수 (기준 100)</span><span class="num">지수</span><span class="num">평균순위</span></div>'
  + stats.map(x => '<div class="hierRow"><span class="prizeName">' + safe(x.p) + '</span><div class="hierTrack" title="' + x.index.toFixed(1)
  + '"><div class="hierFill" style="width:' + x.index / top * 100 + '%"></div><div class="hierBase" style="left:' + 100 / top * 100
  + '%"></div></div><span class="num">' + x.index.toFixed(1) + '</span><span class="num">' + x.rank.toFixed(2) + '</span></div>').join(''): '<div class="empty">전체 7개 상품의 라운드를 선택하면 위계가 표시됩니다.</div>';
  el('weekTable').innerHTML = weeks.length ? '<table><thead><tr><th>상품</th>' + weeks.map(w => '<th class="num">' + w.w + '주차 <span class="muted small">('
  + w.observed + '/7' + (w.complete ? '': ' · 잠정') + ')</span></th>').join('') + '</tr></thead><tbody>' + ROTATION.map((p, i) => '<tr><td><strong>'
  + safe(p) + '</strong></td>' + weeks.map(w => {
    const x = w.entries[i];
    if(!x)return '<td class="num muted">—</td>';
    return '<td class="num"><span class="rankCell">' + (w.observed > 1 ? x.rank + '위 / ' + w.observed: '—') + '</span>' + (w.complete
    ? '<div class="muted small">지수 ' + x.index.toFixed(1) + '</div>': '') + '</td>'
  }).join('') + '</tr>').join('') + '</tbody></table>': '<div class="empty">비교할 자료가 없습니다.</div>';
  if(!ws.includes(activeWeek))activeWeek = ws[0] || 1;
  el('weekChoices').innerHTML = ws.map(w => '<button class="choice' + (w === activeWeek ? ' chosen': '') + '" data-week="' + w
  + '"><strong>' + w + '주차</strong><small>' + selected().filter(d => weekOf(d) === w).length + '/7개</small></button>').join('');
  const ds = selected().filter(d => weekOf(d) === activeWeek);
  if(ds.length)renderCompare(ds, 1, Math.max(...ds.map(d => d.nums.at(- 1))));
  else el('compareHist').innerHTML = '<div class="empty">선택 자료 없음</div>';
}
// 자릿수 통계
function renderDigits(ds, lo, hi, st) {
  const labels = ['백의 자리', '십의 자리', '일의 자리'];
  el('digits').innerHTML = [100, 10, 1].map((p, i) => {
    const counts = Array(10).fill(0);
    for(const n of st.values)counts[Math.floor(n / p) % 10]++;
    const vals = counts.map((c, k) => value(c, st.total, exposure(ds, lo, hi, p, 10, k)));
    const max = Math.max(0, ...vals.filter(Number.isFinite)) || 1;
    return '<div class="digitCard"><h3>' + labels[i] + '</h3><div class="bars">' + vals.map((v, k) => '<div class="barcol" title="'
    + k + ' : ' + fmt(counts[k]) + '개 / ' + valFmt(v) + '"><div class="val">' + valFmt(v) + '</div><div class="bar" style="height:'
    + Math.max(1, (Number.isFinite(v) ? v: 0) / max * 104) + 'px"></div><div class="lbl">' + k + '</div></div>').join('') + '</div></div>'
  }).join('');
  const counts = Array(100).fill(0);
  for(const n of st.values)counts[Math.floor(n / 10) % 100]++;
  const vals = counts.map((c, k) => value(c, st.total, exposure(ds, lo, hi, 10, 100, k)));
  const max = Math.max(0, ...vals.filter(Number.isFinite)) || 1;
  let h = '<div class="axis">백↓</div>' + Array.from({
    length: 10
  }, (_, i) => '<div class="axis">' + i + '</div>').join('');
  for(let i = 0;i < 10;i++) {
    h+='<div class="axis">' + i + '</div>';
    for(let j = 0;j < 10;j++) {
      let k = i * 10 + j, v = vals[k], r = Number.isFinite(v) ? v / max: 0;
      const col = 'rgb(' + Math.round(37 + (248 - 37) * r) + ',' + Math.round(43 + (184 - 43) * r) + ',' + Math.round(56 + (77
      - 56) * r) + ')';
      h+='<div class="cell" style="background:' + col + ';color:' + (r > .55 ? '#17100a': '#eff1f5') + '" title="' + i + j + ' : '
      + fmt(counts[k]) + '개 / ' + valFmt(v) + '">' + valFmt(v) + '</div>'
    }
  }
  el('heat').innerHTML = h;
}
// 주차별 분포 그래프
function renderCompare(ds, lo, hi) {
  const low = Math.floor(lo / 1000), high = Math.floor(hi / 1000), len = high - low + 1, rate = el('histMode').value === 'density';
  if(len > 500) {
    el('compareHist').innerHTML = '<div class="empty">숫자 범위를 좁혀주세요.</div>';
    return
  }
  const plots = ds.map(d => {
    const m = new Map();
    for(const n of subset(d, lo, hi)) {
      const k = Math.floor(n / 1000);
      m.set(k, (m.get(k) || 0) + 1)
    }
    return {
      d, bins: Array.from({
        length: len
      }, (_, i) => {
        const k = low + i, a = Math.max(lo, k * 1000), b = Math.min(hi, k * 1000 + 999), e = cap(d, a, b), c = m.get(k) || 0;
        return {
          k,
          a,
          b,
          e,
          c,
          v: rate ? (e ? c / e * 100: 0): c
        }
      })
    }
  });
  const max = Math.max(1, ...plots.flatMap(p => p.bins.map(b => b.v))), raw = max / 4, scale = Math.pow(10, Math.floor(Math.log10(raw))),
  unit = ([1, 2, 2.5, 5, 10].find(x => x >= raw / scale) || 10) * scale, top = 4 * unit;
  const step = ([1, 2, 5, 10, 20, 50, 100].find(n => len / n <= 7) || 100);
  const y = Array.from({
    length: 5
  }, (_, i) => '<div>' + Number((top - i * unit).toFixed(2)) + (rate ? '%': '') + '</div>').join('');
  el('compareHist').innerHTML = plots.map(({
    d, bins
  }) => '<div class="miniDist"><div class="between" style="margin-bottom:10px"><strong>' + safe(d.round) + '라운드 · ' + safe(name(d))
  + '</strong><span class="muted small">최대 ' + fmt(d.nums.at(- 1)) + '</span></div><div class="distChart"><div class="distY">'
  + y + '</div><div class="distPlot">' + bins.map(b => '<div class="distBin' + (b.e ? '': ' na') + '" title="' + fmt(b.a) + ' ~ '
  + fmt(b.b) + ' · ' + b.c + '개 · ' + (b.e ? pct(b.c / b.e): '최대번호 밖') + '" style="' + (b.e ? '': 'background:#303849') + '"><span class="distBar" style="height:'
  + Math.max(.4, b.v / top * 100) + '%"></span></div>').join('') + '</div><div></div><div class="distX">' + bins.map((b, i) => '<div class="distTick">'
  + (i === 0 || b.k % step === 0 ? '<span>' + b.k + '</span>': '') + '</div>').join('') + '</div></div></div>').join('');
}
// Additive reward hierarchy with a subjective prior; fixed environment offsets.
const ENV_DEFAULT = (w, p) => w === 2 && p === 'exp' ? 1000 : (w >= 2 && w <= 5) ? ({
  '화에큐': 1500,
  '블큐': 1000
}[p] || 0) : 0;
function envReason(w, p) {
  if(w === 2 && p === 'exp')return '2주차 크림슨 메카베리 경험치 수요';
  if((w >= 2 && w <= 5) && ['화에큐', '블큐'].includes(p))return '해방 무기 강화 수요';
  if(p === '열쇠' || p === '에르다')return '스테디셀러 · 주차 기준에 높은 신뢰';
  if(p === '명훈')return '어빌 반값 이후 급증을 가정하지 않음';
  return '추가 수요 요인 미지정'
}
const gmean = a => a.length ? Math.exp(mean(a.map(Math.log))): NaN;
const clamp = (v, l, h) => Math.min(h, Math.max(l, v));
function predictedRound() {
  const last = Math.max(0, ...data.map(d => Number(d.round)).filter(n => Number.isSafeInteger(n) && n > 0));
  const r = Number(el('futureRound').value), c = Number(el('predictCount').value), q = rotation(r), w = Math.floor((r - 1) / 7)
  + 1;
  const hist = selected().filter(d => Number.isInteger(Number(d.round)) && Number(d.round) < r && d.nums.length === 1000);
  const adjust = ENV_DEFAULT(w, q);
  return {
    last,
    r,
    c,
    w,
    q,
    hist,
    adjust,
    ok: Number.isSafeInteger(r) && r > last && r <= 35 && Number.isInteger(c) && c >= 1 && c <= 15
  };
}
function denseInfo(nums) {
  const blocks = [];
  for(let i = 0;i + 50 <= nums.length;i+=50) {
    let first = nums[i], last = nums[i + 49];
    blocks.push({
      i,
      first,
      last,
      rho: 49 / Math.max(1, last - first)
    })
  }
  if(blocks.length < 5)return null;
  const ref = median(blocks.slice(- 5).map(b => b.rho)), cut = ref * .4;
  let start = blocks.findIndex((b, i) => i + 3 <= blocks.length && blocks.slice(i, i + 3).every(x => x.rho >= cut) && blocks.slice(i).filter(x => x.rho >= cut).length / (blocks.length
  - i) >= .7);
  if(start < 0)start = Math.max(0, blocks.length - 5);
  return {
    start: blocks[start].first,
    cutoff: nums.at(- 1),
    blocks: blocks.slice(start),
    ref,
    count: nums.length - blocks[start].i
  };
}
// 마감번호 예측: 보상 위계 및 환경 보정
function forecastCutoff(info) {
  const {
    hist, w, q, adjust
  } = info, weeks = new Map();
  // 에르다·EXP = 100, 화에큐 = 125, 블큐 = 110, 명훈 = 80, 심환불 = 65.
  // 5점 차이를 1단위로 환산하며, 실제 예측에서는 가산 보정으로 사용합니다.
  const PRIOR = {
    '화에큐': 7,
    '블큐': 4,
    '에르다': 0,
    'exp': 0,
    '명훈': -4,
    '심환불': -7
  };
  const PRIOR_WEIGHT = 7;
  const rewards = Object.keys(PRIOR);
  const quality = d => Number(d.round) <= 3 ? .05 : weekOf(d) === 1 ? .15 : 2;
  for(const d of hist) {
    const week = weekOf(d), p = name(d);
    if(!week || week > w || !ROTATION.includes(p))continue;
    if(!weeks.has(week))weeks.set(week, []);
    weeks.get(week).push({
      d,
      p,
      N: d.nums.at(- 1) - ENV_DEFAULT(week, p)
    })
  }
  const sorted = [...weeks.keys()].sort((a, b) => a - b);
  if(!sorted.length)return {
    error: '과거 라운드 자료가 필요합니다.'
  };
  const complete = sorted.filter(k => new Set(weeks.get(k).map(x => x.p)).size === 7);
  const usable = sorted.filter(k => weeks.get(k).some(x => x.p !== '열쇠'));
  const latestNonkey = usable.at(- 1);
  const reference = latestNonkey ? median(weeks.get(latestNonkey).filter(x => x.p !== '열쇠').map(x => x.N)): median(weeks.get(sorted.at(
  - 1)).map(x => x.N));
  const unit = clamp(reference * .05, 800, 2000);
  const prior = Object.fromEntries(rewards.map(p => [p, PRIOR[p] * unit])), score = {
    ...prior
  }, pairs = [];
  // 1주차 보상 위계는 참고용(0.05/0.15), 2주차 이후는 2로 학습합니다.
  // Use within-week differences only, with shrinkage toward the subjective hierarchy.
  for(const k of usable) {
    const obs = weeks.get(k).filter(x => x.p !== '열쇠');
    for(let i = 0;i < obs.length;i++)for(let j = i + 1;j < obs.length;j++) {
      const a = obs[i], b = obs[j];
      if(a.p === b.p)continue;
      pairs.push({
        a: a.p,
        b: b.p,
        delta: a.N - b.N,
        weight: Math.min(quality(a.d), quality(b.d))
      });
    }
  }
  // Ridge least squares in additive number units, coordinate descent.
  for(let t = 0;t < 90;t++)for(const p of rewards) {
    let sum = PRIOR_WEIGHT * prior[p], weight = PRIOR_WEIGHT;
    for(const e of pairs) {
      if(e.a === p) {
        sum+=e.weight * (score[e.b] + e.delta);
        weight+=e.weight
      } else if(e.b === p) {
        sum+=e.weight * (score[e.a] - e.delta);
        weight+=e.weight
      }
    }
    score[p] = sum / weight;
  }
  const same = hist.filter(d => name(d) === q).sort((a, b) => Number(a.round) - Number(b.round));
  let base, recent, B, drift = 0, err = 0, anchors = [], targetAnchors = 0;
  if(q === '열쇠') {
    const keyObs = sorted.flatMap(k => weeks.get(k).filter(x => x.p === '열쇠').map(x => ({
      ...x, k
    })));
    if(!keyObs.length)return {
      error: '열쇠의 독립 예측에는 과거 열쇠 라운드가 필요합니다.'
    };
    const x = keyObs.at(- 1);
    recent = x.k;
    B = x.N;
    base = B;
    anchors = [x];
  } else {
    if(!latestNonkey)return {
      error: '열쇠 이외 보상 자료가 필요합니다.'
    };
    recent = latestNonkey;
    anchors = weeks.get(recent).filter(x => x.p !== '열쇠');
    const vals = anchors.map(x => ({
      v: x.N - score[x.p], wt: quality(x.d) / (1 + Math.abs(score[x.p] - score[q]) / Math.max(1000, unit * 2))
    }));
    B = vals.reduce((s, x) => s + x.v * x.wt, 0) / vals.reduce((s, x) => s + x.wt, 0);
    err = median(vals.map(x => Math.abs(x.v - B)));
    base = B + score[q];
    targetAnchors = recent === w ? anchors.length: 0;
    // Key is outside the prize hierarchy. Use only a small portion of its recent movement,
    // and never compare week one with week two.
    if(recent >= 2 && recent < w && weeks.has(w)) {
      const kNow = weeks.get(w).find(x => x.p === '열쇠'), kPrev = weeks.get(recent).find(x => x.p === '열쇠');
      if(kNow && kPrev) {
        drift = clamp((kNow.N - kPrev.N) * .25, - 2000, 2000);
        base+=drift
      }
    }
  }
  base = Math.max(1000, base);
  const center = Math.max(1000, base + adjust);
  const missing = Math.max(0, w - recent);
  const nearest = q === '열쇠' ? 0: Math.min(...anchors.map(x => Math.abs(score[q] - score[x.p])));
  const margin = Math.max(center * .075, 2000, err * 1.25) + nearest * .15 + center * (missing * .04 + (anchors.length === 1 ? .025: 0));
  return {
    center,
    low: Math.max(1000, center - margin),
    high: center + margin,
    reward: q === '열쇠' ? null: score[q],
    B,
    complete: complete.length,
    targetAnchors,
    recent,
    same: same.length,
    drift,
    base,
    anchors: anchors.length,
    pairs: pairs.length,
    unit
  };
}
// 밀집 구간 및 자릿수 점수
function digitModel(hist, q) {
  const rows = hist.map(d => ({
    d,
    dense: denseInfo(d.nums),
    same: name(d) === q
  })).filter(x => x.dense);
  if(!rows.length)return null;
  const pairHit = Array(100).fill(0), pairExp = Array(100).fill(0), oneHit = Array(10).fill(0), oneExp = Array(10).fill(0), profileHit = Array(12).fill(0),
  profileExp = Array(12).fill(0);
  let startSum = 0, weightSum = 0, totalH = 0, totalE = 0;
  let profileTotalH = 0, profileTotalE = 0;
  for(const {
    d, dense, same
  } of rows) {
    // 보상별 가중치는 밀집 위치와 밀도 프로필에만 적용합니다.
    const rw = same ? 1.6: 1;
    startSum+=rw * dense.start / dense.cutoff;
    weightSum+=rw;
    for(const b of dense.blocks) {
      // 백·십·일 자릿수는 같은 보상에 추가 가중치를 주지 않습니다.
      const weight = clamp(b.rho / dense.ref, .25, 1.6), a = b.first, z = b.last;
      for(let k = 0;k < 100;k++)pairExp[k]+=weight * (digitPrefix(z, 10, 100, k) - digitPrefix(a - 1, 10, 100, k));
      for(let k = 0;k < 10;k++)oneExp[k]+=weight * (digitPrefix(z, 1, 10, k) - digitPrefix(a - 1, 1, 10, k));
      totalE+=weight * (z - a + 1);
      profileTotalE+=(rw * weight) * (z - a + 1);
      for(const n of d.nums.slice(b.i, b.i + 50)) {
        pairHit[Math.floor(n / 10) % 100]+=weight;
        oneHit[n % 10]+=weight;
        totalH+=weight;
        profileTotalH+=rw * weight;
      }
    }
    const l = dense.start, h = dense.cutoff, span = h - l + 1;
    for(let k = 0;k < 12;k++) {
      const a = l + Math.floor(span * k / 12), b = l + Math.floor(span * (k + 1) / 12) - 1;
      if(b < a)continue;
      profileExp[k]+=rw * (b - a + 1);
      profileHit[k]+=rw * d.nums.filter(n => n >= a && n <= b).length
    }
  }
  const avg = totalH / Math.max(1, totalE), smooth = 250;
  const ratios = (hh, ee) => hh.map((h, i) => clamp((h + avg * smooth) / (ee[i] + smooth) / Math.max(avg, 1e-8), .45, 2.2));
  const profileAvg = profileTotalH / Math.max(1, profileTotalE);
  const profile = profileHit.map((h, i) => (h + profileAvg * 100) / (profileExp[i] + 100));
  return {
    pair: ratios(pairHit, pairExp),
    one: ratios(oneHit, oneExp),
    profile,
    startRatio: clamp(startSum / weightSum, .3, .97),
    rows: rows.length
  };
}
// 밀집 구간 안에서 탐색할 상대 위치(0~1). 계산과 화면 표시가 같은 설정을 사용합니다.
const PREDICTION_TIERS = [
  { title: '안정형', from: 0, to: 0.10 },
  { title: '균형형', from: 0.45, to: 0.55 },
  { title: '도전형', from: 0.90, to: 1.00 }
];
const tierLabel = t => '밀집 ' + Math.round(t.from * 100) + '~' + Math.round(t.to * 100) + '%';

// 안정형 / 균형형 / 도전형 범위
function predictionZones(cutoff, model) {
  const end = clamp(Math.floor(cutoff), 1, 9999999), start = Math.max(1, Math.floor(end * model.startRatio)), size = end - start
  + 1;
  return {
    start,
    end,
    zones: PREDICTION_TIERS.map(({ from, to }) => ({
      low: start + Math.floor(size * from), high: start + Math.ceil(size * to) - 1
    }))
  };
}
// 추천번호 선정
function chooseNumbers(cutoff, model, count, mode, zone) {
  const range = predictionZones(cutoff, model), capN = range.end, low = range.start;
  const z = range.zones[zone];
  if(!z)return null;
  const a = z.low, upper = z.high, span = Math.max(1, capN - low + 1), len = upper - a + 1;
  if(len < count)return null;
  const scores = new Float64Array(len);
  for(let i = 0;i < len;i++) {
    const n = a + i, pos = clamp((n - low) / span * 12, 0, 11.999), j = Math.floor(pos), f = pos - j;
    const local = model.profile[j] * (1 - f) + model.profile[Math.min(j + 1, 11)] * f;
    scores[i] = local * Math.pow(model.pair[Math.floor(n / 10) % 100], .75) * Math.pow(model.one[n % 10], .45);
  }
  let result = [];
  if(mode === 'consecutive') {
    let sum = 0, best = - 1, idx = 0;
    for(let i = 0;i < len;i++) {
      sum+=scores[i];
      if(i >= count)sum-=scores[i - count];
      if(i >= count - 1 && sum > best) {
        best = sum;
        idx = i - count + 1
      }
    }
    result = Array.from({
      length: count
    }, (_, i) => a + idx + i)
  }
  else {
    const best = [];
    for(let i = 0;i < len;i++) {
      const v = {
        n: a + i, s: scores[i]
      };
      if(best.length < count || v.s > best.at(- 1).s) {
        best.push(v);
        best.sort((x, y) => y.s - x.s || x.n - y.n);
        if(best.length > count)best.pop()
      }
    }
    result = best.map(x => x.n).sort((x, y) => x - y)
  }
  return {
    nums: result,
    low: a,
    high: upper,
    cutoff: capN
  };
}
function emptyTiers() {
  el('predictionRange').classList.add('hidden');
  el('predictionRange').innerHTML = '';
  el('predictTiers').innerHTML = PREDICTION_TIERS.map(t => '<div class="tier"><h3>'
  + t.title + '</h3><p class="muted small">' + tierLabel(t) + '</p><div class="tierPending">—</div></div>').join('');
  el('predictionModel').textContent = ''
}
// 예측 UI
function renderPrediction() {
  const last = Math.max(0, ...data.map(d => Number(d.round)).filter(n => Number.isSafeInteger(n) && n > 0));
  const input = el('futureRound');
  input.min = last + 1;
  if(!input.value)input.value = last + 1;
  const f = predictedRound();
  el('runPrediction').disabled = !f.ok || !f.hist.length;
  emptyTiers();
  if(!f.ok) {
    el('predictContext').innerHTML = '<div class="empty" style="grid-column:1/-1">현재 마지막 라운드(' + last + ') 이후 ~ 35라운드, 번호 개수 1~15를 입력하세요.</div>';
    return
  }
  const same = f.hist.filter(d => name(d) === f.q);
  el('predictContext').innerHTML = [['예측 상품', f.w + '주차 · ' + f.q], ['과거 라운드', f.hist.length + '개'], ['동일 상품 자료', same.length + '개']].map(([l,
  v]) => '<div class="metric"><span>' + l + '</span><strong>' + safe(v) + '</strong></div>').join('');

}
function runPrediction() {
  const f = predictedRound();
  if(!f.ok)return;
  const fc = forecastCutoff(f);
  if(fc.error) {
    el('predictionModel').textContent = fc.error;
    return
  }
  const dm = digitModel(f.hist, f.q);
  if(!dm) {
    el('predictionModel').textContent = '밀집 구간을 계산할 자료가 없습니다.';
    return
  }
  const mode = el('predictMode').value;
  const range = predictionZones(fc.center, dm);
  el('predictionRange').classList.remove('hidden');
  el('predictionRange').innerHTML = '<div class="rangeTitle"><span class="muted">예상 마감번호 (1000위)</span><strong>' + fmt(range.end)
  + '</strong></div><div class="zoneLabels"><span>안정형</span><span>균형형</span><span>도전형</span></div><div class="zoneStrip" role="img" aria-label="안정형, 균형형, 도전형 구분 표시"><span></span><span></span><span></span></div><div class="rangeEnds"><span>밀집 시작 '
  + fmt(range.start) + '</span><span>마감 ' + fmt(range.end) + '</span></div>';
  el('predictTiers').innerHTML = PREDICTION_TIERS.map((tier, i) => {
    const t = tier.title, label = tierLabel(tier);
    const r = chooseNumbers(fc.center, dm, f.c, mode, i);
    if(!r)return '<div class="tier"><h3>' + t + '</h3><p>범위 부족</p></div>';
    const display = mode === 'consecutive' ? '<div class="tierNum">' + fmt(r.nums[0]) + ' ~ ' + fmt(r.nums.at(- 1)) + '</div>': '<div class="numberTokens">'
    + r.nums.map(n => '<span class="numberToken">' + fmt(n) + '</span>').join('') + '</div>';
    return '<div class="tier"><h3>' + t + '</h3>' + display + '<div class="tierStats">' + label + ' 후보 ' + fmt(r.low) + ' ~ ' + fmt(r.high)
    + '<br>응모 ' + r.nums.length + '개</div></div>'
  }).join('');
  el('predictionModel').textContent = '';
}
// 화면 갱신
function render() {
  datasetList();
  const overall = tab === 'overall', compare = tab === 'compare', predict = tab === 'predict';
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  for(const id of ['roundCount', 'analysis'])el(id).classList.toggle('hidden', !overall);
  el('comparison').classList.toggle('hidden', !compare);
  el('prediction').classList.toggle('hidden', !predict);
  if(compare) {
    renderComparison();
    return
  }
  if(predict) {
    renderPrediction();
    return
  }
  const ds = scope(), [lo, hi] = bounds(ds);
  if(!ds.length || !validBounds(lo, hi)) {
    el('roundCount').textContent = '선택한 라운드 없음';
    el('analysis').classList.add('hidden');
    return
  }
  const st = stats(ds, lo, hi);
  el('roundCount').textContent = ds.length + '개 라운드';
  renderDigits(ds, lo, hi, st);
}
const ready = initialize();

