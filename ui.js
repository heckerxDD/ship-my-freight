const $=id=>document.getElementById(id);
const cargos=['船长','红箱','白箱','白箱'];
const cards = {
  '独吞': {art:'take', effect:'拿走未受保护的船款'},
  '稽查': {art:'inspect', effect:'取消生效中的独吞'},
  '加征关税': {art:'duty', effect:'全船收入减少 20%'}
};
const savedSeat=key=>JSON.parse(sessionStorage.getItem(key)||'null');
let session=savedSeat('harborPractice') || savedSeat('harborSeat');
let state=null, key='', busy=false;
function savePracticeSeat(seat){
  session.seat=seat;
  sessionStorage.setItem('harborPractice',JSON.stringify(session))
}
function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
function btn(text,fn){const el=node('button',text);el.onclick=fn;return el}
function amt(value, max = 30){
  const el = document.createElement('input');
  el.type = 'number';
  el.min = 0;
  el.max = max;
  el.step = 1;
  el.value = value;
  return el;
}
function field(label,control){const el=node('label',label);el.append(control);return el}

const zero = [0, 0, 0, 0];
const gold = cents => cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100);
const signedGold = cents => (cents > 0 ? '+' : '−') + gold(Math.abs(cents));
const direction = n => n > 0 ? 'gain' : n < 0 ? 'loss' : '';

// All amounts here are cents. Only payouts are money in the wallet.
function showWallet(s, preview = {}) {
  const {seat, offers, payouts, forecast} = s;
  const paid = payouts.length > 0;
  const base = paid ? payouts : forecast.length ? forecast : zero;
  const next = preview.values ?? base;
  const asking = !paid && (preview.quote != null || (!forecast.length && offers[seat] != null));
  const oldValue = preview.shipping ? 0 : asking ? (offers[seat] ?? 0) * 100 : base[seat];
  const newValue = asking ? (preview.quote ?? offers[seat]) * 100 : next[seat];
  const delta = newValue - oldValue;
  const label = paid ? '本船到账' : asking ? '我的要价' :
    s.phase === '谈判' && forecast.length ? '待签分账' : '本船预计';
  const status = paid ? '已结算' : asking ? '等船长选货' :
    s.phase === '谈判' ? (forecast.length ? '待签字' : '待选货') :
    s.phase === '封盘' ? '待发船' : '未到账';

  $('walletName').textContent = s.names[seat] + ' · ';
  $('balance').textContent = gold(payouts[seat] ?? 0);
  $('estimateLabel').textContent = preview.label ?? label;
  $('before').textContent = gold(oldValue);
  $('after').textContent = delta ? gold(newValue) : '';
  $('change').textContent = preview.note ?? (delta ? signedGold(delta) + ' 金' : preview.label ? '不变' : status);
  const wallet = $('wallet');
  wallet.dataset.tone = asking ? '' : direction(delta);
  wallet.classList.toggle('preview', Boolean(preview.label));
  // One segment per gold, up to the cargo limit or the largest two-box deal.
  const [first, second] = s.cargoValues.slice().sort((a, b) => b - a);
  const max = asking ? s.offerLimit : first + second;
  const percent = cents => Math.min(100, cents / max) + '%';
  wallet.style.setProperty('--unit', (100 / max) + '%');
  wallet.style.setProperty('--base', percent(Math.min(oldValue, newValue)));
  wallet.style.setProperty('--difference', percent(Math.abs(delta)));
  wallet.style.setProperty('--mark', percent(oldValue));
  document.querySelectorAll('.share').forEach((el, i) => {
    const diff = next[i] - base[i];
    el.dataset.tone = direction(diff);
    el.firstChild.textContent = gold(next[i]) + ' 金';
    el.lastChild.textContent = diff ? signedGold(diff) : '';
  });
}

// Hover and focus are local only. A touch screen uses a second tap to commit.
const touch = navigator.maxTouchPoints > 0 && !matchMedia('(any-hover: hover)').matches;
function bindPreview(s, control, getPreview, commit) {
  const show = () => showWallet(s, getPreview());
  const clear = () => {
    control.classList.remove('armed');
    showWallet(s);
  };
  control.onpointerenter = e => { if (e.pointerType !== 'touch') show(); };
  control.onpointerleave = e => { if (e.pointerType !== 'touch') clear(); };
  control.onfocus = show;
  control.onblur = clear;
  control.oninput = show;
  let tapped = false;
  control.onpointerdown = e => { tapped = e.pointerType === 'touch'; };
  if (commit) control.onclick = e => {
    if (e.detail && (tapped || e.pointerType === 'touch') && !control.classList.contains('armed')) {
      control.focus({preventScroll: true});
      control.classList.add('armed');
      show();
      return;
    }
    commit();
  };
  return control;
}
async function api(payload,seat=session?.seat){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(session?.tokens?.[seat]||session?.token||'')},body:JSON.stringify({room:session?.room,...payload})});
  const result=await response.json();if(!response.ok)throw Error(result.error);return result
}
async function enter(cmd){if(busy)return;busy=true;try{
  session=await api({cmd,room:$('code').value.trim().toUpperCase(),name:$('playerName').value.trim()});
  if(cmd==='practice')savePracticeSeat(session.seat);
  else sessionStorage.setItem('harborSeat',JSON.stringify(session));
  key='';$('error').textContent='';
} catch(e){$('error').textContent=e.message} finally{busy=false} await read()}
$('create').onclick=()=>enter('create');$('join').onclick=()=>enter('join');
$('practice').onclick=()=>enter('practice');
$('back').onclick=()=>{sessionStorage.removeItem('harborPractice');location.reload()};
async function switchSeat(seat){
  if(busy)return;
  busy=true;
  try{const view=await api({cmd:'read'},seat);savePracticeSeat(seat);update(view);$('error').textContent=''}
  catch(e){$('error').textContent=e.message}finally{busy=false}
}
async function read(){
  if(!session||busy)return;busy=true;
  try{update(await api({cmd:'read'}))}
  catch(e){$('error').textContent=e.message;if(/找不到房间|座位失效/.test(e.message)){sessionStorage.removeItem(session.tokens?'harborPractice':'harborSeat');location.reload()}}
  finally{busy=false}
}
async function act(action,args={}){
  if(busy)return;busy=true;
  try{
    let view=await api({cmd:'act',version:state.version,action,...args});
    if(session.tokens){
      let next=view.seat;
      if(view.phase==='混战')next=view.turn;
      else if(view.phase==='封盘')next=0;
      else if(action==='restart')next=1;
      if(next!==view.seat){
        savePracticeSeat(next);
        view=await api({cmd:'read'})
      }
    }
    update(view);$('error').textContent=''
  }
  catch(e){$('error').textContent=e.message}finally{busy=false}
}
function update(s){
  const {names} = s;
  state=s;$('desk').hidden=false;$('lobby').hidden=true;
  $('title').textContent=s.players<4?'等待朋友进港':s.phase+' · 教学船';
  const practice=Boolean(session.tokens);
  $('roles').hidden=!practice;$('practice').hidden=practice;$('back').hidden=!practice;
  $('identity').textContent=(practice?'单人试演':'房间 '+session.room)+'　你是 '+names[s.seat]+' · '+(s.seat===0?'船长':'货主');
  const waiting=s.players<4,ended=['抵港','流单'].includes(s.phase);
  const hints={'谈判':practice?'谈判不限时':'剩余 '+s.seconds+' 秒','混战':'轮到 '+names[s.turn]+' · 连过 '+s.passes+' / '+(s.acted?3:4),'封盘':'等船长 '+names[0]+' 发船','抵港':'货款已到账','流单':'谈判超时，全员 0 金'};
  $('hint').textContent=waiting?'已入座 '+s.players+' / 4 人':hints[s.phase];
  const nextKey=s.version+'-'+s.players+'-'+s.seat;if(nextKey===key)return;key=nextKey;
  if(practice){
    $('roleButtons').replaceChildren(...names.map((name,i)=>{
      const b=btn(name+' · '+(i===0?'船长':'货主'),()=>switchSeat(i));
      b.setAttribute('aria-pressed',String(i===s.seat));return b
    }));
    let guide='混战自动切换角色';
    if(s.phase==='谈判'){
      if(s.owners.length){
        const pending=s.owners.filter(i=>!s.signed.includes(i));
        guide='待签字 · '+pending.map(i=>names[i]).join('、')
      }else if(Object.keys(s.offers).length<2)guide='用两位货主分别上架一箱';
      else guide='切到船长选货分账'
    }else if(s.phase==='封盘')guide='由船长装船';
    else if(ended)guide='切到船长可重开';
    $('guide').textContent=guide
  }
  document.querySelector('.ship > span').textContent=s.phase==='谈判'?'待装货 · 两个货位':s.phase==='抵港'?'已离港 · 两箱到账':s.phase==='流单'?'本船流单':'装卸区 · 已签约';
  const slots=$('slots');slots.replaceChildren();
  [0,1].forEach((_,i)=>{const id=s.owners[i];slots.append(node('b',id==null?'空舱 '+(i+1):names[id]+' · '+cargos[id]+(id===s.hook?' ⚓ 优先':'')))});
  $('yards').replaceChildren(...names.map((n,i)=>{
    const el=node('div','');el.className='yard'+(i===s.seat?' me':'');
    const row=node('div','');row.className='line';
    const crate=node('span',cargos[i]);crate.className=i===0?'captain':'box'+(i===1?' red':'');
    row.append(node('strong',n?n+(i===s.seat?' · 你':''):'空位'),crate);
    const share=node('div','');share.className='share';
    share.append(node('b',''),node('span',''));
    const offer=s.offers[i]!=null?'要价 '+s.offers[i]+' 金':i===0?'选两箱':'未上架';
    const count='手牌 '+s.counts[i];
    const info=ended?'已结算':s.phase==='谈判'?offer+' · '+count:count+' 张';
    el.append(row, node('small',i>=s.players?'未入座':info),share);return el
  }));
  const total=s.split.reduce((sum,n)=>sum+n,0);
  const entry=s.split.length?[0,...s.owners].map(i=>names[i]+' '+s.split[i]+(s.signed.includes(i)?' ✓':' 待签')).join('　'):'';
  const effects=[s.tax?'关税 −20%':'',s.thief!=null?names[s.thief]+' 独吞':''].filter(Boolean).join(' · ');
  $('contract').replaceChildren(
    node('b',total?'协议 '+total+' 金':Object.keys(s.offers).length>=2?'等待船长选货':'等两位货主上架'),
    node('div',entry||'船长选货，货主确认分账'),
    node('div',effects)
  );
  $('log').textContent=s.log.join('\n')||'教学船靠港';
  renderActions(s, waiting, ended);
  renderHand(s, waiting);
  showWallet(s);
}

function renderHand(s, waiting) {
  const hand = $('hand');
  hand.replaceChildren();
  $('handZone').hidden = waiting;
  $('personal').classList.toggle('waiting', waiting);
  if (waiting) return;
  $('cardCount').textContent = s.hand.length + ' 张';
  if (!s.hand.length) {
    const empty = node('span', s.seat === 0 ? '本轮船长没有手牌' : '手牌已用完');
    empty.className = 'emptyHand';
    hand.append(empty);
    return;
  }
  for (const name of s.hand) {
    const {art, effect} = cards[name];
    const values = s.previews[name];
    let status = '点击打出';
    if (s.phase === '谈判') status = '混战时出牌';
    else if (s.phase !== '混战') status = '已停止出牌';
    else if (s.turn !== s.seat) status = '等待回合';
    else if (!values) status = name === '稽查' ? '还没人独吞' : '未签约';
    else if (touch) status = '点按预览';

    const card = document.createElement('button');
    card.className = 'card ' + art;
    card.setAttribute('aria-label', '打出' + name);
    card.setAttribute('aria-disabled', String(!values));
    const illustration = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    illustration.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(illustration.namespaceURI, 'use');
    use.setAttribute('href', '#art-' + art);
    illustration.append(use);
    const description = node('span', effect);
    description.id = 'effect-' + hand.childElementCount;
    const footer = node('b', status);
    footer.id = 'status-' + hand.childElementCount;
    card.setAttribute('aria-describedby', description.id + ' ' + footer.id);
    card.append(node('strong', name), illustration, description, footer);
    const preview = values ? {label:name + '后 · 本船预计', values} :
      {label:name + ' · 暂不可用', note:status};
    bindPreview(s, card, () => preview, values ? () => act('play', {card:name}) : null);
    card.addEventListener('click', () => {
      if (card.classList.contains('armed')) footer.textContent = '再点打出';
    });
    card.addEventListener('blur', () => { footer.textContent = status; });
    hand.append(card);
  }
}

function renderActions(s, waiting, ended) {
  const {names} = s;
  const a = $('actions');
  a.replaceChildren();
  $('instruction').textContent = '';
  $('lastMove').textContent = ['混战','封盘','抵港'].includes(s.phase) ? s.log.at(-1) : '';
  const title = text => { $('actionTitle').textContent = text; };
  function action(text, preview, commit, parent = a) {
    const b = node('button', text);
    bindPreview(s, b, typeof preview === 'function' ? preview : () => preview, commit);
    if (!commit) b.setAttribute('aria-disabled', 'true');
    parent.append(b);
    $('instruction').textContent = touch ? '点一下预览，再点确认' : '悬停预览 · 点击执行';
    return b;
  }
  if (waiting) {
    title('把房间码告诉朋友，四人到齐后开始');
  } else if (s.phase === '谈判' && s.seat !== 0) {
    const chosen = s.owners.includes(s.seat);
    const listed = s.offers[s.seat] != null;
    let pricing = a;
    title(chosen ? (s.signed.includes(s.seat) ? '你已签字' : '接受这份分账吗？') :
      listed ? '已上架，等船长选货' : '这箱货你要拿多少？');
    if (chosen) {
      if (!s.signed.includes(s.seat)) {
        action('签下这份协议', {label:'签字后 · 分账待结算'}, () => act('sign'));
      }
      action('退回协议', {label:'退回后 · 取消分账', values:zero}, () => act('reject'));
      const more = document.createElement('details');
      more.className = 'pricing';
      pricing = document.createElement('div');
      more.append(node('summary', '改价或撤货'), pricing);
      a.append(more);
    }
    const price = amt(s.offers[s.seat] ?? (s.seat === 1 ? 12 : 8), s.offerLimit);
    price.required = true;
    const offer = () => {
      if (!price.validity.valid) return {label:'要价无效', note:'填 0–' + s.offerLimit + ' 的整数'};
      if (chosen) return {label:'改价 ' + price.value + ' 金 · 取消分账', values:zero};
      return {label:listed ? '改后要价' : '上架要价', quote:price.valueAsNumber, note:'等船长选货'};
    };
    pricing.append(field('要价', bindPreview(s, price, offer)), node('small','上限 ' + s.offerLimit + ' 金'));
    action(listed ? '改价' : '上架', offer, () => {
      if (price.reportValidity()) act('offer', {amount:price.valueAsNumber});
    }, pricing);
    if (listed) {
      const withdraw = chosen ? {label:'撤货后 · 取消分账', values:zero} :
        {label:'撤货后 · 取消要价', quote:0, note:'未上架'};
      action('撤货', withdraw, () => act('withdraw'), pricing);
    }
  } else if (s.phase === '谈判') {
    const ids = Object.keys(s.offers).map(Number);
    if (ids.length < 2) return title('等至少两位货主上架');
    title('选两箱分账，自己至少留 2 金');
    const inputs = [0, 1].map(k => {
      const row = node('div',''), sel = document.createElement('select');
      for (const i of ids) sel.append(new Option(names[i] + ' · ' + cargos[i], i));
      sel.value = s.owners[k] ?? ids[k];
      const pay = amt(s.owners.length ? s.split[sel.value] : s.offers[sel.value]);
      pay.required = true;
      row.append(field('货位 ' + (k + 1), sel), field('分给', pay));
      a.append(row);
      return {sel, pay};
    });
    const draft = () => {
      const owners = inputs.map(({sel}) => Number(sel.value));
      const amounts = inputs.map(({pay}) => pay.valueAsNumber);
      const values = zero.slice();
      if (owners[0] === owners[1]) return {note:'请选择不同货主'};
      if (inputs.some(({pay}) => !pay.validity.valid)) return {note:'填写非负整数'};
      owners.forEach((i, k) => {
        values[i] = amounts[k] * 100;
        values[0] += (s.cargoValues[i] - amounts[k]) * 100;
      });
      if (values[0] < 200) return {note:'自己至少留 2 金'};
      return {label:'拟分账 · 待货主签字', values, owners, amounts};
    };
    const preview = () => ({label:'分账无效', ...draft()});
    for (const {sel, pay} of inputs) {
      bindPreview(s, sel, preview);
      bindPreview(s, pay, preview);
      sel.onchange = () => {
        pay.value = s.offers[sel.value];
        showWallet(s, preview());
      };
    }
    action('提交分账协议', preview, () => {
      const {owners, amounts, note} = draft();
      if (note) return showWallet(s, preview());
      act('propose', {owners, amounts});
    });
  } else if (s.phase === '混战' && s.seat === s.turn) {
    title(s.hand.some(card => s.previews[card]) ? '轮到你了，出牌还是过牌？' : '轮到你了');
    action('过牌', {label:'过牌后 · 本船预计'}, () => act('pass'));
    if (s.seat === 0 && s.hook == null) {
      for (const target of s.owners) {
        const label = '挂钩保 ' + names[target];
        action(label, {label:label + ' · 优先分账', values:s.previews['hook:' + target]},
          () => act('hook', {target}));
      }
    }
  } else if (s.phase === '封盘' && s.seat === 0) {
    title('分账已锁定');
    action('装船出发', {label:'发船后 · 我的钱包', shipping:true}, () => act('ship'));
  } else if (ended && s.seat === 0) {
    title('本船结束');
    action('再开一艘教学船', {label:'重开后 · 钱包归零', values:zero, note:'重新开始'}, () => act('restart'));
  } else {
    title(ended ? '等船长重开' : '等 ' + names[s.phase === '混战' ? s.turn : 0] + ' 行动');
  }
}

read();
setInterval(() => { if (!session?.tokens) read(); }, 750);
