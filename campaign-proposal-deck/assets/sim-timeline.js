/* SimTimeline — 체험 시뮬레이션 진행 엔진 (3D 장면과 DOM HUD를 같은 시계로 묶는다)
   const sim = SimTimeline({
     duration: 16,                       // 초(실제 조리 23분 → 16초로 압축 등)
     beats: [                            // 시각(초)마다 한 번 실행. 3D 상태 변경·사건·자막
       {at:0,   run:()=>{ A.level(9); B.level(9); caption('같은 레시피, 동시에 시작'); }},
       {at:6.5, run:()=>{ B.level(6); }},
       {at:8,   pause:'여기서 일반 레인지는 어떻게 될까요?'},   // 발표자가 청중에게 묻는 멈춤 지점(→로 재개)
       {at:9,   run:()=>{ A.foam(1); flash('넘쳤다!'); }},     // 사건 하나
     ],
     counters: [                         // 매 프레임 값 갱신: 숫자는 진행률 p(0~1)로 계산
       {el:'#watchA', value:p=>p*23, format:v=>mmss(v), until:1},
       {el:'#watchB', value:()=>0,  format:v=>mmss(v)},
     ],
     onEnd: ()=> showScoreboard(),        // 결과 비교표 + 메인 카피
     onReset: ()=> {...}                  // 장면 초기 상태로
   });
   키 처리: 덱의 → 핸들러에서 `if (sim.key()) return;` 를 먼저 호출한다.
     - 대기 중 → : 시작   - 진행 중 → : 끝으로 건너뛰기(결과표 즉시)   - 멈춤 지점 → : 재개
     - 끝난 뒤 → : false 반환(덱이 다음 장으로 넘어감)
   덱이 이 장을 떠날 때 sim.reset() 호출. */
(function(){
function SimTimeline({duration=16,beats=[],counters=[],onEnd,onReset,onProgress}={}){
  const els=counters.map(c=>({...c,node:typeof c.el==='string'?document.querySelector(c.el):c.el}));
  let state='idle',t=0,last=0,raf=0,done=new Set(),pausedAt=null;
  const api={get state(){return state;},get t(){return t;},
    start(){if(state!=='idle')return;state='run';last=performance.now();loop(last);},
    reset(){cancelAnimationFrame(raf);state='idle';t=0;done.clear();pausedAt=null;render();onReset&&onReset();},
    skip(){ // 남은 비트를 순서대로 즉시 실행하고 끝 상태로
      beats.forEach((b,i)=>{if(!done.has(i)&&!b.pause){done.add(i);b.run&&b.run(true);}});t=duration;render();finish();},
    resume(){if(state!=='pause')return;state='run';pausedAt=null;last=performance.now();document.dispatchEvent(new CustomEvent('sim:resume'));loop(last);},
    key(){if(state==='idle'){api.start();return true;} if(state==='pause'){api.resume();return true;} if(state==='run'){api.skip();return true;} return false;}
  };
  function render(){const p=Math.min(1,t/duration);els.forEach(c=>{const pp=c.until!=null?Math.min(p,c.until):p;const v=c.value(pp,t);if(c.node)c.node.textContent=c.format?c.format(v):Math.round(v).toLocaleString('ko-KR');});onProgress&&onProgress(p,t);}
  function finish(){cancelAnimationFrame(raf);state='end';onEnd&&onEnd();}
  function loop(now){if(state!=='run')return;const dt=Math.min(.1,(now-last)/1000);last=now;t=Math.min(duration,t+dt);
    for(let i=0;i<beats.length;i++){const b=beats[i];if(done.has(i)||b.at>t)continue;done.add(i);
      if(b.pause){state='pause';pausedAt=b;document.dispatchEvent(new CustomEvent('sim:pause',{detail:b.pause}));render();return;}
      b.run&&b.run(false);}
    render(); if(t>=duration){finish();return;} raf=requestAnimationFrame(loop);}
  render(); return api;
}
const mmss=s=>{s=Math.max(0,Math.round(s*60));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}; // 분 단위 값 → mm:ss
window.SimTimeline=SimTimeline; window.SimTimeline.mmss=mmss;
})();
