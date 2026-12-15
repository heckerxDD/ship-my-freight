const $=id=>document.getElementById(id);
const names=['甲','乙','丙','丁'];
const cargos=['吊车','红箱','白箱','白箱'];
const help={'独吞':'签约后截走可分配余款','稽查':'移除已打出的独吞','加征关税':'全船本次货款扣 20%'};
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
async function api(payload,seat=session?.seat){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(session?.tokens?.[seat]||session?.token||'')},body:JSON.stringify({room:session?.room,...payload})});
  const result=await response.json();if(!response.ok)throw Error(result.error);return result
}
async function enter(cmd){if(busy)return;busy=true;try{
  session=await api({cmd,room:$('code').value.trim().toUpperCase()});if(cmd==='practice')savePracticeSeat(session.seat);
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
  state=s;$('desk').hidden=false;$('lobby').hidden=true;
  $('title').textContent=s.players<4?'等待朋友进港':s.phase+' · 教学船';
  const practice=Boolean(session.tokens);
  $('roles').hidden=!practice;$('practice').hidden=practice;$('back').hidden=!practice;
  $('identity').textContent=(practice?'单人试演':'房间 '+session.room)+'　你是'+names[s.seat]+' · '+(s.seat===0?'吊车员':'货主');
  const waiting=s.players<4,ended=['抵港','流单'].includes(s.phase);
  const hints={'谈判':'谈判剩余 '+s.seconds+' 秒 · 两位货主各供一箱，甲至少保留 2 金。','混战':'轮到'+names[s.turn]+' · 连续过牌 '+s.passes+' / '+(s.acted?3:4),'封盘':'三方协议已锁定，等甲发船。','抵港':'货款已到账。','流单':'谈判超时，全员 0 金。'};
  $('hint').textContent=waiting?'已有 '+s.players+' / 4 人。把房间码告诉朋友；四人到齐后开始计时。':hints[s.phase];
  if(practice && s.phase==='谈判')$('hint').textContent='试演谈判不限时 · 两位货主各供一箱，甲至少保留 2 金。';
  const nextKey=s.version+'-'+s.players+'-'+s.seat;if(nextKey===key)return;key=nextKey;
  if(practice){
    $('roleButtons').replaceChildren(...names.map((name,i)=>{
      const b=btn(name+' · '+(i===0?'吊车员':'货主'),()=>switchSeat(i));
      b.setAttribute('aria-pressed',String(i===s.seat));return b
    }));
    let guide='混战按行动顺序自动切换角色。';
    if(s.phase==='谈判'){
      if(s.owners.length){
        const pending=s.owners.filter(i=>!s.signed.includes(i));
        guide='切到'+pending.map(i=>names[i]).join('、')+'，分别确认分账。'
      }else if(Object.keys(s.offers).length<2)guide='先用乙、丙分别上架一箱；丁也可以加入竞价。';
      else guide='可以继续报价，或切到甲选择两位货主并提交协议。'
    }else if(s.phase==='封盘')guide='用甲的吊车装船，查看四人的最终收入。';
    else if(ended)guide='切到甲可以重新试演同一艘船。';
    $('guide').textContent=guide
  }
  document.querySelector('.ship > span').textContent=s.phase==='谈判'?'拟装两箱 · 尚未装船':s.phase==='抵港'?'已离港 · 两箱到账':s.phase==='流单'?'本船流单':'装卸区 · 已签约';
  const slots=$('slots');slots.replaceChildren();
  [0,1].forEach((_,i)=>{const id=s.owners[i];slots.append(node('b',id==null?'空舱 '+(i+1):names[id]+' · '+cargos[id]+(id===s.hook?' ⚓ 优先':'')))});
  $('yards').replaceChildren(...names.map((n,i)=>{
    const el=node('div','');el.className='yard'+(i===s.seat?' me':'');el.append(node('strong',n+' · '+(i===0?'吊车员':'货主')));
    const crate=node('span',cargos[i]);crate.className=i===0?'':'box'+(i===1?' red':'');el.append(crate);
    el.append(node('small',i>=s.players?'未入座':ended?'入账 '+(s.payouts[i]/100).toFixed(2)+' 金':(s.offers[i]!=null?'要价 '+s.offers[i]+' 金':'')+'　手牌 '+s.counts[i]));return el
  }));
  $('contract').textContent=s.split.length?
    [0,...s.owners].map(i=>names[i]+' '+s.split[i]+' 金'+(s.signed.includes(i)?' ✓':' 待签')).join('　')+'　｜　开船费含在甲的份额内':'待吊车员选定两箱。';
  if(s.tax)$('contract').textContent+='　关税 −20%';
  if(s.thief!=null)$('contract').textContent+='　独吞 '+names[s.thief];
  if(s.forecast?.length && !ended){
    const line=node('p','若按当前状态发船　'+s.forecast.map((n,i)=>names[i]+' '+(n/100).toFixed(2)).join('　'));
    $('contract').append(line)
  }
  $('log').textContent=s.log.slice(-8).join('\n')||'教学船靠港';
  const a=$('actions');a.replaceChildren();$('actionTitle').textContent='你的操作';
  if(waiting){a.append(node('p','本机刷新可回到原座位。'));return}
  a.append(node('p','你的手牌　'+(s.hand.map(c=>c+'（'+help[c]+'）').join('、')||'空')));
  if(s.phase==='谈判' && s.seat!==0){
    const price = amt(s.offers[s.seat] ?? (s.seat === 1 ? 12 : 8), s.offerLimit);
    price.required = true;
    const limit = node('small', cargos[s.seat] + '最高 ' + s.offerLimit + ' 金');
    const submit = btn('上架 / 改价', () => {
      if (price.reportValidity()) act('offer', {amount: price.valueAsNumber});
    });
    a.append(field('我的要价', price), limit, submit);
    if(s.offers[s.seat]!=null)a.append(btn('撤货',()=>act('withdraw')));
    if(s.owners.includes(s.seat)){
      if(!s.signed.includes(s.seat))a.append(btn('签下这份协议',()=>act('sign')));
      a.append(btn('退回协议',()=>act('reject')))
    }
  }else if(s.phase==='谈判'){
    const ids=Object.keys(s.offers).map(Number);
    if(ids.length<2){a.append(node('p','等至少两家上架，再选货拟约。'));return}
    const inputs=[0,1].map(k=>{
      const row=node('div',''),sel=document.createElement('select');
      for(const i of ids){const op=node('option',names[i]+' · '+cargos[i]);op.value=i;sel.append(op)}
      sel.value=s.owners[k]??ids[k];const pay=amt(s.owners[k]!=null?s.split[s.owners[k]]:s.offers[sel.value]);sel.onchange=()=>{pay.value=s.offers[sel.value]};
      row.append(field('货位 '+(k+1),sel),field('分给货主',pay));a.append(row);return [sel,pay]
    });
    a.append(btn('提交分账协议',()=>act('propose',{owners:inputs.map(([el])=>Number(el.value)),amounts:inputs.map(([,el])=>el.valueAsNumber)})))
  }else if(s.phase==='混战'&&s.seat===s.turn){
    a.append(btn('过牌',()=>act('pass')));
    for(const c of s.hand){
      const b=btn('打出'+c,()=>act('play',{card:c}));
      b.disabled=(c==='独吞'&&!s.owners.includes(s.seat))||(c==='稽查'&&s.thief==null);a.append(b)
    }
    if(s.seat===0&&s.hook==null)for(const i of s.owners)a.append(btn('挂钩保'+names[i],()=>act('hook',{target:i})))
  }else if(s.phase==='封盘'&&s.seat===0){a.append(btn('装船出发',()=>act('ship')))}
  else if(ended&&s.seat===0){a.append(btn('再开一艘教学船',()=>act('restart')))}
  else{a.append(node('p',ended?'等待甲重开。':'等待'+names[s.phase==='混战'?s.turn:0]+'行动。'))}
}
read();setInterval(()=>{if(!session?.tokens)read()},750);
