
let game, screens=[], pos=0, state={answers:{}, stamps:[]};

async function load(){
  game = await fetch('data/game.json').then(r=>r.json());
  buildScreens();
  pos = Number(localStorage.getItem('durrell_pos')||0);
  state = JSON.parse(localStorage.getItem('durrell_state')||JSON.stringify(state));
  render();
}
function save(){ localStorage.setItem('durrell_pos',pos); localStorage.setItem('durrell_state',JSON.stringify(state)); }
function md(s){ return String(s).replace(/\n\n/g,'</p><p>').replace(/\n/g,'<br>'); }
function add(type, obj){ screens.push({type,...obj}); }
function buildScreens(){
  add('welcome',{title:game.meta.title, html:`<p><em>${game.meta.subtitle}</em></p><div class="card"><p>This is a working offline prototype. Use one phone as the family notebook.</p><p><b>Rule:</b> books before apps. Each day begins by reading from your own copy of <em>My Family and Other Animals</em>.</p></div><button onclick="goDay(1)">Begin Day 1</button>`});
  add('notebook',{title:'Expedition Notebook', html:`<p>Choose a day:</p>${game.days.map(d=>`<button class="choice" onclick="goDay(${d.day})">Day ${d.day}: ${d.title} - ${d.key}</button>`).join('')}<h3>Unlocked stamps</h3><div id="stamps"></div>`});
  for(const day of game.days){
    add('day_start',{day:day.day,title:`Day ${day.day}: ${day.title}`,html:`<div class="card"><p><b>Theme:</b> ${day.theme}</p><p><b>Suggested location:</b> ${day.suggested_location}</p><p><b>Key:</b> <span class="badge">${day.key}</span></p></div>`});
    add('reading',{day:day.day,title:'Morning Reading',html:`<div class="card"><p>${day.reading}</p><h3>Question</h3><p>${day.morning_question}</p><textarea placeholder="Family answer..."></textarea></div>`});
    add('letter',{day:day.day,title:"Nikos' Letter",html:`<blockquote>${md(day.nikos_letter)}</blockquote>`});
    day.missions.forEach((m,i)=>add('mission',{day:day.day,title:`Mission ${i+1}: ${m.title}`,html:`<div class="card"><p>${m.text}</p><p class="small">Type: ${m.type}</p><textarea placeholder="Notes, answer, or photo filename..."></textarea></div>`}));
    add('puzzle',{day:day.day,title:`Puzzle: ${day.puzzle.title}`,html:`<div class="card"><p>${day.puzzle.question}</p><input id="puzzleInput" placeholder="Your answer"><button onclick="revealAnswer('${encodeURIComponent(day.puzzle.answer)}')">Reveal answer</button><div id="answer"></div></div>`});
    add('reflection',{day:day.day,title:'Evening Reflection',html:`<div class="card"><p><b>${day.reflection}</b></p><textarea placeholder="Write or draw in the printable journal. Type a backup here."></textarea></div>`});
    add('reward',{day:day.day,title:'Notebook Page',html:`<div class="card"><div class="stamp">🦎 🌿 🐚 📖</div><p>${day.notebook}</p><button onclick="unlock('${day.key}')">Unlock ${day.key}</button></div>`});
  }
  add('final',{title:'The Naturalist’s Code',html:`<div class="card"><h2>LOOK - LISTEN - ASK - CARE - PROTECT</h2><p>These are not clues. They are the notebook.</p><p><b>Final sentence:</b> The greatest explorers are not those who travel the farthest. They are those who never stop wondering.</p></div>`});
}
function render(){
  let s=screens[pos]||screens[0];
  document.getElementById('screen').innerHTML = `<div class="progress"><div class="bar" style="width:${Math.round((pos+1)/screens.length*100)}%"></div></div><h2>${s.title}</h2>${s.html}`;
  const stamps=document.getElementById('stamps'); if(stamps){stamps.innerHTML=(state.stamps||[]).map(x=>`<span class="badge">${x}</span>`).join('')||'<p class="small">None yet.</p>'}
  save();
}
function next(){ if(pos<screens.length-1){pos++; render();} }
function prev(){ if(pos>0){pos--; render();} }
function home(){ pos=1; render(); }
function goDay(n){ let ix=screens.findIndex(s=>s.day===n && s.type==='day_start'); if(ix>=0){pos=ix; render();} }
function revealAnswer(a){ document.getElementById('answer').innerHTML = `<p><b>Answer:</b> ${decodeURIComponent(a)}</p>`; }
function unlock(k){ state.stamps=[...new Set([...(state.stamps||[]),k])]; save(); render(); }
document.getElementById('next').onclick=next; document.getElementById('prev').onclick=prev; document.getElementById('home').onclick=home;
if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
load();
