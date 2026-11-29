'use strict';

// All coordinates here are cosmetic. The station solids remain the authority
// for visibility, swept tool impacts and the orientation of the capture box.
const Storm = (() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const colors = {ink:'#f5e9d9', muted:'#cdbeb5', line:'#55413c', ember:'#ffa465',
    gold:'#f2c27d', coast:'#ace5d4', preview:'#dfb3fd', hazard:'#ffc260'};
  const tau = Math.PI*2;
  function lit(hex, strength, ambient) {
    const value = parseInt(hex.slice(1),16);
    const channels = [value>>16,(value>>8)&255,value&255];
    return '#'+channels.map((v,i)=>Math.min(255,Math.round(v*ambient+[228,91,31][i]*strength)).toString(16).padStart(2,'0')).join('');
  }
  function point(radius, angle, y=0) {
    return [radius*Math.cos(angle),y,radius*Math.sin(angle)];
  }
  const hoops = [6.52,5.27].map(radius=>Array.from({length:49},(_,i)=>point(radius,tau*i/48)));
  const sectors=Array.from({length:6},(_,i)=>hoops[0].slice(i*8+1,i*8+5));
  const spokes = Array.from({length:12},(_,i)=>[point(1.37,tau*i/12),point(6.52,tau*i/12)]);
  for(const part of Station.parts)for(const face of part.faces){
    const n=face.normal, center=face.points.reduce((sum,p)=>sum.map((v,i)=>v+p[i]/face.points.length),[0,0,0]);
    // The two exposed emitter lips spill light onto both sides of the array.
    const delta=Flight.sub([0,center[1]<0?-1.57:1.57,0],center);
    const distance=Flight.norm(delta);
    const light=Math.max(0,Flight.dot(n,delta)/Math.max(distance,.01))/(1+distance*distance*.075);
    const ambient=.32+.12*Math.max(0,Flight.dot(n,[.5,-.38,.78]));
    face.color=lit(face.color,light,ambient);
    if(face.edge)face.edge=lit(face.edge,.15+light*.65,.56);
    if(face.tones){
      face.tones=face.tones.map((color,i)=>lit(color,light*(i===0 ? 1.22 : .67),ambient));
    }
    if(!face.grid)continue;
    const [x0,y,z0]=face.points[0],[x1,,z1]=face.points[2];
    const hot=lit('#a39083',.38+light,.35),shadow=lit('#645357',.018,.48);
    face.tones=Math.abs(x0)<Math.abs(x1)?[hot,shadow]:[shadow,hot];
    const uv=(u,v)=>[x0+(x1-x0)*u,y,z0+(z1-z0)*v];
    const onPanel=p=>(p[0]-x0)*(p[0]-x1)<=0 && (p[2]-z0)*(p[2]-z1)<=0;
    face.arcBands=[];
    for(const ring of hoops)for(let i=1;i<ring.length;i++){
      const a=ring[i-1],b=ring[i];
      if(onPanel(a)&&onPanel(b))face.arcBands.push([[a[0],y,a[2]],[b[0],y,b[2]]]);
    }
    // Short printed register marks stay attached to their panel and use the
    // existing grid's projected-spacing cutoff in each lens.
    face.grid[0]=face.grid[0].map((_,i)=>{
      const u=(i+1)/face.divisions[0],v=(i%3)*.13+.14;
      return [uv(u,v),uv(u,v+(i%2?.27:.46)),'#c27e5f'];
    });
    face.grid[1]=face.grid[1].map((_,i)=>{
      const v=(i+1)/face.divisions[1];
      return [uv(.08+i*.09,v),uv(.89-i*.06,v),'#79514a'];
    });
  }

  function tile(size,draw){
    const c=document.createElement('canvas');c.width=c.height=size;
    const ctx=c.getContext('2d');ctx.translate(size/2,size/2);ctx.scale(size/2,size/2);
    draw(ctx);return c;
  }
  // Optical artwork is in the cap's own plane. Draw the fixed socket and
  // the smaller tracking lens separately, in either the storm or rescue light.
  const polar=(r,a)=>[r*Math.cos(a),r*Math.sin(a)];
  const circle=Array.from({length:32},(_,i)=>polar(1,tau*i/32));
  const blades=Array.from({length:8},(_,i)=>{
    const a=tau*i/8;
    return [polar(.80,a),polar(.61,a+.25),polar(.43,a+.31),polar(.60,a+.18)];
  });
  const pins=Array.from({length:4},(_,i)=>{
    const a=tau*i/4+.28;
    return [polar(.88,a),polar(.94,a),polar(.94,a+.15),polar(.88,a+.15)];
  });
  const eyes={circle,blades,pins,
    frame:[[0,'#ec963f','#cbad6b'],[.62,'#c9632c','#997443'],[.79,'#392527','#392f27'],
      [.84,'#211919','#221e19'],[.92,'#cd8150','#c0a066'],[1,'#44302a','#534333']],
    lens:[[0,'#fff1ba','#fff2c9'],[.36,'#ffce67','#f3d889'],[.70,'#ff973c','#dfb45f'],
      [.92,'#d26529','#ad883f'],[1,'#9a4226','#876a38']]};
  const fog=tile(192,c=>{
    // Small transparent texture; a completely clear central ellipse survives
    // resizing. It is composited before guidance and the reticle.
    const wash=c.createRadialGradient(0,0,.65,0,0,1.36);
    wash.addColorStop(0,'rgba(212,216,210,0)');wash.addColorStop(.42,'rgba(194,196,190,.13)');
    wash.addColorStop(.78,'rgba(210,198,184,.52)');wash.addColorStop(1,'rgba(230,216,201,.86)');
    c.fillStyle=wash;c.fillRect(-1,-1,2,2);
  });
  const debrisTones = new Map(Debris.pieces.map(body=>[body.colors,
    [0,.16,.36,.60].map(strength=>body.colors.map(c=>lit(c,strength,.78)))]));
  return {colors,motion,hoops,sectors,spokes,eyes,fog,debrisTones};
})();
