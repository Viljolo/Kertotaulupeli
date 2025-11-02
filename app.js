(() => {
  const els = {
    start: document.getElementById('start-screen'),
    game: document.getElementById('game-screen'),
    end: document.getElementById('end-screen'),
    tableGrid: document.getElementById('table-grid'),
    selectAll: document.getElementById('select-all'),
    clearAll: document.getElementById('clear-all'),
    qCount: document.getElementById('question-count'),
    timeLimit: document.getElementById('time-limit'),
    rangeMax: document.getElementById('range-max'),
    startBtn: document.getElementById('start-btn'),
    score: document.getElementById('score'),
    progressWrap: document.getElementById('progress-wrap'),
    progress: document.getElementById('progress'),
    timerWrap: document.getElementById('timer-wrap'),
    timer: document.getElementById('timer'),
    a: document.getElementById('a'),
    b: document.getElementById('b'),
    feedback: document.getElementById('feedback'),
    choices: document.getElementById('choices'),
    quit: document.getElementById('quit'),
    skip: document.getElementById('skip'),
    summary: document.getElementById('summary'),
    mistakes: document.getElementById('mistakes'),
    retry: document.getElementById('retry'),
    practiceHard: document.getElementById('practice-hard'),
    toStart: document.getElementById('to-start'),
    live: document.getElementById('live'),
  };

  const STATE = {
    selectedTables: new Set([1,2,3,4,5,6,7,8,9,10]),
    rangeMax: 10,
    totalQuestions: 50, // or 'infinite'
    timeLimit: 180, // seconds or null
    current: null, // {a,b,answer}
    asked: 0,
    correct: 0,
    mistakes: [], // {a,b,correct,answer}
    timerId: null,
    timeLeft: 0,
    ended: false,
    choicesCount: 4,
  };

  const STORAGE_KEY = 'kertotaulupeli:v2';

  function saveSettings(){
    try{
      const data = {
        selected: [...STATE.selectedTables],
        rangeMax: STATE.rangeMax,
        q: STATE.totalQuestions,
        t: STATE.timeLimit ?? 'none',
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }catch{}
  }
  function loadSettings(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(!raw) return;
      const data = JSON.parse(raw);
      if(Array.isArray(data.selected)){
        STATE.selectedTables = new Set(data.selected.filter(n => n>=1 && n<=12));
      }
      if([10,12].includes(data.rangeMax)) STATE.rangeMax = data.rangeMax;
      if(["10","20","30","50","infinite",10,20,30,50].includes(data.q)) STATE.totalQuestions = data.q;
      if([null,60,120,180,"none","60","120","180"].includes(data.t)) STATE.timeLimit = (data.t==="none"?null:parseInt(data.t,10));
    }catch{}
  }

  function el(tag, attrs={}, children=[]) {
    const e = document.createElement(tag);
    for (const [k,v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k === 'dataset') {
        for (const [dk,dv] of Object.entries(v)) e.dataset[dk] = dv;
      } else if (k.startsWith('data-')) {
        e.setAttribute(k, v);
      } else if (k.startsWith('on') && typeof v === 'function') {
        e.addEventListener(k.slice(2), v);
      } else if (v === true) {
        e.setAttribute(k, k);
      } else if (v !== false && v != null) {
        e.setAttribute(k, v);
      }
    }
    for (const c of [].concat(children)) {
      if (c == null) continue;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return e;
  }

  function speakLive(text){
    els.live.textContent = text;
  }

  function show(screen){
    for (const id of ['start','game','end']) {
      const s = els[id];
      if (!s) continue;
      if (id+"-screen" === screen.id) {
        s.hidden = false; s.classList.add('active');
      } else { s.hidden = true; s.classList.remove('active'); }
    }
  }

  function buildTables(){
    els.tableGrid.innerHTML = '';
    for(let n=1;n<=10;n++){
      const btn = el('button',{
        class:'table-btn' + (STATE.selectedTables.has(n)?' selected':''),
        'aria-pressed': STATE.selectedTables.has(n),
      }, [String(n), el('span',{class:'badge', hidden:true}, '✔')]);
      btn.addEventListener('click', () => {
        if(STATE.selectedTables.has(n)) STATE.selectedTables.delete(n); else STATE.selectedTables.add(n);
        btn.classList.toggle('selected');
        btn.setAttribute('aria-pressed', STATE.selectedTables.has(n));
        saveSettings();
      });
      els.tableGrid.appendChild(btn);
    }
  }

  function readControls(){
    const qv = els.qCount.value;
    STATE.totalQuestions = (qv === 'infinite') ? 'infinite' : parseInt(qv,10);
    const tv = els.timeLimit.value;
    STATE.timeLimit = (tv === 'none') ? null : parseInt(tv,10);
    STATE.rangeMax = parseInt(els.rangeMax.value,10);
  }

  function formatTime(sec){
    const m = Math.floor(sec/60), s = sec%60;
    return `${m}:${String(s).padStart(2,'0')}`;
  }

  function maxProduct(){
    const maxTable = Math.max(...STATE.selectedTables, 10);
    return maxTable * STATE.rangeMax;
  }

  function makeChoices(correct, a, b){
    const set = new Set([correct]);
    const maxP = Math.max(12, maxProduct());
    const near = Math.max(2, Math.round(correct * 0.25));
    while(set.size < STATE.choicesCount){
      const r = Math.random();
      let cand;
      if(r < 0.5){
        const delta = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random()*near));
        cand = correct + delta;
      } else if (r < 0.8){
        const bb = Math.max(1, Math.min(STATE.rangeMax, b + (Math.random()<0.5?-1:1) * (1+Math.floor(Math.random()*2))));
        cand = a * bb;
      } else {
        const aa = 1 + Math.floor(Math.random()*Math.max(10, a));
        const bb = 1 + Math.floor(Math.random()*STATE.rangeMax);
        cand = aa * bb;
      }
      if(cand > 0 && cand <= maxP) set.add(cand);
    }
    const arr = [...set];
    for(let i=arr.length-1;i>0;i--){
      const j = Math.floor(Math.random()*(i+1));
      [arr[i],arr[j]] = [arr[j],arr[i]];
    }
    return arr;
  }

  function nextProblem(){
    const tables = [...STATE.selectedTables];
    if(tables.length === 0){
      tables.push(1);
    }
    const a = tables[Math.floor(Math.random()*tables.length)];
    const b = 1 + Math.floor(Math.random()*STATE.rangeMax);
    STATE.current = { a, b, answer: a*b };
    els.a.textContent = a;
    els.b.textContent = b;
    els.feedback.textContent = '';
    const options = makeChoices(STATE.current.answer, a, b);
    els.choices.innerHTML = '';
    options.forEach(val => {
      const btn = el('button', { class: 'choice', 'data-val': String(val), 'aria-label': `${val}` }, String(val));
      btn.addEventListener('click', () => submitAnswer(val, btn));
      els.choices.appendChild(btn);
    });
  }

  function startTimer(){
    if(!STATE.timeLimit){ els.timerWrap.hidden = true; return; }
    els.timerWrap.hidden = false;
    STATE.timeLeft = typeof STATE.timeLimit === 'string' ? parseInt(STATE.timeLimit,10) : STATE.timeLimit;
    els.timer.textContent = formatTime(STATE.timeLeft);
    clearInterval(STATE.timerId);
    STATE.timerId = setInterval(() => {
      if(STATE.ended) return;
      STATE.timeLeft -= 1;
      els.timer.textContent = formatTime(Math.max(0, STATE.timeLeft));
      if(STATE.timeLeft <= 0){
        endGame('Aika loppui!');
      }
    }, 1000);
  }

  function startGame(){
    STATE.ended = false;
    STATE.asked = 0;
    STATE.correct = 0;
    STATE.mistakes = [];
    readControls();
    els.score.textContent = '0';
    els.progressWrap.hidden = (STATE.totalQuestions === 'infinite');
    if(STATE.totalQuestions !== 'infinite'){
      els.progress.textContent = `0/${STATE.totalQuestions}`;
    }
    startTimer();
    show(els.game);
    nextProblem();
  }

  function submitAnswer(userValue, buttonEl){
    if(!STATE.current || STATE.ended) return;
    const user = parseInt(userValue,10);
    const {a,b,answer} = STATE.current;
    const correct = user === answer;
    STATE.asked += 1;
    if(correct){
      STATE.correct += 1;
      els.feedback.className = 'feedback ok';
      els.feedback.textContent = 'Oikein!';
      speakLive(`${a} kertaa ${b} on ${answer}. Oikein.`);
      if(buttonEl) buttonEl.classList.add('correct');
    } else {
      els.feedback.className = 'feedback bad';
      els.feedback.textContent = `Väärin. Oikea vastaus on ${answer}.`;
      speakLive(`Väärin. Oikea vastaus on ${answer}.`);
      STATE.mistakes.push({a,b,correct:answer, answer:user});
      const card = document.querySelector('.card.focus');
      card.classList.remove('shake');
      void card.offsetWidth; 
      card.classList.add('shake');
      if(buttonEl) buttonEl.classList.add('wrong');
      const correctBtn = els.choices.querySelector(`[data-val="${answer}"]`);
      if(correctBtn) correctBtn.classList.add('correct');
    }
    els.score.textContent = String(STATE.correct);
    if(STATE.totalQuestions !== 'infinite'){
      els.progress.textContent = `${Math.min(STATE.asked, STATE.totalQuestions)}/${STATE.totalQuestions}`;
    }

    const reachedCount = STATE.totalQuestions !== 'infinite' && STATE.asked >= STATE.totalQuestions;
    if(reachedCount){
      setTimeout(() => endGame(), correct ? 450 : 900);
      return;
    }
    setTimeout(nextProblem, correct ? 450 : 900);
  }

  function endGame(reason){
    STATE.ended = true;
    clearInterval(STATE.timerId);

    const total = STATE.totalQuestions === 'infinite' ? STATE.asked : STATE.totalQuestions;
    const correct = STATE.correct;
    const pct = total ? Math.round(100*correct/total) : 0;
    const timeInfo = STATE.timeLimit ? ` Aika: ${formatTime((typeof STATE.timeLimit==='number'?STATE.timeLimit:parseInt(STATE.timeLimit,10))-(STATE.timeLeft||0))}.` : '';
    els.summary.textContent = `${reason? reason + ' ': ''}Oikein: ${correct}/${total} (${pct}%).${timeInfo}`;

    els.mistakes.innerHTML = '';
    if(STATE.mistakes.length){
      for(const m of STATE.mistakes){
        const li = el('li',{}, [`${m.a} × ${m.b} = ${m.correct} (vastaus: ${Number.isFinite(m.answer)?m.answer:'—'})`]);
        els.mistakes.appendChild(li);
      }
    } else {
      els.mistakes.appendChild(el('li',{},['Hienoa! Ei virheitä.']));
    }

    show(els.end);
    saveSettings();
  }

  function toStart(){ show(els.start); }

  function init(){
    loadSettings();
    els.qCount.value = STATE.totalQuestions === 'infinite' ? 'infinite' : String(STATE.totalQuestions);
    els.timeLimit.value = STATE.timeLimit ? String(STATE.timeLimit) : 'none';
    els.rangeMax.value = String(STATE.rangeMax);
    buildTables();

    els.selectAll.addEventListener('click', () => {
      STATE.selectedTables = new Set([1,2,3,4,5,6,7,8,9,10]);
      buildTables();
      saveSettings();
    });
    els.clearAll.addEventListener('click', () => {
      STATE.selectedTables.clear();
      buildTables();
      saveSettings();
    });
    els.startBtn.addEventListener('click', startGame);
    els.quit.addEventListener('click', () => endGame('Peli lopetettu.'));
    els.skip.addEventListener('click', () => {
      if(STATE.current){
        const {a,b,answer} = STATE.current;
        STATE.asked += 1;
        STATE.mistakes.push({a,b,correct:answer, answer: NaN});
        if(STATE.totalQuestions !== 'infinite'){
          els.progress.textContent = `${Math.min(STATE.asked, STATE.totalQuestions)}/${STATE.totalQuestions}`;
        }
        nextProblem();
      }
    });
    els.retry.addEventListener('click', () => { show(els.start); startGame(); });
    els.practiceHard.addEventListener('click', () => {
      if(STATE.mistakes.length){
        const set = new Set(STATE.mistakes.map(m => m.a));
        STATE.selectedTables = set;
        buildTables();
      }
      show(els.start);
    });
    els.toStart.addEventListener('click', toStart);

    setTimeout(() => speakLive('Valitse kertotaulut ja aloita peli.'), 400);
  }

  document.addEventListener('DOMContentLoaded', init);
})();

