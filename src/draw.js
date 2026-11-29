'use strict';

const fontStyle=getComputedStyle(document.documentElement);
const cockpitFonts={sans:fontStyle.getPropertyValue('--sans').trim(),mono:fontStyle.getPropertyValue('--mono').trim()};
const Visor = (() => {
  const {add,sub,scale,dot,norm,unit,clamp}=Flight;
  const starRandom=Flight.seedStream(8180);
  const stars=Array.from({length:1500},()=>{
    const z=2*starRandom()-1,azimuth=2*Math.PI*starRandom(),radius=Math.sqrt(1-z*z);
    const brightness=starRandom();
    return {x:radius*Math.cos(azimuth),y:radius*Math.sin(azimuth),z,brightness,
      size:1.24+.59*brightness,color:brightness>.94?'#e4eff8':brightness>.72?'#c3d6e5':'#98afbf'};
  });
  const half=Flight.half,edges=[];
  for(let axis=0;axis<3;axis++)for(const j of [-1,1])for(const k of [-1,1]){
    const a=[0,0,0],b=[0,0,0];a[axis]=-half[axis];b[axis]=half[axis];
    a[(axis+1)%3]=b[(axis+1)%3]=j*half[(axis+1)%3];a[(axis+2)%3]=b[(axis+2)%3]=k*half[(axis+2)%3];edges.push([a,b]);
  }
  const near=.09;
  function camera(p,az,el,w,h,small,hasDebris=false,lens=1) {
    const {forward,right,up,local}=orientation(az,el);
    const wide=hasDebris&&!small&&w<600;
    const f=Math.min(w*(small?.64:.75),h*(small?.87:1.05))*(wide?.76:1)*lens;
    const world=q=>local(sub(q,p));
    const screen=q=>[w/2+f*q[0]/q[2],h/2-f*q[1]/q[2]];
    return {p,az,el,forward,right,up,f,local,world,screen};
  }
  function intersect(a,b){return add(a,scale(sub(b,a),(near-a[2])/(b[2]-a[2])));}
  function clip(poly) {
    const out=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[(i+poly.length-1)%poly.length],b=poly[i];
      if((a[2]>=near)!==(b[2]>=near))out.push(intersect(a,b));
      if(b[2]>=near)out.push(b);
    }
    return out;
  }
  function stroke(ctx,a,b,color,width=1) {
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
  function line3(ctx,cam,a,b,color,width) {
    let x=cam.world(a),y=cam.world(b); if(x[2]<near&&y[2]<near)return;
    if(x[2]<near)x=intersect(x,y);else if(y[2]<near)y=intersect(y,x);
    stroke(ctx,cam.screen(x),cam.screen(y),color,width);
  }
  // Project the distance between opposite edges perpendicular to their length.
  // This keeps lighting fixed to the metal and measures actual grid spacing
  // even when a wing is nearly edge-on in the aft camera.
  function faceSpan(xy,axis){
    const a=xy[0],b=xy[axis===0?1:3],c=xy[2],d=xy[axis===0?3:1];
    const x=(a[0]+d[0])/2,y=(a[1]+d[1])/2;
    let dx=(b[0]+c[0])/2-x,dy=(b[1]+c[1])/2-y;
    const ex=d[0]-a[0]+c[0]-b[0],ey=d[1]-a[1]+c[1]-b[1],len2=ex*ex+ey*ey;
    if(len2>1e-6){
      const parallel=(dx*ex+dy*ey)/len2;
      dx-=ex*parallel;dy-=ey*parallel;
    }
    return {x,y,dx,dy,length:Math.hypot(dx,dy)};
  }
  function polygon(ctx,xy){
    ctx.beginPath();ctx.moveTo(...xy[0]);for(let i=1;i<xy.length;i++)ctx.lineTo(...xy[i]);ctx.closePath();
  }
  // Every point of the shutter is projected from the same hull plane as the
  // bezel. Only the optical center changes with the astronaut's local bearing.
  function stationEye(ctx,cam,eye,calm){
    const {side,y,radius}=eye,art=Storm.eyes;
    const center=cam.world([0,y,0]),u=sub(cam.world([-side*radius,y,0]),center);
    const v=sub(cam.world([0,y,-radius]),center);
    const point=(x,z)=>[center[0]+u[0]*x+v[0]*z,center[1]+u[1]*x+v[1]*z,center[2]+u[2]*x+v[2]*z];
    const clear=center[2]-Math.hypot(u[2],v[2])>=near;
    function shape(path,cx,cy,r,color){
      const points=path.map(([x,z])=>point(cx+r*x,cy+r*z));
      const visible=clear?points:clip(points);
      if(visible.length<3)return;
      polygon(ctx,visible.map(cam.screen));
      if(typeof color==='string'){ctx.fillStyle=color;ctx.fill();return;}
      // The silhouette is perspective-correct, including at the near plane.
      // Stretch the radial lighting along the projected surface tangents.
      const q=point(cx,cy);
      if(q[2]<=near){ctx.fillStyle=color[0][calm?2:1];ctx.fill();return;}
      const [x,z]=cam.screen(q),k=r*cam.f/q[2];
      const axis=t=>[k*(t[0]-q[0]*t[2]/q[2]),-k*(t[1]-q[1]*t[2]/q[2])];
      ctx.save();ctx.transform(...axis(u),...axis(v),x,z);
      const glow=ctx.createRadialGradient(0,0,0,0,0,1);
      for(const stop of color)glow.addColorStop(stop[0],stop[calm?2:1]);
      ctx.fillStyle=glow;ctx.fill();ctx.restore();
    }
    const apparent=cam.f*radius/Math.max(near,center[2]);
    if(apparent<2){
      shape(art.circle,0,0,.80,calm?'#e9c475':'#ff9c46');return;
    }
    shape(art.circle,0,0,1,art.frame);
    const look=unit(sub(cam.p,[0,y,0]));
    const x=-side*.21*look[0],z=-.21*look[2];
    shape(art.circle,x,z,.55,art.lens);
    if(apparent>6){
      for(const blade of art.blades)shape(blade,0,0,1,'#4a2c26');
      for(const pin of art.pins)shape(pin,0,0,1,calm?'#ebce93':'#ffc18c');
    }
    shape(art.circle,x,z,.215,'#281a19');
    if(apparent>4)shape(art.circle,x-.068,z-.076,.052,calm?'#fff3cb':'#ffefbe');
  }
  function station(ctx,cam,state,outline,viewWidth,viewHeight) {
    const pose=state.pose,origin=cam.world([0,0,0]);
    const bound=10.1;
    if(origin[2]<-bound)return;
    // If the entire grab envelope is outside the lens, skip even the local
    // station transform. The HUD independently places the offscreen STN cue.
    const farDepth=Math.max(near,origin[2]+bound);
    if((Math.abs(origin[0])-bound)*cam.f>viewWidth*.5*farDepth ||
       (Math.abs(origin[1])-bound)*cam.f>viewHeight*farDepth)return;
    // The assembly, painter ordering and surface details share its local camera.
    if(pose?.id){
      const eye=pose.local(cam.p);
      const right=pose.local(cam.right),up=pose.local(cam.up),ahead=pose.local(cam.forward);
      cam={...cam,p:eye,world:q=>{
        const d=sub(q,eye);return [dot(d,right),dot(d,up),dot(d,ahead)];
      }};
    }
    const calm=state.rescued,scaleOnScreen=cam.f/Math.max(near,origin[2]);
    // The projected field is transparent across open bays. Paint it first so
    // real metal nearer either visor naturally covers it.
    function field(paths,color,width){
      ctx.beginPath();
      for(const path of paths){
        if(origin[2]>bound+near){
          ctx.moveTo(...cam.screen(cam.world(path[0])));
          for(let i=1;i<path.length;i++)ctx.lineTo(...cam.screen(cam.world(path[i])));
          continue;
        }
        let previous=cam.world(path[0]);
        for(let i=1;i<path.length;i++){
          const current=cam.world(path[i]);
          if(previous[2]>=near||current[2]>=near){
            const a=previous[2]>=near?previous:intersect(previous,current);
            const b=current[2]>=near?current:intersect(current,previous);
            ctx.moveTo(...cam.screen(a));ctx.lineTo(...cam.screen(b));
          }
          previous=current;
        }
      }
      ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
    }
    if(scaleOnScreen>.63){
      field(Storm.hoops,calm?'#e9bd6788':'#ef7a4c8c',1.1);
      if(scaleOnScreen>3)field(Storm.sectors,calm?'#f6d48eac':'#ff925fcc',clamp(scaleOnScreen*.063,1.1,2.6));
      if(scaleOnScreen>2)field(Storm.spokes,'#db86533e',.8);
    }
    Station.forEachVisibleFace(cam.p,(face,skin)=>{
      const vertices=face.points.map(cam.world),whole=vertices.every(q=>q[2]>=near);
      const contour=skin?skin.outline.map(cam.world):vertices;
      const clipped=whole?contour:clip(contour);
      if(clipped.length<3)return;
      const xy=clipped.map(cam.screen);
      // Engraving and lighting retain their original four material corners.
      const corners=skin && whole?vertices.map(cam.screen):xy;
      const across=whole&&(face.tones||face.grid)?faceSpan(corners,0):null;
      let fill=face.color;
      if(face.tones && across && across.length>=2){
        const {x,y,dx,dy}=across;
        fill=ctx.createLinearGradient(x,y,x+dx,y+dy);
        fill.addColorStop(0,face.tones[0]);fill.addColorStop(1,face.tones[1]);
      }
      polygon(ctx,xy);ctx.fillStyle=fill;ctx.fill();
      ctx.strokeStyle=face.edge??fill;ctx.lineWidth=.65;ctx.stroke();
      if(skin){ctx.save();ctx.clip();}
      if(face.grid){
        if(face.arcBands?.length && scaleOnScreen>2)field(face.arcBands,calm?'#efcb81':'#f0a370',clamp(scaleOnScreen*.065,1,2.3));
        const spans=[across,whole?faceSpan(corners,1):null];
        for(const [axis,lines] of face.grid.entries()){
          const spacing=spans[axis]?spans[axis].length/face.divisions[axis]:Infinity;
          if(spacing<=1)continue;
          const alpha=ctx.globalAlpha;
          if(spacing<2.5)ctx.globalAlpha=alpha*(spacing-1)/1.5;
          for(const [a,b,color] of lines)line3(ctx,cam,a,b,color,.65);
          if(spacing<2.5)ctx.globalAlpha=alpha;
        }
      }
      for(const [a,b,c,w] of face.lines)line3(ctx,cam,a,b,c,w||.65);
      if(skin){
        if(scaleOnScreen>3){
          const scorch=clip(skin.scorch.map(cam.world));
          if(scorch.length>=3){polygon(ctx,scorch.map(cam.screen));ctx.fillStyle='#422c304e';ctx.fill();}
          for(const [a,b,color,width] of skin.marks)line3(ctx,cam,a,b,color,width);
        }
        ctx.restore();
      }
      if(face.eye)stationEye(ctx,cam,face.eye,calm);
      if(face.stripes?.length){
        ctx.fillStyle='#d39c48';
        for(const stripe of face.stripes){
          const visible=clip(stripe.map(cam.world));
          if(visible.length>=3){polygon(ctx,visible.map(cam.screen));ctx.fill();}
        }
      }
    },!!state.debrisPieces);
    if(!outline)return;
    for(const [a,b] of edges)line3(ctx,cam,a,b,'#8ce8b47a',.8);
    for(const [a,b] of edges)for(const k of [0,.94])
      line3(ctx,cam,add(a,scale(sub(b,a),k)),add(a,scale(sub(b,a),k+.06)),'#b6f4c5',1.35);
  }
  const cockpitPanels=new WeakMap();
  function panelBounds(canvas,panels){
    const view=canvas.getBoundingClientRect();
    return Array.from(panels,panel=>{
      const r=panel.getBoundingClientRect();
      return {left:r.left-view.left,right:r.right-view.left,top:r.top-view.top,bottom:r.bottom-view.top,
        clipsCaption:panel.matches('.metrics,.pitchPod,.aftPod')};
    });
  }
  const panelSelector='.metrics,.pitchPod,.aftPod,.lesson,.bearingReadout';
  function observeCockpit(canvas,onChange){
    const deck=canvas.closest('.deck'),panels=[...deck.querySelectorAll(panelSelector)];
    function measure(){
      cockpitPanels.set(canvas,panelBounds(canvas,panels));
      onChange();
    }
    const observer=new ResizeObserver(measure);
    for(const node of [deck,canvas,...panels])observer.observe(node);
    measure();
  }
  // At separation only, frame both pieces and the station centre in the
  // uncovered visor. Search small changes in bearing before widening the lens.
  function layoutView(canvas,state){
    const w=canvas.clientWidth,h=canvas.clientHeight,eye=state.pos.p;
    const [az,el]=Flight.angles(scale(eye,-1));
    const panels=panelBounds(canvas,canvas.closest('.deck').querySelectorAll(panelSelector))
      .filter(b=>b.right>0 && b.bottom>0 && b.left<w && b.top<h && b.right>b.left && b.bottom>b.top);
    const targets=[{p:[0,0,0],radius:1},...state.debrisPieces.map(body=>({
      p:body.p,radius:norm(body.box.half)+norm(body.box.center)
    }))];
    function fits(cam){
      return targets.every(({p,radius})=>{
        const q=cam.world(p);
        if(q[2]<=radius)return false;
        const [x,y]=cam.screen(q);
        const pad=3+cam.f*radius*(1+Math.max(Math.abs(q[0]),Math.abs(q[1]))/q[2])/(q[2]-radius);
        return x>=pad && x<=w-pad && y>=pad && y<=h-pad &&
          panels.every(b=>x+pad<b.left || x-pad>b.right || y+pad<b.top || y-pad>b.bottom);
      });
    }
    // A narrow strip between the rack and instruments can need a wider field of view.
    for(const lens of [1,.84,.70,.56,.44,.34]){
      for(let ring=0;ring<=5;ring++){
        for(let x=-ring;x<=ring;x++)for(let y=-ring;y<=ring;y++){
          if(Math.max(Math.abs(x),Math.abs(y))!==ring)continue;
          const look=az+x*6,tilt=el+y*6;
          if(fits(camera(eye,look,tilt,w,h,false,true,lens)))return {look,tilt,lens};
        }
      }
    }
    return {look:az,tilt:el,lens:.70};
  }
  function captions(ctx,covers,w,occupied) {
    return (x,y,text,color,align='left')=>{
      ctx.font='600 12px '+cockpitFonts.sans;
      let left=0,right=w;
      for(const box of covers){
        if(!box.clipsCaption||y+3<=box.top||y-12>=box.bottom)continue;
        if(box.left<=1)left=Math.max(left,box.right+3);
        else right=Math.min(right,box.left-3);
      }
      if(x<left||x>right)return;
      const width=ctx.measureText(text).width,offset=align==='center'?width/2:0;
      if(width>right-left)return;
      x=clamp(x,left+offset,right-width+offset);
      ctx.textAlign=align;ctx.lineWidth=3.5;ctx.strokeStyle='#071018';ctx.strokeText(text,x,y);ctx.fillStyle=color;ctx.fillText(text,x,y);
      if(occupied)occupied.push({left:x-offset-2,right:x-offset+width+2,top:y-12,bottom:y+4});
    };
  }
  // Measure from the suit in metres. A coast that curves back toward the
  // viewer should brighten again even though those samples are later in time.
  function depthWeight(range){return 14/(14+range);}
  function coastInk(weight,preview){
    if(preview)return 'rgb('+Math.round(163+77*weight)+','+Math.round(117+81*weight)+','+Math.round(214+41*weight)+')';
    return 'rgb('+Math.round(100+91*weight)+','+Math.round(172+82*weight)+','+Math.round(171+59*weight)+')';
  }
  function coastPath(ctx,cam,state,hit,small,preview){
    let previous=cam.world(state.pos.p),dashOffset=0;
    function segment(point){
      const current=cam.world(point);
      let a=previous,b=current;
      previous=current;
      if(a[2]<near&&b[2]<near){dashOffset=0;return;}
      if(a[2]<near)a=intersect(a,b);else if(b[2]<near)b=intersect(b,a);
      const start=cam.screen(a),end=cam.screen(b);
      const weight=(depthWeight(norm(a))+depthWeight(norm(b)))/2;
      ctx.lineDashOffset=dashOffset;
      stroke(ctx,start,end,coastInk(weight,preview),(small?1.1:1.4)+weight);
      dashOffset=(dashOffset+Math.hypot(end[0]-start[0],end[1]-start[1]))%10;
    }
    ctx.save();ctx.setLineDash(preview?[]:[5,5]);
    if(preview)ctx.lineCap='round';
    for(const {p,t} of state.forecast.path){
      if(hit&&t>=hit.t)break;
      if(t>state.age)segment(p);
    }
    if(hit)segment(hit.p);
    ctx.restore();
  }
  // From the suit, all points on a straight coast have one screen bearing.
  // Space curved arrows in pixels and retain one end-on mark on a flat projection.
  function courseGlyphs(cam,state,w,h,hit=state.forecast.hits[state.hitIndex]){
    const stop=hit?.t??state.forecast.path.at(-1).t;
    let previous=null,visible=null;
    const heads=[];
    for(const fraction of [.12,.30,.52,.74,.92]){
      const t=state.age+(stop-state.age)*fraction;
      const q=cam.world(Flight.motion(state.anchor,t,state.mode).p);
      if(q[2]<near){previous=null;continue;}
      const at=cam.screen(q);
      if(at[0]<8||at[0]>w-8||at[1]<15||at[1]>h-18){previous=null;continue;}
      visible=at;
      if(!previous){previous=at;continue;}
      const dx=at[0]-previous[0],dy=at[1]-previous[1];
      if(Math.hypot(dx,dy)<14)continue;
      heads.push({at,angle:Math.atan2(dy,dx),t,range:norm(q)});previous=at;
    }
    return {heads,visible,behind:dot(state.pos.v,cam.forward)<0};
  }
  function courseStop(state,preview){
    const m=state.forecast;
    const stationHit=preview&&state.soft?m.hits.find(entry=>Flight.canGrab(entry,state.soft)):m.hits[state.hitIndex];
    const impact=m.debris?.hit;
    return impact&&(!stationHit||impact.t<=stationHit.t)?impact:stationHit;
  }
  function visibleEnd(cam,state,hit,w,h,covers){
    const q=cam.world((hit||state.forecast.path.at(-1)).p);
    if(q[2]<near)return null;
    const at=cam.screen(q),[x,y]=at;
    return x>=6 && x<=w-6 && y>=6 && y<=h-6 && !behindPanel(at,covers)?at:null;
  }
  function course(ctx,cam,state,hit,small,w,h,label,aftCues,paired,preview=false) {
    const m=state.forecast;
    coastPath(ctx,cam,state,hit,small,preview);
    const {heads,visible,behind}=courseGlyphs(cam,state,w,h,hit??null);
    for(const {at,angle,range} of heads){
      const weight=depthWeight(range),length=(small?3.8:4.6)+(small?4:6)*weight;
      ctx.save();ctx.translate(...at);ctx.rotate(angle);
      ctx.beginPath();ctx.moveTo(-length,-length*.62);ctx.lineTo(0,0);ctx.lineTo(-length,length*.62);
      if(preview)ctx.closePath();
      ctx.lineJoin='round';ctx.lineWidth=3.4;ctx.strokeStyle='#0b1b22';ctx.stroke();
      ctx.lineWidth=1.4+.65*weight;ctx.strokeStyle=coastInk(weight,preview);
      if(preview){ctx.fillStyle=ctx.strokeStyle;ctx.fill();}
      ctx.stroke();
      ctx.restore();
    }
    if(preview){
      const pass=m.debris?.hit||m.hits[0]||m.near,q=cam.world(pass.p);
      if(q[2]>=near){
        const [x,y]=cam.screen(q),r=3+3*depthWeight(norm(q));
        ctx.strokeStyle=Storm.colors.preview;ctx.lineWidth=1.7;ctx.beginPath();
        ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.moveTo(x,y-r);ctx.lineTo(x,y+r);ctx.stroke();
      }
      if(!heads.length&&visible&&!paired){
        const [x,y]=visible,end=hit||m.path.at(-1);
        const radius=8+4*depthWeight(norm(sub(end.p,state.pos.p)));
        ctx.beginPath();ctx.moveTo(x,y-radius);ctx.lineTo(x+radius,y);ctx.lineTo(x,y+radius);ctx.lineTo(x-radius,y);ctx.closePath();
        ctx.lineWidth=1.8;ctx.strokeStyle='#e1b3ff';ctx.stroke();
        label(x,clamp(y-radius-5,14,h-5),'AFTER THROW','#eed5ff','center');
      }else if(!small && !visible && behind){
        aftCues.push('Preview');
      }else if(!visible){
        const where=behind?(small?'FORWARD':'AFT'):'OFF SCREEN';
        label(w/2,small?14:h/2-30,'PREVIEW '+where,'#eed5ff','center');
      }
      return;
    }
    if(!heads.length && visible){
      if(!paired){ctx.strokeStyle='#a2efd4';ctx.beginPath();ctx.arc(...visible,7,0,Math.PI*2);ctx.stroke();}
      const lines=paired?[]:[small&&w<180?'END-ON':'COAST END-ON'];
      if(state.mode==='Straight-Line'){
        const range=norm(sub((hit||m.path.at(-1)).p,state.pos.p));
        const metres=range<.1?'<0.1':range.toFixed(range<10?1:0);
        lines.push(metres+' m '+(hit?'to contact':'at O₂ expiry'));
      }
      ctx.font='600 12px '+cockpitFonts.sans;
      const halfLabel=Math.min(w/2,Math.max(0,...lines.map(s=>ctx.measureText(s).width))/2+3);
      const x=clamp(visible[0],halfLabel,w-halfLabel),height=14*(lines.length-1);
      const below=visible[1]+22;
      const y=clamp(below+height<=h-4?below:visible[1]-13-height,13,h-4-height);
      lines.forEach((s,i)=>label(x,y+i*14,s,'#b4f7df','center'));
    }else if(!small && !visible && behind && norm(state.pos.v)>1e-7){
      aftCues.push('Coast');
    }else if(!visible && norm(state.pos.v)>1e-7){
      const direction=behind?(small?'FORWARD':'AFT'):'OFF SCREEN';
      label(w/2,small?h-6:h/2+31,'COAST '+direction,'#b4f7df','center');
    }
    if(hit?.body)return; // The contact marker labels the encounter.
    const pass=hit||Flight.coastPass(m,state.age);
    if(pass.t<state.age-.01)return;
    if(!hit)line3(ctx,cam,pass.p,pass.bar,'#f3b76a',1);
    const q=cam.world(pass.p);if(q[2]<near)return;
    const [x,y]=cam.screen(q);
    ctx.strokeStyle=hit && Flight.canGrab(hit,state.soft)?'#97ecc6':'#ffc370';
    ctx.lineWidth=1.6;ctx.strokeRect(x-3.5,y-3.5,7,7);
    if(!small)label(x+9,y-6,hit?'CONTACT':'NEAREST PASS',ctx.strokeStyle);
  }
  function debrisMesh(ctx,cam,body,center){
    const eye=sub(cam.p,center),mesh=body.mesh;
    const toward=scale(center,-1/Math.max(.01,norm(center)));
    const spill=1/(1+.025*dot(center,center));
    const tones=Storm.debrisTones.get(body.colors);
    const faces=mesh.ordered?mesh.ordered(eye):mesh.faces;
    for(const face of faces){
      if(dot(sub(eye,face.vertices[0]),face.normal)<=0)continue;
      const points=clip(face.vertices.map(v=>cam.world(add(center,v))));
      if(points.length<3)continue;
      polygon(ctx,points.map(cam.screen));
      const level=Math.round(3*spill*Math.max(0,dot(face.normal,toward)));
      ctx.fillStyle=tones[level][face.tone];ctx.fill();
      ctx.strokeStyle='#16212b';ctx.lineWidth=3.3;ctx.stroke();
      ctx.strokeStyle='#e3ebdf';ctx.lineWidth=1;ctx.stroke();
      if(face.marks && cam.f/points[0][2]>12){
        for(const m of face.marks)line3(ctx,cam,add(center,m.a),add(center,m.b),m.color,m.width);
      }
    }
  }
  function debrisScene(ctx,cam,state,small){
    const hazard=state.forecast.debris.hit;
    const objects=state.debrisPieces.map(body=>({body,center:Flight.motion(body,state.time,state.mode).p}));
    objects.sort((a,b)=>cam.world(b.center)[2]-cam.world(a.center)[2]);
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    for(const {body,center} of objects){
      if(Station.crosses(cam.p,center,state.pose,true))continue;
      if(state.sightOnly || state.done){
        debrisMesh(ctx,cam,body,center);
        continue;
      }
      let previous=center;
      for(const seconds of [12,24,36,48]){
        const next=Flight.motion(body,state.time+seconds,state.mode).p;
        line3(ctx,cam,previous,next,'#a9b8c98a',1);
        const q=cam.world(next);
        if(q[2]>near){
          const [x,y]=cam.screen(q);ctx.fillStyle='#cddae3';ctx.fillRect(x-1,y-1,2,2);
          const prev=cam.world(previous);
          if(seconds===48 && prev[2]>near){
            const [px,py]=cam.screen(prev),dx=x-px,dy=y-py,len=Math.hypot(dx,dy);
            if(len>2){
              const ux=dx/len,uy=dy/len;
              for(const sign of [-1,1])stroke(ctx,[x-5*ux+sign*2.5*uy,y-5*uy-sign*2.5*ux],[x,y],'#cddae3',1);
            }
          }
        }
        previous=next;
      }
      debrisMesh(ctx,cam,body,center);
      if(body===hazard?.body){
        const {silhouette,creases}=body.box.visibleEdges(sub(cam.p,center));
        // A convex box hides its rear edges. Only its near-face folds get
        // a dotted stroke, beneath the continuous rim of its silhouette.
        ctx.setLineDash(small?[2,3]:[3,4]);
        for(const {a,b} of creases)line3(ctx,cam,add(center,a),add(center,b),'#ffcc7ba8',small?.8:1);
        ctx.setLineDash([]);
        for(const {a,b} of silhouette)line3(ctx,cam,add(center,a),add(center,b),'#38260fb3',small?2:2.7);
        for(const {a,b} of silhouette)line3(ctx,cam,add(center,a),add(center,b),Storm.colors.hazard,small?1.05:1.45);
      }
    }
    ctx.restore();
  }
  function behindPanel([x,y],covers){
    return covers.some(box=>x>=box.left && x<=box.right && y>=box.top && y<=box.bottom);
  }
  function encounterMarker(ctx,cam,hit,small,label,preview,age,w,h,covers){
    if(!hit)return;
    const q=cam.world(hit.contact);
    const point=q[2]>=near?cam.screen(q):null;
    const color=preview?'#e8b6ff':'#a9d9f5',size=small?4:6;
    if(!point || point[0]<8 || point[0]>w-8 || point[1]<8 || point[1]>h-8 ||
       behindPanel(point,covers)){
      if(!small&&!preview)edgeMarker(ctx,q,w,h,label,hit.body.short.toUpperCase()+' HIT',color,Math.min(w*.18,h*.23,114));
      return;
    }
    const [x,y]=point;
    ctx.save();
    for(const sign of [-1,1]){
      const a=[x-size,y-sign*size],b=[x+size,y+sign*size];
      stroke(ctx,a,b,'#1d1520',3.3);stroke(ctx,a,b,color,1.6);
    }
    const remaining=Readout.clock(Math.ceil(Math.max(0,hit.t-age)));
    const title=preview?'THROW':small?'HIT':hit.body.short.toUpperCase()+' HIT';
    label(x+10,y+(preview?17:-9),title+' +'+remaining,color);
    ctx.restore();
  }
  function targetMarker(ctx,cam,covers,w,h,small,label,aftCues) {
    const q=cam.world([0,0,0]),xy=q[2]>near?cam.screen(q):null;
    if(xy && xy[0]>20 && xy[0]<w-20 && xy[1]>24 && xy[1]<h-20){
      if(small)return;
      if(!behindPanel(xy,covers))return;
    }
    if(!small && q[2]<0){aftCues.push('STN');return;}
    edgeMarker(ctx,q,w,h,label,'STN','#dcffe9',small?Infinity:Math.min(w*.13,h*.19,92));
  }
  function edgeMarker(ctx,q,w,h,label,text,color,radius){
    let x=q[0],y=-q[1];if(Math.hypot(x,y)<.001){x=1;y=0;}
    const len=Math.hypot(x,y);x/=len;y/=len;
    // Keep the forward cue within the open aiming area, clear of the corner panels.
    const t=Math.min((w/2-12)/(Math.abs(x)||.0001),(h/2-10)/(Math.abs(y)||.0001),radius);
    const ex=w/2+x*t,ey=h/2+y*t,angle=Math.atan2(y,x);
    ctx.save();ctx.translate(ex,ey);ctx.rotate(angle);ctx.beginPath();ctx.moveTo(5,0);ctx.lineTo(-5,-4);ctx.lineTo(-5,4);ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.restore();
    label(clamp(ex-x*19,15,w-15),clamp(ey-y*12+3,12,h-5),text,color,'center');
  }
  function aftCaption(ctx,w,h,covers,label,cues){
    const full='AFT · '+cues.join(' / ');
    ctx.font='600 12px '+cockpitFonts.sans;
    for(const text of [full,'See aft camera']){
      const width=ctx.measureText(text).width+8;
      for(const y of [h-10,18,h*.78,h*.22]){
        for(const x of [w/2,w/3,2*w/3]){
          const l=x-width/2,r=x+width/2;
          if(l<2 || r>w-2 || covers.some(b=>l<b.right && r>b.left && y+4>b.top && y-13<b.bottom))continue;
          label(x,y,text,'#b4f7df','center');return;
        }
      }
    }
  }
  function drawStars(ctx,cam,w,h,state,sceneHeight){
    // Inertial bearings rotate into the station frame as it follows its orbit.
    const angle=state.mode==='Orbital'?-Flight.n*state.time:0,c=Math.cos(angle),s=Math.sin(angle);
    const cutoff=1-clamp(w*h/320000,.30,1);
    const {forward,right,up,f}=cam;
    for(const star of stars){
      if(star.brightness<cutoff)continue;
      const x=c*star.x-s*star.y,y=s*star.x+c*star.y;
      if(x<=EarthSky.limbX)continue;
      const z=star.z,depth=x*forward[0]+y*forward[1]+z*forward[2];
      if(depth<=0)continue;
      const focal=f/depth;
      const px=w/2+focal*(x*right[0]+y*right[1]+z*right[2]);
      const py=h/2-focal*(x*up[0]+y*up[1]+z*up[2]);
      if(px<0||px>=w||py<0||py>=sceneHeight)continue;
      ctx.fillStyle=star.color;
      ctx.fillRect(px-star.size/2,py-star.size/2,star.size,star.size);
    }
  }
  // Reserve existing navigation text, panels and the reticle before placing the
  // two endpoint names. Leaders keep each name attached when the paths cross.
  function endpointCaptions(ctx,points,w,h,occupied,label){
    ctx.font='600 12px '+cockpitFonts.sans;
    const names=['Coast','Preview'],colors=['#b4f7df','#eed5ff'];
    for(const [i,[x,y]] of points.entries()){
      ctx.beginPath();
      if(i){ctx.moveTo(x,y-3.5);ctx.lineTo(x+3.5,y);ctx.lineTo(x,y+3.5);ctx.lineTo(x-3.5,y);ctx.closePath();}
      else ctx.arc(x,y,6,0,2*Math.PI);
      ctx.strokeStyle='#071018';ctx.lineWidth=3.4;ctx.stroke();
      ctx.strokeStyle=colors[i];ctx.lineWidth=1.5;ctx.stroke();
    }
    const placements=[];
    for(const [i,[x,y]] of points.entries()){
      const width=ctx.measureText(names[i]).width,side=i?1:-1;
      let found;
      for(const dy of [side*18,-side*18,side*34,-side*34,0]){
        for(const dx of [0,1,-1]){
          const cx=clamp(x+dx*(width/2+14),width/2+4,w-width/2-4),cy=y+dy;
          const box={left:cx-width/2-3,right:cx+width/2+3,top:cy-8,bottom:cy+8};
          if(box.top<1 || box.bottom>h-1 || occupied.some(b=>box.left<b.right && box.right>b.left && box.top<b.bottom && box.bottom>b.top))continue;
          found={cx,cy,box};break;
        }
        if(found)break;
      }
      if(!found)return;
      placements.push(found);occupied.push(found.box);
    }
    for(const [i,{cx,cy,box}] of placements.entries()){
      const at=points[i],tip=[clamp(at[0],box.left,box.right),clamp(at[1],box.top,box.bottom)];
      const dx=tip[0]-at[0],dy=tip[1]-at[1],length=Math.hypot(dx,dy);
      const start=[at[0]+6*dx/length,at[1]+6*dy/length];
      stroke(ctx,start,tip,'#071018',3);stroke(ctx,start,tip,colors[i],1);
      label(cx,cy+4,names[i],colors[i],'center');
    }
  }
  function navigationOverlay(ctx,cam,state,small,w,h,covers,preview,coachAim) {
    const aftCues=[];
    const underway=state.time||state.throws;
    const stop=underway&&courseStop(state,false),previewStop=preview&&courseStop(preview,true);
    const coastEnd=preview && underway && visibleEnd(cam,state,stop,w,h,covers);
    const previewEnd=coastEnd && visibleEnd(cam,preview,previewStop,w,h,covers);
    const reticle=small?8:17;
    const occupied=previewEnd?[...covers,{left:w/2-reticle,right:w/2+reticle,top:h/2-reticle,bottom:h/2+reticle}]:null;
    if(occupied){
      for(const [x,y] of [coastEnd,previewEnd])occupied.push({left:x-7,right:x+7,top:y-7,bottom:y+7});
    }
    const label=captions(ctx,covers,w,occupied);
    if(preview)course(ctx,cam,preview,previewStop,small,w,h,label,aftCues,!!previewEnd,true);
    if(underway)course(ctx,cam,state,stop,small,w,h,label,aftCues,!!previewEnd);
    if(state.forecast.debris){
      encounterMarker(ctx,cam,preview?.forecast.debris?.hit,small,label,true,0,w,h,covers);
      encounterMarker(ctx,cam,state.forecast.debris.hit,small,label,false,state.age,w,h,covers);
      if(coachAim){
        const q=cam.local(coachAim.dir);
        if(q[2]>.15){
          const [x,y]=cam.screen(q);
          ctx.beginPath();ctx.arc(x,y,small?5:9,0,2*Math.PI);ctx.lineWidth=3;ctx.strokeStyle='#14232c';ctx.stroke();
          ctx.lineWidth=1.4;ctx.strokeStyle='#f5e7c3';ctx.stroke();
          if(!small)label(x+13,y+4,'AIM THROW','#f5e7c3');
        }
      }
    }
    const cx=w/2,cy=h/2,r=Math.min(w,h)*(small?.28:.34);
    const drift=cam.local(unit(state.pos.v));
    const driftPoint=drift[2]>.15?cam.screen(drift):null;
    const visibleDrift=driftPoint && driftPoint[0]>12 && driftPoint[0]<w-12 && driftPoint[1]>14 && driftPoint[1]<h-14 &&
      !behindPanel(driftPoint,covers);
    if(visibleDrift && norm(state.pos.v)>1e-6){
      const [x,y]=driftPoint;
      ctx.strokeStyle='#b0e6cc';ctx.lineWidth=1.1;ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.stroke();
      stroke(ctx,[x-9,y],[x-4,y],'#b0e6cc');stroke(ctx,[x+4,y],[x+9,y],'#b0e6cc');stroke(ctx,[x,y-8],[x,y-4],'#b0e6cc');
      if(!small && x>15&&x<w-55&&y>30&&y<h-24)label(x+12,y+4,'DRIFT','#b0e6cc');
    }else if(!small && norm(state.pos.v)>1e-6 && drift[2]<0){
      aftCues.push('Drift');
    }else if(!small && norm(state.pos.v)>1e-6){
      edgeMarker(ctx,drift,w,h,label,'DRIFT','#b0e6cc',Math.min(w*.21,h*.28,138));
    }
    if(!small){
      ctx.strokeStyle='#c1d7d530';ctx.lineWidth=.8;
      for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(cx,cy,r,i*Math.PI/2+.17,(i+1)*Math.PI/2-.17);ctx.stroke();}
      for(let i=0;i<48;i++){const a=i*Math.PI/24,k=i%4===0?6:2.5;stroke(ctx,[cx+Math.cos(a)*r,cy+Math.sin(a)*r],[cx+Math.cos(a)*(r+k),cy+Math.sin(a)*(r+k)],i%4===0?'#c8dcd885':'#849b9a55',.8);}
    }
    targetMarker(ctx,cam,covers,w,h,small,label,aftCues);
    if(aftCues.length)aftCaption(ctx,w,h,covers,label,aftCues);
    if(previewEnd)endpointCaptions(ctx,[coastEnd,previewEnd],w,h,occupied,label);
  }
  function render(canvas,az,el,state,small=false,backdrop=null,preview=null,coachAim=null) {
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const ratio=Math.min(window.devicePixelRatio||1,1.75);
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    // On phones the rack sits below the aiming area. Extend the same projection
    // under it while keeping the reticle, lens and touch coordinates in place.
    const surface=backdrop?.clientHeight?backdrop:canvas,sceneHeight=surface.clientHeight;
    if(surface!==canvas&&(surface.width!==width||surface.height!==Math.round(sceneHeight*ratio))){
      surface.width=width;surface.height=Math.round(sceneHeight*ratio);
    }
    // The backing bitmap has whole pixels. At fractional display scales the
    // requested ratio can stop the new frame halfway through the last row.
    const ctx=surface.getContext('2d',{alpha:false});
    ctx.setTransform(surface.width/w,0,0,surface.height/sceneHeight,0,0);
    const cam=camera(state.pos.p,az,el,w,h,small,!!state.forecast.debris,small?1:state.visorLens);
    EarthSky.draw(ctx,w,sceneHeight,h/2,cam);
    drawStars(ctx,cam,w,h,state,sceneHeight);
    const covers=small?[]:cockpitPanels.get(canvas)??[];
    const navigationLive=!state.sightOnly && !state.done;
    station(ctx,cam,state,navigationLive,w,sceneHeight);
    if(state.forecast.debris)debrisScene(ctx,cam,state,small);
    Equipment.draw(ctx,cam,w,sceneHeight,state.objects,small,state.visualTime);
    if(!small && !state.done){
      const spent=clamp(state.time/state.limit,0,1);
      const clock=state.visualTime||0;
      const puff=Storm.motion.matches?0:clamp(1-(clock-(state.breathAt??-2))/.9,0,1);
      const heartbeat=state.limit-state.time<120 && !Storm.motion.matches;
      const pulse=heartbeat ? .036*(1+Math.cos(clock*3.8)) : 0;
      const alpha=.27*spent*spent+.13*puff+pulse;
      if(alpha>.01){
        ctx.globalAlpha=alpha;
        if(sceneHeight===h)ctx.drawImage(Storm.fog,0,0,w,h);
        else{
          // On portrait screens the glass continues below the rack. Keep the
          // clear center on the reticle and carry the wash to the deck edge.
          const size=Storm.fog.width;
          ctx.drawImage(Storm.fog,0,0,size,size/2,0,0,w,h/2);
          ctx.drawImage(Storm.fog,0,size/2,size,size/2,0,h/2,w,sceneHeight-h/2);
        }
        ctx.globalAlpha=1;
      }
    }
    if(navigationLive)navigationOverlay(ctx,cam,state,small,w,h,covers,preview,coachAim);
    const cx=w/2,cy=h/2;
    const span=small?8:17,inner=small?3:5;
    ctx.beginPath();
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){
      ctx.moveTo(cx+x*inner,cy+y*inner);ctx.lineTo(cx+x*span,cy+y*span);
    }
    ctx.strokeStyle='#041018';ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle='#70faff';ctx.lineWidth=2;ctx.stroke();
    if(surface!==canvas){
      const view=canvas.getContext('2d',{alpha:false});
      view.save();view.resetTransform();
      view.drawImage(surface,0,0,width,height,0,0,width,height);view.restore();
    }
  }
  return {render,camera,courseGlyphs,observeCockpit,layoutView};
})();
