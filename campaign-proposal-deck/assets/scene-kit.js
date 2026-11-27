/* SceneKit — 발표 덱용 절차적 3D 모델링 도구 (Three.js r128 전용, 전역 THREE 필요)
   덱 HTML에 three.min.js 다음으로 인라인해서 쓴다. 단위는 cm(실측 치수 그대로 입력).
   핵심: stage(조명·환경광·그림자·카메라) / mat(재질 사전) / shape(둥근 상자·회전체·압출) /
         tex(캔버스 텍스처: 라벨·화면·노이즈) / fx(김·기포·입자·발광) / explode / hotspots / tween
   칭찬받은 원본 덱(3D 가스레인지·시뮬레이션)에서 검증된 기법을 일반화한 것. */
(function(){
const T = window.THREE; if(!T){ window.SceneKit=null; return; }
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = { inOut:t=>t*t*(3-2*t), out:t=>1-Math.pow(1-t,3), in:t=>t*t*t, back:t=>{const c=1.70158;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2);} };

/* ---------- 텍스처 ---------- */
function canvasTex(w,h,draw,{srgb=true,aniso=8}={}){
  const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d'); draw(x,w,h);
  const t=new T.CanvasTexture(c); if(srgb) t.encoding=T.sRGBEncoding; t.anisotropy=aniso; t.userData={canvas:c,ctx:x,redraw:(fn)=>{fn(x,w,h);t.needsUpdate=true;}}; return t;
}
const tex = {
  canvas: canvasTex,
  noise(base='#e8e3d9', specks=[['rgba(120,110,95,.35)',.55],['rgba(255,255,255,.6)',.3],['rgba(176,140,80,.4)',.15]], n=9000, size=1024){
    return canvasTex(size,size,(x,w,h)=>{x.fillStyle=base;x.fillRect(0,0,w,h);for(let i=0;i<n;i++){let r=Math.random(),acc=0,c=specks[0][0];for(const [col,p] of specks){acc+=p;if(r<acc){c=col;break;}}
      x.fillStyle=c;const s=Math.random()*2.2+.4;x.fillRect(Math.random()*w,Math.random()*h,s,s);}});
  },
  brushed(base='#c9ccd0', size=1024){ // 헤어라인 금속 결
    return canvasTex(size,64,(x,w,h)=>{x.fillStyle=base;x.fillRect(0,0,w,h);for(let k=0;k<900;k++){const a=Math.random()*.07;x.fillStyle=Math.random()<.5?`rgba(255,255,255,${a})`:`rgba(70,74,80,${a*.7})`;x.fillRect(0,Math.random()*h,w,Math.random()*1.4+.3);}});
  },
  /* 라벨·포장·화면 그리기: draw(ctx,w,h)에서 브랜드 컬러·글자·아이콘을 직접 그린다. 글꼴은 덱과 같은 한글 폰트. */
  label(w,h,draw){ return canvasTex(w,h,draw); },
  radial(inner='rgba(255,255,255,.6)', outer='rgba(255,255,255,0)', size=64){
    return canvasTex(size,size,(x,w)=>{const g=x.createRadialGradient(w/2,w/2,1,w/2,w/2,w/2);g.addColorStop(0,inner);g.addColorStop(1,outer);x.fillStyle=g;x.fillRect(0,0,w,w);},{srgb:false});
  }
};

/* ---------- 재질 ---------- */
const S=o=>new T.MeshStandardMaterial(o), P=o=>new T.MeshPhysicalMaterial(o);
const mat = {
  glass:(c=0xb6b8bc)=>P({color:c,roughness:.12,metalness:0,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:.6}),
  clear:(c=0xffffff,op=.35)=>P({color:c,roughness:.05,metalness:0,transparent:true,opacity:op,clearcoat:1,envMapIntensity:1,depthWrite:false}),
  frosted:(c=0xf3f5f7)=>P({color:c,roughness:.55,transmission:0,transparent:true,opacity:.85,clearcoat:.4}),
  chrome:()=>S({color:0xffffff,metalness:1,roughness:.1}),
  steel:(map)=>S({color:0xe9ebee,metalness:1,roughness:.24,map:map||null}),
  brushed:()=>S({color:0xffffff,metalness:.9,roughness:.32,map:tex.brushed()}),
  plastic:(c=0xffffff,rough=.35)=>S({color:c,metalness:0,roughness:rough}),
  matte:(c=0x1e1f22)=>S({color:c,metalness:.15,roughness:.7,envMapIntensity:.25}),
  rubber:(c=0x18191b)=>S({color:c,metalness:0,roughness:.9,envMapIntensity:.15}),
  ceramic:(c=0xf3f2ee)=>S({color:c,roughness:.3}),
  paper:(map)=>S({map,roughness:.75,metalness:0}),
  print:(map)=>S({map,roughness:.35,metalness:0,transparent:true}),           // 병 라벨·패키지 인쇄
  liquid:(c=0xf2efe6,op=.92)=>P({color:c,roughness:.08,clearcoat:1,transparent:true,opacity:op}),
  screen:(map)=>new T.MeshBasicMaterial({map,toneMapped:false}),               // 폰·디스플레이 화면(항상 밝게)
  glow:(c=0x2f63f2,op=.8)=>new T.MeshBasicMaterial({color:c,transparent:true,opacity:op,depthWrite:false,side:T.DoubleSide}),
  shadowOnly:(op=.22)=>new T.ShadowMaterial({opacity:op})
};

/* ---------- 형태 ---------- */
function mesh(g,m,{cast=true,receive=true}={}){const o=new T.Mesh(g,m);o.castShadow=cast;o.receiveShadow=receive;return o;}
function roundedRectShape(w,h,r){const s=new T.Shape(),x=-w/2,y=-h/2;r=Math.min(r,w/2,h/2);
  s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
const shape = {
  box:(w,h,d,m)=>mesh(new T.BoxGeometry(w,h,d),m),
  /* 가전 몸체·폰·카드: 모서리 반경 r, 측면 베벨 bevel. 앞면은 +z */
  roundedBox(w,h,d,r,m,bevel=Math.min(.6,r*.4)){
    const g=new T.ExtrudeGeometry(roundedRectShape(w-bevel*2,h-bevel*2,Math.max(.01,r-bevel)),{depth:d-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:4,curveSegments:16});
    g.translate(0,0,-(d-bevel*2)/2); g.computeVertexNormals(); return mesh(g,m);
  },
  cyl:(r,h,m,seg=56,rTop)=>mesh(new T.CylinderGeometry(rTop??r,r,h,seg),m),
  /* 병·컵·냄비·버튼: 단면 [[반지름,높이],...] 아래→위. 실제 제품 사진의 실루엣을 따서 점을 찍는다 */
  lathe(profile,m,seg=96){const pts=profile.map(([r,y])=>new T.Vector2(Math.max(0.001,r),y));return mesh(new T.LatheGeometry(pts,seg),m);},
  /* 2D 외곽선(로고·손잡이·브래킷)을 두께 d로 */
  extrude(points,d,m,bevel=.2){const s=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));const g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3});g.translate(0,0,-d/2);return mesh(g,m);},
  tube(points,r,m,seg=64){const c=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));return mesh(new T.TubeGeometry(c,seg,r,12,false),m);},
  torus:(R,r,m,arc=Math.PI*2)=>mesh(new T.TorusGeometry(R,r,12,96,arc),m),
  sphere:(r,m)=>mesh(new T.SphereGeometry(r,48,32),m),
  /* 라벨을 원통 일부에 감기: 병 라벨, 캔 인쇄 */
  wrap(r,h,map,arc=Math.PI*.9,start=-arc/2){const g=new T.CylinderGeometry(r,r,h,96,1,true,start,arc);return mesh(g,mat.print(map),{cast:false});},
  plane:(w,h,m)=>mesh(new T.PlaneGeometry(w,h),m,{cast:false})
};

/* ---------- 무대 ---------- */
function stage(el,{exposure=.9,bg=null,floor='shadow',env=['#ffffff','#f4efe6','#dde6f2','#4c4943'],fov=30,views={},view=null,orbit=true,shadows=true}={}){
  const cv=document.createElement('canvas'); cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block';
  let R; try{R=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:!bg,preserveDrawingBuffer:true});}catch(e){return null;}
  if(getComputedStyle(el).position==='static') el.style.position='relative';
  el.prepend(cv);
  R.outputEncoding=T.sRGBEncoding; R.toneMapping=T.ACESFilmicToneMapping; R.toneMappingExposure=exposure;
  R.shadowMap.enabled=shadows; R.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(); if(bg) scene.background=new T.Color(bg);
  const cam=new T.PerspectiveCamera(fov,1,1,2000);
  // 스튜디오 환경광: 밝은 평면 몇 장을 PMREM으로 구워 금속·유리 반사를 만든다
  const pm=new T.PMREMGenerator(R), es=new T.Scene(); es.background=new T.Color(0x8d8b86);
  const pl=(w,h,x,y,z,c)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);es.add(m);};
  pl(80,30,0,60,0,env[0]);pl(50,40,-70,30,30,env[1]);pl(50,40,70,25,-40,env[2]);pl(300,300,0,-50,0,env[3]);
  scene.environment=pm.fromScene(es,.04).texture;
  scene.add(new T.HemisphereLight(0xffffff,0x8a8378,.35));
  const key=new T.DirectionalLight(0xfff6ea,1.05); key.position.set(-35,75,45); key.castShadow=shadows; key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-80,right:80,top:80,bottom:-80,near:10,far:300}); key.shadow.bias=-.0004; key.shadow.normalBias=.03; scene.add(key);
  const fill=new T.DirectionalLight(0xdfe8ff,.35); fill.position.set(40,30,-30); scene.add(fill);
  const rim=new T.DirectionalLight(0xffffff,.45); rim.position.set(10,40,-80); scene.add(rim);
  if(floor==='shadow'){const f=shape.plane(600,600,mat.shadowOnly());f.rotation.x=-Math.PI/2;f.receiveShadow=true;scene.add(f);}
  else if(floor){const f=shape.plane(600,600,floor);f.rotation.x=-Math.PI/2;f.receiveShadow=true;scene.add(f);}

  // 카메라: views={이름:{t:[x,y,z], r:거리, phi:위아래(0=정수리), th:좌우}} 사이를 부드럽게 이동
  const V=Object.assign({default:{t:[0,10,0],r:120,phi:1.0,th:-.4}},views);
  const v0=V[view||Object.keys(V)[Object.keys(V).length>1?1:0]];
  const cur={t:new T.Vector3(...v0.t),r:v0.r*1.25,phi:v0.phi+.15,th:v0.th-.35}, goal={t:new T.Vector3(...v0.t),r:v0.r,phi:v0.phi,th:v0.th};
  let spin=false, drag=null, active=false, last=performance.now(); const ticks=[];
  if(orbit){cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};spin=false;try{cv.setPointerCapture(e.pointerId);}catch(_){}});
    cv.addEventListener('pointermove',e=>{if(!drag)return;goal.th-=(e.clientX-drag.x)*.006;goal.phi=Math.max(.05,Math.min(1.45,goal.phi-(e.clientY-drag.y)*.005));drag={x:e.clientX,y:e.clientY};});
    const end=()=>{drag=null;};cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);}
  function resize(){const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(el); resize();
  const v3=new T.Vector3();
  function project(p){const v=(p.isVector3?p:v3.set(...p)).clone().project(cam);return {x:(v.x*.5+.5)*el.clientWidth,y:(-v.y*.5+.5)*el.clientHeight,behind:v.z>1};}
  function frame(tm){if(!active)return;requestAnimationFrame(frame);const dt=Math.min(.05,(tm-last)/1000);last=tm;const sec=tm/1000;
    if(spin&&!drag)goal.th+=dt*.15;const k=reduce?1:Math.min(1,dt*4.5);
    cur.t.lerp(goal.t,k);cur.r+=(goal.r-cur.r)*k;cur.phi+=(goal.phi-cur.phi)*k;cur.th+=(goal.th-cur.th)*k;
    cam.position.set(cur.t.x+cur.r*Math.sin(cur.phi)*Math.sin(cur.th),cur.t.y+cur.r*Math.cos(cur.phi),cur.t.z+cur.r*Math.sin(cur.phi)*Math.cos(cur.th));cam.lookAt(cur.t);
    for(const f of ticks) f(dt,sec); R.render(scene,cam);}
  const api={R,scene,cam,el,canvas:cv,views:V,
    add(...o){scene.add(...o);return o[0];},
    onTick(f){ticks.push(f);return api;},
    view(n,instant){const v=V[n];if(!v)return;goal.t.set(...v.t);goal.r=v.r;goal.phi=v.phi;goal.th=v.th;spin=false;if(instant||reduce){cur.t.copy(goal.t);Object.assign(cur,{r:v.r,phi:v.phi,th:v.th});}},
    spin(b=true){spin=b&&!reduce;},
    start(){if(active)return;active=true;last=performance.now();requestAnimationFrame(frame);},   // 슬라이드가 보일 때만
    stop(){active=false;},
    renderOnce(){for(const f of ticks)f(0,performance.now()/1000);R.render(scene,cam);},
    resize, project,
    /* 모델 크기에 맞춰 카메라를 자동으로 잡는다. fill: 화면 높이·너비 중 모델이 차지할 비율(0.6 = 60%).
       name을 주면 그 이름의 view로 저장해 api.view(name)으로 다시 부를 수 있다. offset:[x,y]는 화면 비율로 모델을 옮김(오른쪽에 두려면 [-.15,0]) */
    frame(obj,{fill=.6,phi,th,name='auto',instant=false,offset=[0,0]}={}){
      const box=new T.Box3().setFromObject(obj); if(box.isEmpty())return;
      const c=box.getCenter(new T.Vector3()), sz=box.getSize(new T.Vector3());
      const P=phi??goal.phi, H=th??goal.th, vf=cam.fov*Math.PI/180, hf=2*Math.atan(Math.tan(vf/2)*cam.aspect);
      // 카메라 방향에서 본 투영 크기: 상자 꼭짓점 8개를 시선 좌표로 돌려 폭·높이를 잰다
      const dir=new T.Vector3(Math.sin(P)*Math.sin(H),Math.cos(P),Math.sin(P)*Math.cos(H)).normalize();
      const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),dir).normalize(); if(right.lengthSq()<1e-6)right.set(1,0,0);
      const up=new T.Vector3().crossVectors(dir,right).normalize();
      let w=0,h=0,dep=0;[0,1].forEach(i=>[0,1].forEach(j=>[0,1].forEach(k=>{const p=new T.Vector3(i?box.max.x:box.min.x,j?box.max.y:box.min.y,k?box.max.z:box.min.z).sub(c);
        w=Math.max(w,Math.abs(p.dot(right)));h=Math.max(h,Math.abs(p.dot(up)));dep=Math.max(dep,Math.abs(p.dot(dir)));})));
      const r=Math.max(h/(Math.tan(vf/2)*fill), w/(Math.tan(hf/2)*fill))+dep;
      const t=c.clone().addScaledVector(right,-offset[0]*2*r*Math.tan(hf/2)).addScaledVector(up,-offset[1]*2*r*Math.tan(vf/2));
      V[name]={t:[t.x,t.y,t.z],r,phi:P,th:H}; api.view(name,instant); return V[name];
    }};
  return api;
}

/* ---------- 효과 ---------- */
const fx = {
  /* 김·연기: anchor()가 돌려주는 위치 위로 피어오름. strength(0~1)을 바꿔 세기 조절 */
  steam(stage,anchor,{n=18,spread=4,rise=16,size=[4,14],opacity=.55}={}){
    const m=new T.SpriteMaterial({map:tex.radial(),transparent:true,depthWrite:false});
    const ps=Array.from({length:n},(_,k)=>{const s=new T.Sprite(m.clone());s.userData={ph:k/n,a:Math.random()*6.28};stage.scene.add(s);return s;});
    const api={strength:0};
    stage.onTick((dt,sec)=>{const p=anchor();ps.forEach(s=>{const on=api.strength>.05&&!reduce;s.visible=on;if(!on)return;const f=(sec*.18+s.userData.ph)%1;
      s.position.set(p.x+Math.cos(s.userData.a)*(spread+f*3),p.y+f*rise,p.z+Math.sin(s.userData.a)*(spread+f*3));const z=size[0]+f*(size[1]-size[0]);s.scale.set(z,z,1);
      s.material.opacity=opacity*api.strength*Math.sin(f*Math.PI);});});
    return api;
  },
  /* 입자 방출기: 동전·물방울·기포·반짝이·알약 등. make()가 메시 하나를 만든다. gravity<0이면 위로 뜸(기포) */
  emitter(stage,make,{max=60,rate=20,origin=()=>new T.Vector3(),vel=()=>new T.Vector3((Math.random()-.5)*8,12+Math.random()*6,(Math.random()-.5)*8),gravity=-30,life=2.2,spin=3,floorY=null}={}){
    const pool=Array.from({length:max},()=>{const o=make();o.visible=false;o.userData.v=new T.Vector3();o.userData.t=0;o.userData.w=new T.Vector3();stage.scene.add(o);return o;});
    let acc=0; const api={on:false,rate,burst(n){for(let i=0;i<n;i++)spawn();},count:0};
    function spawn(){const o=pool.find(p=>!p.visible);if(!o)return;o.visible=true;o.position.copy(origin());o.userData.v.copy(vel());o.userData.t=0;o.userData.w.set(Math.random()*spin,Math.random()*spin,Math.random()*spin);api.count++;}
    stage.onTick(dt=>{if(api.on&&!reduce){acc+=dt*api.rate;while(acc>1){spawn();acc--;}}
      pool.forEach(o=>{if(!o.visible)return;const u=o.userData;u.t+=dt;u.v.y+=gravity*dt;o.position.addScaledVector(u.v,dt);o.rotation.x+=u.w.x*dt;o.rotation.y+=u.w.y*dt;
        if(floorY!=null&&o.position.y<floorY){o.position.y=floorY;u.v.set(0,0,0);u.w.set(0,0,0);}
        if(u.t>life&&floorY==null)o.visible=false;});});
    api.clear=()=>pool.forEach(o=>o.visible=false);
    return api;
  },
  /* 발광 점(LED·신호): 깜빡이는 구 + 포인트라이트 */
  glowDot(stage,pos,{color=0xd7000f,r=.8,light=true}={}){const d=shape.sphere(r,new T.MeshBasicMaterial({color}));d.castShadow=false;d.position.set(...pos);stage.scene.add(d);
    let L=null;if(light){L=new T.PointLight(color,0,30,2);L.position.copy(d.position);stage.scene.add(L);}
    const api={level:1};stage.onTick((dt,s)=>{const k=api.level*(reduce?1:.75+.25*Math.sin(s*6));d.scale.setScalar(.6+.4*k);if(L)L.intensity=k*1.2;d.visible=api.level>.02;});return api;},
  /* 두 점 사이 아치형 점선 + 흐르는 신호 점: 앱 → 기기, 계좌 → 앱 같은 '원인→결과' 연결 */
  signal(stage,a,b,{color=0x1a1a1a,dot=0xd7000f,height=12,n=5,speed=.35}={}){
    const NP=40,g=new T.BufferGeometry().setFromPoints(Array.from({length:NP},()=>new T.Vector3()));
    const line=new T.Line(g,new T.LineDashedMaterial({color,dashSize:1.1,gapSize:.8,transparent:true,opacity:0}));stage.scene.add(line);
    const dots=Array.from({length:n},()=>{const d=shape.sphere(.7,new T.MeshBasicMaterial({color:dot}));d.visible=false;stage.scene.add(d);return d;});
    const o=new T.Vector3(),arc=(A,B,f,out)=>out.lerpVectors(A,B,f).setY(out.y+Math.sin(f*Math.PI)*height);
    const api={on:0};
    stage.onTick((dt,s)=>{const A=a(),B=b();const pp=g.attributes.position;for(let i=0;i<NP;i++){arc(A,B,i/(NP-1),o);pp.setXYZ(i,o.x,o.y,o.z);}pp.needsUpdate=true;line.computeLineDistances();
      line.material.opacity=.7*api.on;dots.forEach((d,i)=>{d.visible=api.on>.5&&!reduce;if(!d.visible)return;const f=(s*speed+i/n)%1;arc(A,B,f,d.position);d.scale.setScalar(.6+.6*Math.sin(f*Math.PI));});});
    return api;
  }
};

/* 제형 보여 주기: 펌프·스포이드에서 방울이 떨어져(늘어졌다가 떨어짐) 표면에 닿으면 윤기 있게 퍼진다.
   from()/to()는 Vector3를 돌려주는 함수. api.drop()으로 한 방울. 퍼진 자국은 spreadLife초 동안 남았다 옅어진다. */
fx.droplet=function(stage,from,to,{color=0xf6e2b8,size=1.1,fall=.55,spreadTo=4.5,spreadLife=3,gloss=1,opacity=.55}={}){
  // 반투명 제형: 빛이 비치고 가장자리만 반짝이게. 진한 크림이면 opacity를 .85 정도로 올린다
  const m=new T.MeshPhysicalMaterial({color,roughness:.03,metalness:0,clearcoat:1,clearcoatRoughness:.02,transparent:true,opacity,depthWrite:false,envMapIntensity:1.8*gloss,ior:1.4});
  const d=new T.Mesh(new T.SphereGeometry(size,32,24),m);d.visible=false;d.castShadow=true;stage.scene.add(d);
  const sp=new T.Mesh(new T.CircleGeometry(1,48),m.clone());sp.rotation.x=-Math.PI/2;sp.visible=false;stage.scene.add(sp);
  let t=-1,st=-1;const api={drop(){t=0;},get busy(){return t>=0;}};
  stage.onTick(dt=>{if(t>=0){t+=dt;const A=from(),B=to();
      if(t<.35){d.visible=true;d.position.copy(A);const k=t/.35;d.scale.set(.7+.3*k,.6+.9*k,.7+.3*k);}           // 맺힘
      else{const k=Math.min(1,(t-.35)/fall);d.position.lerpVectors(A,B,k*k);d.scale.set(.85,1.3-.3*k,.85);
        if(k>=1){d.visible=false;t=-1;st=0;sp.position.copy(B).add(new T.Vector3(0,.05,0));}}}
    if(st>=0){st+=dt;const k=Math.min(1,st/.6);const e=1-Math.pow(1-k,3);sp.visible=true;sp.scale.setScalar(.3+e*spreadTo);
      sp.material.opacity=opacity*1.1*Math.max(0,1-Math.max(0,st-.6)/spreadLife);if(st>.6+spreadLife){sp.visible=false;st=-1;}}});
  return api;
};

/* ---------- 분해 ---------- */
/* parts=[{obj, off:[dx,dy,dz], rot:[rx,ry,rz]?, delay:0~.5}] → set(true/false)로 부드럽게 펼치고 접기 */
function explode(stage,parts,{speed=3.2}={}){
  parts.forEach(p=>{p.base=p.obj.position.clone();p.baseR=p.obj.rotation.clone();});
  let goal=0,v=0;const api={set(on){goal=on?1:0;},get value(){return v;}};
  stage.onTick(dt=>{v+=(goal-v)*Math.min(1,dt*(reduce?60:speed));parts.forEach(p=>{const d=p.delay||0;const e=ease.inOut(Math.max(0,Math.min(1,(v-d)/(1-d))));
    p.obj.position.set(p.base.x+p.off[0]*e,p.base.y+p.off[1]*e,p.base.z+p.off[2]*e);
    if(p.rot)p.obj.rotation.set(p.baseR.x+p.rot[0]*e,p.baseR.y+p.rot[1]*e,p.baseR.z+p.rot[2]*e);});});
  return api;
}

/* ---------- 3D 위치에 붙는 DOM 라벨 ---------- */
/* items=[{el, at:()=>Vector3|[x,y,z], show:()=>bool, side:'auto'|'left'|'right'}] — 라벨은 position:absolute;left:0;top:0 인 요소.
   avoid:true(기본)면 ① 화면 오른쪽 절반의 점은 라벨을 오른쪽, 왼쪽 절반은 왼쪽으로 뻗고 ② 라벨끼리 세로로 겹치면 밀어내고
   ③ 화면(pad) 밖으로 나가지 않게 가둔다. 라벨과 점 사이 연결선은 leader:true일 때 SVG로 그린다.
   label 요소 안에 '.dot' 자식이 있으면 그것을 앵커 점으로 쓰지 않고, 연결선 끝에 점을 따로 그린다. */
function hotspots(stage,items,{avoid=true,pad=16,gap=8,offset=28,leader=true,lineColor='rgba(20,20,20,.55)'}={}){
  const host=stage.el; let svg=null;
  if(leader){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';host.appendChild(svg);}
  const lines=items.map(()=>{if(!svg)return null;const g=document.createElementNS(svg.namespaceURI,'g');g.innerHTML=`<line stroke="${lineColor}" stroke-width="1.2"/><circle r="3.5" fill="#d7000f" stroke="#fff" stroke-width="1.5"/>`;svg.appendChild(g);return g;});
  stage.onTick(()=>{
    const W=host.clientWidth,H=host.clientHeight;
    const L=items.map((it,i)=>{const p=stage.project(typeof it.at==='function'?it.at():it.at);const on=(it.show?it.show():true)&&!p.behind;
      const w=it.el.offsetWidth,h=it.el.offsetHeight;const side=it.side&&it.side!=='auto'?it.side:(p.x>W/2?'right':'left');
      let x=avoid?(side==='right'?p.x+offset:p.x-offset-w):p.x, y=avoid?p.y-h/2:p.y;return {it,i,p,on,w,h,x,y,side};});
    if(avoid){
      ['left','right'].forEach(sd=>{const col=L.filter(l=>l.on&&l.side===sd).sort((a,b)=>a.y-b.y);
        for(let k=1;k<col.length;k++){const a=col[k-1],b=col[k];if(b.y<a.y+a.h+gap)b.y=a.y+a.h+gap;}
        const last=col[col.length-1];if(last&&last.y+last.h>H-pad){let sh=last.y+last.h-(H-pad);for(let k=col.length-1;k>=0;k--){col[k].y-=sh;if(k>0){const room=col[k].y-(col[k-1].y+col[k-1].h+gap);sh=room<0?-room:0;}}}
        col.forEach(l=>{l.y=Math.max(pad,Math.min(H-pad-l.h,l.y));});});
      L.forEach(l=>{l.x=Math.max(pad,Math.min(W-pad-l.w,l.x));});
    }
    L.forEach(l=>{l.it.el.style.transform=`translate(${Math.round(l.x)}px,${Math.round(l.y)}px)`;l.it.el.style.opacity=l.on?1:0;
      const g=lines[l.i];if(!g)return;g.style.opacity=l.on&&avoid?1:0;const ln=g.firstChild,dot=g.lastChild;
      const ex=l.side==='right'?l.x:l.x+l.w, ey=l.y+l.h/2;ln.setAttribute('x1',l.p.x);ln.setAttribute('y1',l.p.y);ln.setAttribute('x2',ex);ln.setAttribute('y2',ey);dot.setAttribute('cx',l.p.x);dot.setAttribute('cy',l.p.y);});
  });
}

/* ---------- 트윈 ---------- */
function tween(ms,fn,{e=ease.inOut,done}={}){const t0=performance.now();return new Promise(res=>{function f(t){const k=Math.min(1,(t-t0)/(reduce?1:ms));fn(e(k));if(k<1)requestAnimationFrame(f);else{done&&done();res();}}requestAnimationFrame(f);});}

window.SceneKit={stage,mat,shape,tex,fx,explode,hotspots,tween,ease,THREE:T};
})();
