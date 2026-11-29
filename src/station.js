'use strict';

// Assembly dimensions and attachment map: reference/station-assembly.md.
const Station = (() => {
  const {dot,sub}=Flight;
  const parts=[],tolerance=1e-9;
  const steel=['#e4e2ce','#adb8b7','#76858b'],rail=['#d5c089','#a48c61','#6c675c'];
  const solar=['#d0a769','#364d69','#746247'];

  function face(points,color,normal,details={}){
    return {points,color,normal,plane:dot(normal,points[0]),lines:[],edge:'#384950',...details};
  }
  function bounds(points){
    return {
      min:[0,1,2].map(axis=>Math.min(...points.map(p=>p[axis]))),
      max:[0,1,2].map(axis=>Math.max(...points.map(p=>p[axis])))
    };
  }
  function part(name,faces){
    const solid={name,faces,...bounds(faces.flatMap(f=>f.points))};
    parts.push(solid);
    return solid;
  }

  function panelSkin(points,isSolar){
    const columns=isSolar?8:5,rows=isSolar?5:3;
    const [x0,y,z0]=points[0],[x1,,z1]=points[2];
    const p=(u,v)=>[x0+(x1-x0)*u,y,z0+(z1-z0)*v];
    const grid=[[],[]],lines=[];
    for(let k=1;k<columns;k++)grid[0].push([p(k/columns,0),p(k/columns,1),isSolar?'#91a5b6':'#969e96']);
    for(let k=1;k<rows;k++)grid[1].push([p(0,k/rows),p(1,k/rows),isSolar?'#687f96':'#a4aaa0']);
    if(isSolar)lines.push([p(.5,0),p(.5,1),'#d5ab72',1.4]);
    return {grid,lines,divisions:[columns,rows],tones:isSolar?['#293f5a','#4c637f']:null,edge:isSolar?'#b6bdbb':'#edf0dd'};
  }
  function box(name,center,size,colors,panel=null){
    const [x,y,z]=center,[w,d,h]=size,faces=[];
    const p=(i,j,k)=>[x+i*w/2,y+j*d/2,z+k*h/2];
    for(const k of [-1,1]){
      faces.push(face([p(-1,-1,k),p(1,-1,k),p(1,1,k),p(-1,1,k)],colors[k>0?0:2],[0,0,k]));
      const side=[p(-1,k,-1),p(1,k,-1),p(1,k,1),p(-1,k,1)];
      faces.push(face(side,colors[1],[0,k,0],panel?panelSkin(side,panel==='solar'):{}));
      faces.push(face([p(k,-1,-1),p(k,1,-1),p(k,1,1),p(k,-1,1)],colors[2],[k,0,0]));
    }
    return part(name,faces);
  }
  // Twelve facets put a flat mounting face on both X and Y. Size the hull
  // by its apothem so the same dimension can start a beam exactly on a face.
  function moduleZ(name,z0,z1,apothem,marked=false){
    const shades=['#d8ddcf','#b6beb7','#939e99','#808c8e','#7c8789','#8e9b9b',
      '#aeb7af','#d4dacd','#ebedde','#f0eee1','#e3e4d9','#cbd0c7'];
    const step=2*Math.PI/shades.length,radius=apothem/Math.cos(step/2),faces=[],ends=[[],[]];
    function ring(i,z){
      const a=(i-.5)*step;return [radius*Math.cos(a),radius*Math.sin(a),z];
    }
    for(let i=0;i<shades.length;i++){
      const next=(i+1)%shades.length,at=t=>z0+(z1-z0)*t;
      const lines=[.14,.86].map(t=>[ring(i,at(t)),ring(next,at(t)),'#737f80',1]);
      const stripes=marked?[[.19,.35],[.57,.73]].map(([a,b])=>[
        ring(i,at(a)),ring(next,at(a)),ring(next,at(b)),ring(i,at(b))
      ]):[];
      faces.push(face([ring(i,z0),ring(next,z0),ring(next,z1),ring(i,z1)],shades[i],
        [Math.cos(i*step),Math.sin(i*step),0],{lines,stripes,edge:null,tones:[shades[i],shades[next]]}));
      ends[0].push(ring(i,z0));ends[1].push(ring(i,z1));
    }
    faces.push(face(ends[0],'#8b9694',[0,0,-1]));
    const stripes=marked?[-.21,.12].map(x=>[[x,-.27,z1],[x+.10,-.27,z1],[x+.10,.27,z1],[x,.27,z1]]):[];
    faces.push(face(ends[1],'#e4e3d5',[0,0,1],{stripes}));
    return part(name,faces);
  }

  // Siblings occupy disjoint intervals on this axis. This is checked once at
  // construction and gives the cameras an exact painter's order at any bearing.
  function row(axis,...children){
    children.sort((a,b)=>a.min[axis]-b.min[axis]);
    for(let i=1;i<children.length;i++){
      if(children[i-1].max[axis]>children[i].min[axis]+tolerance)throw Error('Station parts overlap on axis '+axis);
    }
    return {axis,children,...bounds(children.flatMap(c=>[c.min,c.max]))};
  }
  function arm(name,side,z){
    const prefix=name+(side<0?' -X ':' +X ');
    return (label,start,end,depth,height,colors,panel)=>box(prefix+label,
      [side*(start+end)/2,0,z],[end-start,depth,height],colors,panel);
  }
  function solarBay(name,z0,z1,apothem,armZ){
    const hull=moduleZ(name+' hull',z0,z1,apothem),wings=[];
    for(const side of [-1,1]){
      const mount=arm(name,side,armZ);
      wings.push(mount('truss',apothem,1.60,.22,.20,rail),mount('hinge',1.60,1.82,.30,.34,steel),
        mount('array',1.82,6.70,.148,3.50,solar,'solar'));
    }
    return row(0,hull,...wings);
  }
  // A shallow round bezel seats on each Y face. Its cap and sidewall enter
  // the same painter order and tool-intersection tests as every other solid.
  function eyeHousing(side){
    const radius=.84,base=side*coreApothem,front=side*(coreApothem+.14),rim=[];
    for(let i=0;i<32;i++){
      const a=2*Math.PI*i/32;rim.push([radius*Math.cos(a),radius*Math.sin(a)]);
    }
    const ring=y=>rim.map(([x,z])=>[x,y,z]);
    const back=ring(base),cap=ring(front);
    const faces=[face(back,'#514744',[0,-side,0]),face(cap,'#885e44',[0,side,0],{eye:{side,y:front,radius}})];
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length,[x,z]=rim[i],angle=Math.atan2(z+rim[j][1],x+rim[j][0]);
      faces.push(face([back[i],back[j],cap[j],cap[i]],'#846958',[Math.cos(angle),0,Math.sin(angle)],{edge:null}));
    }
    return part(side<0?'forward eye':'reverse eye',faces);
  }
  const coreApothem=1.12,core=moduleZ('core hull',-1.50,1.50,coreApothem);
  const equipmentBay=row(1,eyeHousing(-1),core,eyeHousing(1));
  const radiators=[];
  for(const side of [-1,1]){
    const mount=arm('core',side,0);
    radiators.push(mount('socket',coreApothem,1.36,.40,.62,rail),mount('housing',1.36,2.16,.92,1.12,steel),
      mount('boom',2.16,2.95,.24,.24,steel),mount('radiator',2.95,6.70,.148,1.55,steel,'radiator'));
  }
  const assembly=row(2,
    solarBay('lower',-5.55,-1.72,.74,-3.75),
    moduleZ('lower collar',-1.72,-1.50,.58),
    row(0,equipmentBay,...radiators),
    moduleZ('upper collar',1.50,1.72,.64),
    solarBay('upper',1.72,5.55,.82,3.75),
    moduleZ('marked end',5.55,6.40,.53,true));

  // The cut runs from the outer top corner inward, through the full panel
  // thickness. Convex X slices share the exact outline used by both skins.
  function fracture(name,profile){
    const panel=parts.find(solid=>solid.name===name);
    const [lo,y0,bottom]=panel.min,[hi,y1,top]=panel.max;
    const ridge=profile.map(([u,v])=>[lo+(hi-lo)*u,bottom+(top-bottom)*v]);
    const outline=[[lo,bottom],[hi,bottom],...ridge.slice().reverse()];
    const at=(perimeter,y)=>perimeter.map(([x,z])=>[x,y,z]);
    const slices=[];
    for(let i=1;i<ridge.length;i++){
      const [x0,z0]=ridge[i-1],[x1,z1]=ridge[i];
      const end=[[x0,bottom],[x1,bottom],[x1,z1],[x0,z0]];
      const a=at(end,y0),b=at(end,y1),walls=[];
      for(let k=0;k<4;k++){
        const j=(k+1)%4,dx=end[j][0]-end[k][0],dz=end[j][1]-end[k][1],len=Math.hypot(dx,dz);
        walls.push(face([a[k],a[j],b[j],b[k]],k===2 && i>1?'#bc9479':'#705548',[dz/len,0,-dx/len],{edge:null}));
      }
      slices.push({min:[x0,y0,bottom],max:[x1,y1,Math.max(z0,z1)],
        faces:[...walls,face(a,'',[0,-1,0]),face(b,'',[0,1,0])],
        exterior:walls.filter((_,k)=>k===0||k===2||(k===1&&i===ridge.length-1)||(k===3&&i===1))});
    }
    panel.fracture={slices,walls:row(0,...slices),skins:panel.faces.filter(f=>f.grid).map(f=>{
      const y=f.points[0][1];
      const lip=at(ridge.slice(1),y);
      const marks=[];
      for(let i=1;i<lip.length;i++){
        const [x,,z]=lip[i-1],next=lip[i],dx=next[0]-x,dz=next[2]-z;
        // Exposed foil on the torn edge, plus individual hairlines running
        // into the surviving cells. Leave the broken corner open to space.
        marks.push([lip[i-1],next,i%2?'#edbe8a':'#bca79a',1.15]);
        if(i%2){
          const tip=[x+dx*.26,y,z+dz*.26],fork=[tip[0]-.12,y,tip[2]-.12];
          marks.push([tip,fork,'#523932',1.1],[fork,[fork[0]-.16,y,fork[2]-.05],'#8a6450',.75]);
        }
      }
      const charred=lip.map(([x,,z],i)=>[x,y,z-(i===0?0:.06+.08*(i%3))]);
      return {face:f,outline:at(outline,y),marks,scorch:[...lip,...charred.reverse()]};
    })};
  }
  fracture('upper +X array',[[0,1],[.61,1],[.666,.90],[.688,.92],[.708,.84],[.765,.82],[.80,.67],
    [.828,.69],[.89,.54],[.957,.57],[.978,.48],[1,.46]]);
  fracture('core +X radiator',[[0,1],[.63,1],[.66,.91],[.69,.94],[.71,.63],[.785,.60],[.81,.46],
    [.90,.48],[.924,.53],[.945,.28],[1,.25]]);

  function forEachVisibleFace(eye,draw,damaged=false){
    const visible=f=>dot(f.normal,eye)>f.plane+tolerance;
    function visit(node){
      if(node.faces){
        if(damaged && node.fracture){
          visit(node.fracture.walls);
          for(const skin of node.fracture.skins)if(visible(skin.face))draw(skin.face,skin);
        }else{
          for(const f of node.exterior??node.faces)if(visible(f))draw(f);
        }
        return;
      }
      const {axis,children}=node;
      // On each side of the eye, visit the farthest slab first. A ray can
      // reach only one side before it reaches the slab containing the eye.
      let i=0;
      while(i<children.length && children[i].max[axis]<=eye[axis])visit(children[i++]);
      for(let j=children.length-1;j>=i;j--)visit(children[j]);
    }
    visit(assembly);
  }

  // Clip the segment against each convex part's actual rendered face planes.
  // The capture envelope has a separate gameplay meaning and includes open gaps.
  function crosses(from,to,pose,damaged=false){
    if(pose?.id){from=pose.local(from);to=pose.local(to);}
    if(Flight.half.some((h,i)=>Math.min(from[i],to[i])>h || Math.max(from[i],to[i])<-h))return false;
    const delta=sub(to,from);
    function intersects(solid){
      if(solid.min.some((lo,i)=>Math.max(from[i],to[i])<lo-tolerance || Math.min(from[i],to[i])>solid.max[i]+tolerance))return false;
      if(damaged && solid.fracture)return solid.fracture.slices.some(intersects);
      let enter=0,leave=1;
      for(const f of solid.faces){
        const gap=f.plane-dot(f.normal,from),step=dot(f.normal,delta);
        if(Math.abs(step)<tolerance){
          if(gap < -tolerance)return false;
        }else{
          if(step>0)leave=Math.min(leave,gap/step);else enter=Math.max(enter,gap/step);
          if(enter>leave+tolerance)return false;
        }
      }
      return true;
    }
    return parts.some(intersects);
  }
  return {parts,forEachVisibleFace,crosses};
})();
