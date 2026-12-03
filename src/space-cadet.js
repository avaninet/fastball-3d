'use strict';

const SpaceCadet=(()=>{
  const available=(s,begun,playing)=>begun && !playing && !s.done && !s.sightOnly;
  const number=(value,places=2)=>Number(value.toFixed(places)).toFixed(places).replace('-','−');
  const vector=(v,places=2)=>'('+v.map(x=>number(x,places)).join(', ')+')';
  const axisNote='The station is the origin. +X points away from Earth, +Y along the station’s orbit, and +Z above the orbital plane.';

  // All markup and numeric substitutions below are generated from the frozen flight.
  function formula(reading,expression){
    return '<math aria-label="'+reading+'"><mrow>'+expression+'</mrow></math>';
  }
  const subscript=(symbol,index)=>'<msub><mi>'+symbol+'</mi><mi>'+index+'</mi></msub>';
  const calc=text=>'<p class="arithmetic">'+text+'</p>';
  const say=text=>'<p>'+text+'</p>';
  function vectorTable(rows){
    return '<table class="componentTable" aria-label="Station-frame components"><thead><tr><th scope="col">Quantity</th>'+
      ['X','Y','Z'].map(axis=>'<th scope="col">'+axis+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([label,v,places])=>'<tr><th scope="row">'+label+'</th>'+
        v.map((x,i)=>'<td><span class="axisLabel" aria-hidden="true">'+'XYZ'[i]+'</span>'+number(x,places)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function quantities(rows){
    return '<dl>'+rows.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  }
  function snapshot(s){
    const oxygen=Math.max(0,s.limit-s.time);
    const live=s.forecast.hits.slice(s.hitIndex).map(hit=>({...hit,t:Flight.clamp(hit.t-s.age,0,oxygen)}));
    const coastWindow=s.index===0?60:s.index===3?120:0;
    const coastIntercept=coastWindow>0 && ((live[0]?.t??Infinity)<=Math.min(coastWindow,oxygen) || Flight.inside(s.pos.p,s.pose));
    const testsCapture=coastIntercept || s.index===2 || s.index>=3;
    const grab=live.find(hit=>Flight.canGrab(hit,s.soft));
    return {p:s.pos.p.slice(),v:s.pos.v.slice(),mode:s.mode,pose:s.pose,captureRule:s.soft,
      practiceLimit:testsCapture && !s.soft,coastIntercept,time:s.time,oxygen,nextEntry:live[0],
      horizon:grab?grab.t:oxygen,grab,orbital:s.mode==='Orbital'};
  }
  function eventTime(s,offset){
    const clock=' (flight time '+number(s.time+offset)+' s)';
    if(offset===0)return 'at the pause'+clock;
    return (offset<0?'':'+')+number(Math.abs(offset))+' s '+(offset<0?'before':'after')+' the pause'+clock;
  }
  // Round at the boundary of each displayed operation. Event searches always use
  // the original flight, including its time, orientation and collision geometry.
  const round=(value,places)=>Number(value.toFixed(places));
  const rounded=(v,places)=>v.map(value=>round(value,places));
  const orbitRate=round(Flight.n,8);
  const orbitalRate=['Orbit rate, n',number(orbitRate,8)+' rad/s'];
  const poseLabel=pose=>pose.id?pose.label:'Level station';
  const norm=Flight.norm;
  const axes=['x','y','z'];
  const zCoast=formula('Z equals initial Z times cosine of a plus initial cross-track velocity times sine of a divided by n.',
    '<mi>z</mi><mo>=</mo>'+subscript('z','0')+'<mi>cos</mi><mo>(</mo><mi>a</mi><mo>)</mo><mo>+</mo>'+
    '<mfrac>'+subscript('v','z0')+'<mi>n</mi></mfrac><mi>sin</mi><mo>(</mo><mi>a</mi><mo>)</mo>');
  function reading(s){
    return {p:rounded(s.p,4),v:rounded(s.v,6)};
  }
  function readingsTable(w){
    return vectorTable([['Position p<sub>0</sub> (m)',w.p,4],['Velocity v<sub>0</sub> (m/s)',w.v,6]]);
  }
  function windowNote(s,usual){
    return s.horizon<usual?say('The coast interval ends early at '+(s.grab?'the predicted qualifying grab':'oxygen expiry')+'.'):'';
  }
  function orbitalTerms(t){
    const a=round(orbitRate*t,9),sin=round(Math.sin(a),10),k=round(1-Math.cos(a),10);
    return {a,sin,k,B:round(sin/orbitRate,7),H:round(2*k/orbitRate,7),D:round((4*sin-3*a)/orbitRate,7)};
  }
  function coefficients(c,t){
    return calc('a = nt ≈ '+number(orbitRate,8)+' × '+number(t)+' ≈ '+number(c.a,9)+' rad')+
      calc('s = sin(a) ≈ '+number(c.sin,10)+',   k = 1 − cos(a) ≈ '+number(c.k,10))+
      calc('B = s/n ≈ '+number(c.B,7)+' s,   H = 2k/n ≈ '+number(c.H,7)+' s,   D = (4s − 3a)/n ≈ '+number(c.D,7)+' s');
  }
  function zValue(w,a){
    return round(w.p[2]*Math.cos(a)+(w.v[2]/orbitRate)*Math.sin(a),4);
  }
  function zWork(w,a){
    return zCoast+calc('z ≈ ('+number(w.p[2],4)+') cos('+number(a,9)+') + ('+number(w.v[2],6)+' / '+number(orbitRate,8)+') sin('+number(a,9)+') ≈ '+number(zValue(w,a),4)+' m');
  }
  function orbitalPosition(w,c){
    const [x,y]=w.p,[vx,vy]=w.v;
    const terms=[rounded([x,3*c.k*x,c.B*vx,c.H*vy],4),rounded([y,6*(c.sin-c.a)*x,-c.H*vx,c.D*vy],4)];
    const p=[...terms.map(row=>round(row.reduce((a,b)=>a+b,0),4)),zValue(w,c.a)];
    return {terms,p};
  }
  function planeWork(o){
    const names=['x<sub>0</sub> + 3kx<sub>0</sub> + Bv<sub>x0</sub> + Hv<sub>y0</sub>','y<sub>0</sub> + 6(s − a)x<sub>0</sub> − Hv<sub>x0</sub> + Dv<sub>y0</sub>'];
    return o.terms.map((row,i)=>calc(axes[i]+' = '+names[i]+' ≈ '+row.map(v=>'('+number(v,4)+')').join(' + ')+' ≈ '+number(o.p[i],4)+' m')).join('');
  }
  function straightPosition(w,t){
    return rounded(Flight.add(w.p,Flight.scale(w.v,t)),4);
  }
  function coastWork(w,t,orbital,relative=false){
    if(!orbital){
      const p=straightPosition(w,t);
      return {p,html:calc((relative?'r(t) = r<sub>0</sub> + tw<sub>0</sub>':'p(t) = p<sub>0</sub> + tv<sub>0</sub>')+' ≈ '+vector(w.p,4)+' + '+number(t)+' × '+vector(w.v,6)+' ≈ '+vector(p,4)+' m')};
    }
    const c=orbitalTerms(t),o=orbitalPosition(w,c);
    return {p:o.p,html:coefficients(c,t)+planeWork(o)+zWork(w,c.a)};
  }
  function velocityWork(state,duration,frame=''){
    const w=reading(state),t=round(duration,2),a=orbitalTerms(t).a;
    const sin=round(Math.sin(a),10),cos=round(Math.cos(a),10),[x,,z]=w.p,[vx,vy,vz]=w.v,n=orbitRate;
    const values=[3*n*x*sin+cos*vx+2*sin*vy,-6*n*x*(1-cos)-2*sin*vx+(4*cos-3)*vy,-n*z*sin+cos*vz];
    const equations=['3nx<sub>0</sub> sin(a) + v<sub>x0</sub> cos(a) + 2v<sub>y0</sub> sin(a)',
      '−6nx<sub>0</sub>(1 − cos(a)) − 2v<sub>x0</sub> sin(a) + (4cos(a) − 3)v<sub>y0</sub>','−nz<sub>0</sub> sin(a) + v<sub>z0</sub> cos(a)'];
    const html='<details><summary>Work the three orbital velocity components</summary>'+
      say('Differentiate the Clohessy–Wiltshire position equations with respect to coast time. '+frame+' Start with p<sub>0</sub> = '+vector(w.p,4)+' m and v<sub>0</sub> = '+vector(w.v,6)+' m/s.')+
      calc('a = nt ≈ '+number(n,8)+' × '+number(t)+' ≈ '+number(a,9)+' rad')+
      calc('sin(a) ≈ '+number(sin,10)+',   cos(a) ≈ '+number(cos,10))+
      equations.map((eq,i)=>calc('v<sub>'+axes[i]+'</sub>(t) = '+eq+' ≈ '+number(values[i],6)+' m/s')).join('')+'</details>';
    return {v:rounded(values,6),html};
  }
  function project(v,pose,places){
    return rounded(pose.axes.map(axis=>Flight.dot(rounded(axis,6),v)),places);
  }
  function clampBox(q){
    return q.map((x,i)=>Flight.clamp(x,-Flight.half[i],Flight.half[i]));
  }
  function stationAxes(pose){
    return '<details><summary>Station axes and grab volume</summary>'+
      say(poseLabel(pose)+'. The orientation stays fixed during this flight. Tilt changes where the box faces lie. The coast equations still use radial, along-track and cross-track coordinates. The grab box has half-widths '+vector(Flight.half,1)+' m. '+
        (pose.id?'The game rotates the box about X, then about the fixed Z axis. The columns of A are the station axes. Take the dot product with each axis below to turn a flight position into local box coordinates.':'The local box axes coincide with the flight axes, so the rotation matrix A is the identity.'))+
      vectorTable(pose.axes.map((v,i)=>['Local '+axes[i].toUpperCase()+' axis',v,6]))+'</details>';
  }
  function clearanceWork(q){
    const b=clampBox(q),delta=rounded(Flight.sub(q,b),4);
    return calc('b = clamp(q(t), −h, +h) ≈ '+vector(b,4)+' m')+
      calc('q(t) − b ≈ '+vector(q,4)+' − '+vector(b,4)+' ≈ '+vector(delta,4)+' m')+
      calc('gap = ‖q(t) − b‖ ≈ '+number(norm(delta),3)+' m');
  }
  const flightCheck=(s,text)=>say('<strong>Flight check.</strong> '+text);
  function interceptSpeed(speed,rule){
    const limit=Flight.captureLimit(rule);
    const nearLimit=rule && !Flight.softEnough(speed,rule) && round(speed,5)===limit;
    return number(speed,nearLimit?9:5);
  }
  function coastEnding(s,flight){
    const hazard=flight.debrisPieces?Debris.forecast(s,s.time,s.horizon,s.mode,flight.debrisPieces).hit:null;
    if(hazard && (!s.grab || hazard.t<s.horizon-1e-8))return hazard.body.short+' contact '+eventTime(s,hazard.t)+'.';
    if(s.grab)return 'Tommi secures the bars '+eventTime(s,s.grab.t)+' at '+interceptSpeed(s.grab.speed,s.captureRule)+' m/s.';
    return 'Oxygen expires '+eventTime(s,s.oxygen)+' before a qualifying grab.';
  }
  function firmExercise(s,flight,firmThrow=''){
    const entries=Flight.entries(s,s.oxygen,s.mode,false,'firm',s.pose),grab=entries.find(h=>Flight.canGrab(h,'firm'));
    const firm={...s,captureRule:'firm',nextEntry:entries[0],grab,horizon:grab?.t??s.oxygen};
    const first=entries[0];
    let comparison=say('The coast has no station entry before oxygen expiry.');
    if(first){
      const limit=Flight.captureLimit('firm'),digits=Math.abs(first.speed-limit)<0.00001?9:5;
      const speed=round(first.speed,digits),margin=round(limit-speed,digits);
      comparison=calc('Speed margin = limit − entry speed ≈ '+number(limit,3)+' − '+number(speed,digits)+' ≈ '+number(margin,digits)+' m/s')+
        say(Flight.canGrab(first,'firm')?'The entry is within the Firm limit.':'The entry is '+number(-margin,digits)+' m/s above the Firm limit.');
    }
    return ['Hypothetical exercise · Would Firm capture succeed?',
      say('Keep the coast from this pause and apply '+Readout.capture('firm')+' to station entry.')+comparison+
      (first && !Flight.canGrab(first,'firm')?say(stationVerdict(firm,stationPass(firm))):'')+
      (first && s.orbital?velocityWork(s,first.t).html:'')+
      say('<strong>Firm exercise outcome without a throw.</strong> '+coastEnding(firm,flight))+firmThrow];
  }
  function tether(s){
    const t=round(Math.min(60,s.horizon),2),w=reading(s),steps=[];
    let p;
    if(s.orbital){
      const c=orbitalTerms(t),o=orbitalPosition(w,c);
      steps.push(['Find the orbital angle',say('The reference axes turn with the orbit. Use radians on your calculator.')+
        calc('a = nt ≈ '+number(orbitRate,8)+' × '+number(t)+' ≈ '+number(c.a,9)+' rad')]);
      steps.push(['Calculate cross-track position',say('Z measures height above or below the orbital plane. Only initial Z and its velocity enter this equation.')+zWork(w,c.a)]);
      steps.push(['Find the two in-plane coordinates',say('X and Y affect each other in orbital motion. Use these coefficients to complete the position vector.')+
        coefficients(c,t)+planeWork(o)+calc('p(t) ≈ '+vector(o.p,4)+' m')]);
      p=o.p;
    }else{
      const dy=round(w.v[1]*t,4);
      p=straightPosition(w,t);
      p[1]=round(w.p[1]+dy,4);
      steps.push(['Find the change along Y',say('Multiply signed velocity by time. The seconds cancel, leaving metres.')+
        calc('Δy = v<sub>y0</sub>t ≈ ('+number(w.v[1],6)+' m/s) × '+number(t)+' s ≈ '+number(dy,4)+' m')]);
      steps.push(['Add it to the starting position',say('Positive Y is ahead of the station along its orbit. Negative Y is behind it.')+
        calc('y(t) = y<sub>0</sub> + Δy ≈ '+number(w.p[1],4)+' + ('+number(dy,4)+') ≈ '+number(p[1],4)+' m')]);
      steps.push(['Try X and Z',[0,2].map(i=>calc(axes[i]+'(t) ≈ '+number(w.p[i],4)+' + ('+number(w.v[i],6)+') × '+number(t)+' ≈ '+number(p[i],4)+' m')).join('')]);
    }
    const q=project(p,s.pose,4);
    steps.push(['Read the distance to the bars',say('Express the final position in the box axes. Clip each coordinate to its two faces to find the nearest point b.')+
      calc('q(t) = Aᵀp(t) ≈ '+vector(q,4)+' m')+clearanceWork(q)+
      flightCheck(s,'Using unrounded readings, clearance goes from '+number(Flight.clearance(s.p,s.pose),3)+' m at pause to '+number(Flight.clearance(Flight.motion(s,Math.min(60,s.horizon),s.mode).p,s.pose),3)+' m at the end of this interval. The hand result can differ in the last digit.')+
      (s.coastIntercept?stationCheckAtPause(s):'')]);
    return {question:'Where will Tommi be after this coast?',prompt:s.orbital?'Start with Z. How high above the orbital plane will Tommi be if she coasts without another throw?':'Start with Y. Where along the station’s orbit will Tommi be if she coasts without another throw?',
      given:readingsTable(w)+quantities([['Coast interval, t',number(t)+' s'],['Oxygen remaining',number(s.oxygen)+' s'],['Flight capture rule',Readout.capture(s.captureRule)],...(s.orbital?[orbitalRate]:[])])+say(axisNote)+stationAxes(s.pose)+windowNote(s,60),steps};
  }

  function lateral(s,flight){
    const last=flight.log.releases.at(-1),tool=last?last.tool:selected,gear=Flight.gear[tool];
    const rack=last?last.rack:flight.mask,percent=last?last.power:power;
    const dir=rounded(last?last.dir:Flight.direction(yaw,pitch),6);
    const before=rounded(last?last.before:s.v,6),mass=round(Flight.mass(rack),1);
    const u=round(gear.speed*percent/100,3),kick=round(gear.mass/mass*u,7);
    const change=rounded(Flight.scale(dir,-kick),6),after=rounded(Flight.add(before,change),6);
    const toolV=rounded(Flight.add(after,Flight.scale(dir,u)),6);
    const start=Math.abs(before[0]),removed=round(start-Math.abs(after[0]),6);
    let result;
    if(!start)result='The pre-throw X speed is zero. The pitch leaves '+number(Math.abs(after[0]),6)+' m/s on X.';
    else result=(removed<0?'The throw adds ':'The throw removes ')+number(Math.abs(removed),6)+' m/s '+(removed<0?'to':'from')+' the pre-throw '+number(start,6)+' m/s of X speed ('+number(100*Math.abs(removed)/start,1)+'%).'+
      (before[0]*after[0]<0?' Tommi reverses direction on X.':'');
    const stop=100*before[0]*mass/(gear.mass*gear.speed*dir[0]);
    const cancel=!start?'':!(stop>0) || !dir[0]?'This bearing cannot cancel the pre-throw X drift.':
      stop>100?'That exceeds full power at this bearing.':
      'Exact X cancellation needs '+number(stop,2)+'%. The nearest available power stop is '+Flight.snapPower(stop)+'%.';
    const position=last?last.p:s.p,actual=last?last.v:Flight.release(s,tool,percent,Flight.direction(yaw,pitch),rack).v;
    const rateBefore=barRangeRate({p:position,v:before},s.pose),rateAfter=barRangeRate({p:position,v:actual},s.pose);
    const opening=!last && rateAfter>0 && rateAfter>rateBefore?say('This aim increases the rate at which the gap to the bars opens, from '+number(rateBefore,5)+' to '+number(rateAfter,5)+' m/s.'):'';
    const elapsed=Math.min(60,flight.limit-(last?.time??s.time));
    const drift=s.orbital?velocityWork({p:position,v:after},elapsed):null;
    return {question:'How does this pitch change the sideways drift?',givenTitle:last?'Given at release · '+eventTime(s,last.time-s.time):'Given at pause',
      prompt:(last?'Revisit your recorded pitch':'Try a hypothetical pitch at this pause')+' with the '+gear.name.toLowerCase()+'. Follow the momentum before and immediately after release.',
      given:vectorTable([['Suit velocity before (m/s)',before,6],['Throw direction d',dir,6]])+quantities([['Tool mass, m',number(gear.mass,1)+' kg'],['Suit and rack before release, M',number(mass,1)+' kg'],['Full-power separation speed',number(gear.speed,1)+' m/s'],['Power',percent+'%']])+
        say(flight.story?'Story reloads the tool after each pitch, so every release starts with the full rack mass.':'In Single-use, earlier throws reduce the rack mass. Use the mass immediately before this pitch.')+
        say('d is the release direction in the flight axes. '+axisNote),
      steps:[['Find the release speed',say('Scale the full-power separation speed by the power fraction.')+calc('u = '+number(gear.speed,1)+' × '+percent+'/100 = '+number(u,3)+' m/s')],
        ['Balance the momentum',say('Suit and tool shared one velocity before the pitch. Equal and opposite impulses send the suit back along the throw direction.')+
          calc('j = (m/M)u ≈ ('+number(gear.mass,1)+' / '+number(mass,1)+') × '+number(u,3)+' ≈ '+number(kick,7)+' m/s')+
          calc('Δv = −jd ≈ −'+number(kick,7)+' × '+vector(dir,6)+' ≈ '+vector(change,6)+' m/s')],
        ['Check the residual slide',calc('Signed change Δv<sub>x</sub> ≈ '+number(change[0],6)+' m/s')+calc('v<sub>x, after</sub> ≈ '+number(before[0],6)+' + ('+number(change[0],6)+') ≈ '+number(after[0],6)+' m/s')+say(result)+
          (start && dir[0]?calc('Power for zero X = 100 v<sub>x, before</sub>M / (m × full-power speed × d<sub>x</sub>) ≈ 100 × ('+number(before[0],6)+') × '+number(mass,1)+' / ('+number(gear.mass,1)+' × '+number(gear.speed,1)+' × ('+number(dir[0],6)+')) ≈ '+number(stop,2)+'%'):'')+say(cancel)+opening],
        ['Compare the suit and the tool',calc('v<sub>suit</sub> = v<sub>before</sub> + Δv ≈ '+vector(after,6)+' m/s')+calc('speed = ‖v<sub>suit</sub>‖ ≈ '+number(norm(after),5)+' m/s')+
          calc('v<sub>tool</sub> = v<sub>suit</sub> + ud ≈ '+vector(toolV,6)+' m/s')+flightCheck(s,(last?'The release log records':'The game predicts')+' a post-throw suit velocity of '+vector(actual,6)+' m/s. Rounding the recoil by hand can change its last digit.')+
          (drift?say('Coast from release for '+number(elapsed)+' s without another pitch. The coupled orbital motion gives v<sub>x</sub> ≈ '+number(drift.v[0],6)+' m/s by then.')+drift.html:say('Each velocity stays constant during a straight coast.'))]]};
  }

  function stationPass(s){
    if(Flight.inside(s.p,s.pose))return {t:0,state:s,kind:'inside'};
    if(s.nextEntry){
      const t=s.nextEntry.t;
      return {t,state:Flight.motion(s,t,s.mode),kind:'entry'};
    }
    const near=Flight.forecast(s,s.oxygen,s.mode,false,false,s.pose).near;
    return {t:near.t,state:Flight.motion(s,near.t,s.mode),kind:'miss'};
  }
  function stationVerdict(s,pass){
    const speed=norm(pass.state.v),at=eventTime(s,pass.t);
    const limit=number(Flight.captureLimit(s.captureRule),3);
    if(pass.kind==='miss')return 'Closest remaining pass '+at+' with '+number(Flight.clearance(pass.state.p,s.pose),3)+' m of clearance. No qualifying grab before oxygen expiry.';
    const fast=s.captureRule && !Flight.softEnough(speed,s.captureRule);
    const lead=(pass.kind==='inside'?'Tommi is inside the grab volume now':'Tommi enters the grab volume '+at)+' at '+interceptSpeed(speed,s.captureRule)+' m/s'+(fast?', above the '+limit+' m/s limit.':'.');
    if(!s.grab)return lead+' No qualifying grab before oxygen expiry.';
    if(!fast)return lead+' That speed qualifies.';
    const before=Math.max(pass.t,s.horizon-Math.min(0.001,(s.horizon-pass.t)/2));
    const slowing=Flight.inside(Flight.motion(s,before,s.mode).p,s.pose);
    return lead+(slowing?' Orbital motion slows Tommi to the limit inside the bars.':' A later entry meets the speed limit.')+
      ' The qualifying grab is '+eventTime(s,s.horizon)+' at '+number(s.grab.speed,5)+' m/s.';
  }
  function stationCheckAtPause(s){
    const pass=stationPass(s);
    return flightCheck(s,stationVerdict(s,pass))+
      (s.orbital && pass.kind==='entry'?velocityWork(s,pass.t,'Start at the pause and carry the coast to station entry.').html:'');
  }
  function wide(s){
    const w=reading(s),q0=project(w.p,s.pose,4),u=project(w.v,s.pose,7);
    const pass=stationPass(s),oxygen=round(s.oxygen,2);
    let t=round(pass.t,2),fromWindows=false;
    const steps=[['Turn into the station axes',say('q<sub>0</sub> and u<sub>0</sub> are the local position and velocity at the pause. A contains the three station axes as columns. Multiply by its transpose to get each dot product.')+
      calc('q<sub>y0</sub> ≈ '+vector(s.pose.axes[1],6)+' · '+vector(w.p,4)+' ≈ '+number(q0[1],4)+' m')+
      calc('q<sub>0</sub> = Aᵀp<sub>0</sub> ≈ '+vector(q0,4)+' m,   u<sub>0</sub> = Aᵀv<sub>0</sub> ≈ '+vector(u,7)+' m/s')]];
    let q;
    if(s.orbital){
      const coast=coastWork(w,t,true);
      q=project(coast.p,s.pose,4);
      steps.push(['Follow the curved path past the faces',say('Project the curved coast into the station axes. For each local coordinate, bracket crossings of both faces and bisect to locate them. Check the crossings in order for the first time all three coordinates are inside. For a miss, narrow the interval around the smallest box clearance. Evaluate this pass '+eventTime(s,pass.t)+'.')+
        '<details><summary>Work the orbital position</summary>'+coast.html+'</details>'+
        calc('p(t) ≈ '+vector(coast.p,4)+' m')+
        say('Compare each coordinate with its pair of faces. The half-widths are '+vector(Flight.half,1)+' m.')]);
    }else{
      let lo=0,hi=oxygen;
      const windows=Flight.half.map((h,i)=>{
        if(!u[i]){
          const inside=Math.abs(q0[i])<=h;
          if(!inside)hi=-1;
          return ['XYZ'[i],inside?'Entire coast':s.pose.local(s.v)[i]===0?'Never inside':'Outside throughout at the printed precision'];
        }
        const times=[(-h-q0[i])/u[i],(h-q0[i])/u[i]].map(v=>round(v,2)).sort((a,b)=>a-b);
        const begin=Math.max(0,times[0]),end=Math.min(oxygen,times[1]);
        lo=Math.max(lo,begin);hi=Math.min(hi,end);
        const span=number(times[0])+' to '+number(times[1])+' s';
        const label=times[1]<0?'Already past ('+span+')':times[0]>oxygen?'After oxygen expiry ('+span+')':number(begin)+' to '+number(end)+' s';
        return ['XYZ'[i],label];
      });
      const faces=u[1]?[-1,1].map(sign=>{
        const h=sign*Flight.half[1];
        return calc('Y face at '+number(h,1)+' m: t ≈ ('+number(h,1)+' − ('+number(q0[1],4)+')) / ('+number(u[1],7)+') ≈ '+number((h-q0[1])/u[1])+' s');
      }).join(''):say('Y velocity rounds to zero. Compare the present local Y coordinate with the two Y faces.');
      steps.push(['Find the three time windows',say('All face times and windows below are seconds from the pause. On each axis solve −h ≤ q<sub>0</sub> + u<sub>0</sub>t ≤ h. A negative face time is in the past. Keep the part between now (t = 0) and oxygen expiry. A zero component stays inside or outside for the entire coast.')+
        faces+quantities(windows)+say(lo<=hi?'Using the printed readings, the common interval runs from t = '+number(lo)+' s to t = '+number(hi)+' s.':'The three windows have no common time in the remaining coast.')]);
      if(pass.kind==='entry' && lo<=hi){
        t=lo;
        fromWindows=true;
      }
      q=rounded(Flight.add(q0,Flight.scale(u,t)),4);
    }
    steps.push(['Measure the clearance',say(pass.kind==='inside'?'Tommi is already inside. Measure clearance now, at t = 0.':
      fromWindows?'Use the hand estimate for the start of the common window, t = '+number(t)+' s. Find Tommi’s local position at that time, then clamp it to the box.':
      'Use the flight solver’s '+(pass.kind==='entry'?'next entry':'closest remaining pass')+' '+eventTime(s,pass.t)+'. Evaluate the local position at that time before clamping it to the box.')+
      (s.orbital?calc('At t = '+number(t)+' s, q(t) ≈ '+vector(q,4)+' m'):calc('q(t) = q<sub>0</sub> + u<sub>0</sub>t ≈ '+vector(q0,4)+' + '+vector(u,7)+' × '+number(t)+' ≈ '+vector(q,4)+' m'))+clearanceWork(q)]);
    if(pass.kind==='miss'){
      const over=q.map((value,i)=>Math.max(0,Math.abs(value)-Flight.half[i]));
      const outside=over.map((d,i)=>d>0?'local '+axes[i].toUpperCase()+' by '+number(d,4)+' m':null).filter(Boolean);
      const handMiss=outside.length?'The hand calculation puts Tommi outside on '+outside.join(' and ')+'.':'At the printed precision, the hand calculation puts Tommi on or inside every face.';
      steps.push(['How far off is this approach?',say(handMiss+' A capture-speed test applies only inside the bars.')+flightCheck(s,stationVerdict(s,pass))]);
    }else{
      const components=s.orbital?velocityWork(s,t):null;
      const v=components?.v??w.v;
      steps.push(['Decide whether Tommi can hold on',say('Use the flight-frame velocity components at this instant. Take their length and apply the capture rule.')+
        (components?.html??'')+calc('speed ≈ ‖'+vector(v,6)+'‖ ≈ '+number(norm(v),5)+' m/s')+flightCheck(s,stationVerdict(s,pass))+
        say('Rounding the inputs can change the last digits of the hand speed and entry time, or put a coordinate just beyond a face.')]);
    }
    return {question:'Will this approach reach the bars at a speed Tommi can hold?',prompt:'Check when all three local coordinates are inside the box, then test the speed at that instant.',
      given:readingsTable(w)+quantities([['Oxygen remaining',number(oxygen)+' s'],['Grab half-widths, h',vector(Flight.half,1)+' m'],['Flight capture rule',Readout.capture(s.captureRule)],...(s.orbital?[orbitalRate]:[])])+stationAxes(s.pose),steps};
  }

  function transferStep(s,w,flight){
    const t=round(Math.min(360,s.oxygen),2),coast=coastWork(w,t,s.orbital);
    const e=coast.p.map(x=>-x);
    let solve,dv;
    if(s.orbital){
      const {B,H,D}=orbitalTerms(t),det=round(B*D+H*H,6);
      dv=rounded([(D*e[0]-H*e[1])/det,(H*e[0]+B*e[1])/det,e[2]/B],6);
      solve=say('Evaluate B, H and D at this deadline using the same definitions as the coast. Solve BΔv<sub>x</sub> + HΔv<sub>y</sub> = e<sub>x</sub> and −HΔv<sub>x</sub> + DΔv<sub>y</sub> = e<sub>y</sub> together.')+
        calc('B ≈ '+number(B,7)+' s,   H ≈ '+number(H,7)+' s,   D ≈ '+number(D,7)+' s')+
        calc('det = BD + H² ≈ '+number(B,7)+' × '+number(D,7)+' + ('+number(H,7)+')² ≈ '+number(det,6)+' s²')+
        calc('Δv<sub>x</sub> = (D e<sub>x</sub> − H e<sub>y</sub>) / det ≈ ('+number(D,7)+' × ('+number(e[0],4)+') − '+number(H,7)+' × ('+number(e[1],4)+')) / '+number(det,6)+' ≈ '+number(dv[0],6)+' m/s')+
        calc('Δv<sub>y</sub> = (H e<sub>x</sub> + B e<sub>y</sub>) / det ≈ ('+number(H,7)+' × ('+number(e[0],4)+') + '+number(B,7)+' × ('+number(e[1],4)+')) / '+number(det,6)+' ≈ '+number(dv[1],6)+' m/s')+
        calc('Δv<sub>z</sub> = e<sub>z</sub>/B ≈ '+number(e[2],4)+' / '+number(B,7)+' ≈ '+number(dv[2],6)+' m/s');
    }else{
      dv=rounded(Flight.scale(e,1/t),6);
      solve=calc('Δv = e/T ≈ '+vector(e,4)+' / '+number(t)+' ≈ '+vector(dv,6)+' m/s');
    }
    const maximum=Math.max(0,...Flight.gear.map((_,i)=>(flight.mask&(1<<i))?Flight.impulse(i,flight.mask):0));
    // Aim opposite the ideal impulse, then compare every remaining tool and legal
    // stop at that bearing. The criterion is velocity error, not guaranteed rescue.
    const bearing=Flight.angles(Flight.scale(dv,-1)).map(angle=>round(angle,2));
    const dir=Flight.direction(...bearing);
    let best=null;
    for(const [tool,gear] of Flight.gear.entries()){
      if(!(flight.mask&(1<<tool)))continue;
      for(let stop=10;stop<=100;stop+=Flight.powerStep){
        const after=Flight.release(s,tool,stop,dir,flight.mask),kick=Flight.sub(after.v,s.v);
        const error=norm(Flight.sub(kick,dv));
        if(!best || error<best.error)best={gear,tool,stop,after,kick,error};
      }
    }
    let legal=say('The rack is empty. The ideal correction cannot be delivered.'),firmThrow='';
    if(best){
      const rackAfter=Flight.rackAfterThrow(flight.mask,best.tool,flight.story);
      function throwVerdict(rule){
        const hits=Flight.entries(best.after,s.oxygen,s.mode,false,rule,s.pose);
        const first=hits.find(h=>h.t<=t),grab=hits.find(h=>Flight.canGrab(h,rule));
        if(!rackAfter && !grab)return 'This spends the last tool. The game ends the flight at release because no qualifying grab lies ahead.';
        if(grab && grab.t<=t)return 'Tommi secures the bars '+eventTime(s,grab.t)+' at '+interceptSpeed(grab.speed,rule)+' m/s.';
        if(first)return 'Entry occurs '+eventTime(s,first.t)+' at '+interceptSpeed(first.speed,rule)+' m/s, above the limit. No grab qualifies by the deadline.';
        return 'Tommi misses the grab volume through the deadline.';
      }
      legal=say('<strong>One throw you can make.</strong> At heading '+number((bearing[0]+360)%360)+'° and elevation '+number(bearing[1])+'°, the '+best.gear.name.toLowerCase()+' at '+best.stop+'% gives the smallest recoil-vector error among the available tools and power stops at that bearing.')+
        calc('Available Δv ≈ '+vector(best.kick,6)+' m/s')+say('<strong>With this throw.</strong> '+throwVerdict(s.captureRule));
      if(s.practiceLimit)firmThrow=say('<strong>With the proposed '+best.gear.name.toLowerCase()+' throw under Firm.</strong> '+throwVerdict('firm'));
    }
    return {firmThrow,step:['Find the correction for a timed arrival',say('Aim for the station centre at T = '+number(t)+' s. The deadline is '+eventTime(s,t)+'. Start by predicting the unpowered position at that deadline.')+
      '<details><summary>Work the coast at the deadline</summary>'+coast.html+'</details>'+
      calc('e = target − p(T) ≈ (0, 0, 0) − '+vector(coast.p,4)+' ≈ '+vector(e,4)+' m')+solve+
      calc('‖Δv‖ ≈ ‖'+vector(dv,6)+'‖ ≈ '+number(norm(dv),5)+' m/s')+
      say('The largest full-power recoil on the rack is '+number(maximum,5)+' m/s. '+(norm(dv)>maximum?'The ideal correction exceeds one throw.':'The ideal magnitude lies within that bound.'))+legal]};
  }
  function randomDrift(s,flight){
    const w=reading(s),t=round(Math.min(120,s.horizon),2);
    const steps=[];
    let p;
    if(s.orbital){
      const c=orbitalTerms(t),o=orbitalPosition(w,c);
      p=o.p;
      steps.push(['Find the orbital coefficients',say('The station orbits once in 92 minutes. Use radians. Subscript 0 denotes a reading at this pause.')+coefficients(c,t)],
        ['Solve the independent Z motion',say('Cross-track acceleration is −n²z. The sinusoidal solution uses the initial height and vertical velocity.')+zWork(w,c.a)],
        ['Couple radial and along-track motion',say('Use the four terms on each line. B, H and D multiply the initial velocities in the rotating frame.')+planeWork(o)]);
    }else{
      const displacement=rounded(Flight.scale(w.v,t),4);
      p=rounded(Flight.add(w.p,displacement),4);
      steps.push(['Find displacement along each axis',calc('Δp = tv<sub>0</sub> ≈ '+number(t)+' × '+vector(w.v,6)+' ≈ '+vector(displacement,4)+' m')],
        ['Add displacement to the starting point',calc('p(t) ≈ '+vector(w.p,4)+' + '+vector(displacement,4)+' ≈ '+vector(p,4)+' m')],
        ['Check the coast speed',say('The velocity components stay constant throughout a straight coast.')+
          calc('speed = ‖v<sub>0</sub>‖ ≈ ‖'+vector(w.v,6)+'‖ ≈ '+number(norm(w.v),5)+' m/s')]);
    }
    steps.push(['Measure station range and check the current coast',calc('p(t) ≈ '+vector(p,4)+' m')+
      calc('Centre range = ‖p(t)‖ ≈ '+number(norm(p),4)+' m')+
      say('At this time the clearance to the nearest point in the grab volume is '+number(Flight.clearance(p,s.pose),3)+' m.')+
      stationCheckAtPause(s)]);
    const transfer=s.oxygen>=60 && !s.grab && !Flight.inside(s.p,s.pose)?transferStep(s,w,flight):null;
    if(transfer)steps.push(transfer.step);
    return {question:s.orbital?'Where will the orbital coast carry Tommi?':'Where will this straight coast carry Tommi?',
      prompt:s.orbital?'Work out how radial and along-track motion interact, then measure the resulting position.':'Extend the three velocity components from this pause, then measure the resulting position.',
      given:readingsTable(w)+quantities([['Coast interval, t',number(t)+' s'],['Oxygen remaining',number(s.oxygen)+' s'],['Flight capture rule',Readout.capture(s.captureRule)],...(s.orbital?[orbitalRate]:[])])+say(axisNote)+windowNote(s,120)+
      (s.oxygen<60?say('Fewer than 60 seconds of oxygen remain. This worksheet focuses on the remaining coast.'):''),
      steps,firmThrow:transfer?.firmThrow};
  }

  function boxWork(body,r){
    const box=body.box,half=rounded(box.half,3),center=rounded(box.center,3),c=round(box.c,7),s=round(box.s,7);
    const d=Flight.sub(r,center);
    const local=rounded([c*d[0]+s*d[2],d[1],-s*d[0]+c*d[2]],5);
    const [u,v,w]=local.map((x,i)=>Flight.clamp(x,-half[i],half[i]));
    const b=rounded(Flight.add(center,[c*u-s*w,v,s*u+c*w]),5);
    const delta=rounded(Flight.sub(r,b),5),distance=round(norm(delta),5);
    const details='<details><summary>Work the nearest point on the '+body.short.toLowerCase()+'</summary>'+
      say('All positions here are measured from the debris origin. Subtract the box offset o. Rotate the offset vector ℓ into box coordinates, then clip each component to its half-width. '+
        (body.short==='Frame'?'The frame’s collision box spans its open middle.':''))+
      calc('o = '+vector(center,3)+' m,   h = '+vector(half,3)+' m')+
      calc('Tilt θ = '+number(box.tilt,3)+' rad,   cos(θ) ≈ '+number(c,7)+',   sin(θ) ≈ '+number(s,7))+
      calc('ℓ = r − o ≈ '+vector(d,5)+' m')+
      calc('local ≈ (ℓ<sub>x</sub> cos(θ) + ℓ<sub>z</sub> sin(θ), ℓ<sub>y</sub>, −ℓ<sub>x</sub> sin(θ) + ℓ<sub>z</sub> cos(θ)) ≈ '+vector(local,5)+' m')+
      calc('(ξ, η, ζ) = clamp(local, −h, +h) ≈ '+vector([u,v,w],5)+' m')+
      calc('b = o + (ξ cos(θ) − ζ sin(θ), η, ξ sin(θ) + ζ cos(θ)) ≈ '+vector(b,5)+' m')+'</details>';
    return details+calc('r ≈ '+vector(r,5)+' m,   b ≈ '+vector(b,5)+' m')+
      calc('‖r − b‖ ≈ ‖'+vector(delta,5)+'‖ ≈ '+number(distance,5)+' m')+
      calc('gap = ‖r − b‖ − R ≈ '+number(distance,5)+' − '+number(Debris.suitRadius,3)+' ≈ '+number(distance-Debris.suitRadius,3)+' m');
  }
  function dodgeball(s,bodies){
    const coast=Debris.forecast(s,s.time,s.horizon,s.mode,bodies);
    const hit=coast.hit && (!s.grab || coast.hit.t<s.horizon-1e-8)?coast.hit:null;
    const encounter=hit?coast.approaches.find(a=>a.body===hit.body):coast.nearest;
    const body=encounter.body,other=coast.approaches.find(a=>a.body!==body);
    const suit=reading(s),origin=reading(Flight.motion(body,s.time,s.mode));
    const rel={p:rounded(Flight.sub(suit.p,origin.p),4),v:rounded(Flight.sub(suit.v,origin.v),6)};
    const end=round(s.horizon,2),event=hit?encounter.t:encounter.tNear,t=round(event,2);
    const steps=[['Subtract the two motion readings',say('Use both readings at the pause timestamp. Subtract the debris components from the suit components.')+
      calc('r<sub>0</sub> = p<sub>suit</sub> − p<sub>debris</sub> ≈ '+vector(rel.p,4)+' m')+
      calc('w<sub>0</sub> = v<sub>suit</sub> − v<sub>debris</sub> ≈ '+vector(rel.v,6)+' m/s')]];
    const pos=coastWork(rel,t,s.orbital,true);
    if(s.orbital){
      steps.push(['Follow the relative orbital coast',say('Propagate r<sub>0</sub> and w<sub>0</sub> as the initial position and velocity of one relative coast. Evaluate all three components at the encounter '+eventTime(s,event)+'. For first contact find the earliest zero of the suit-to-box gap. For a clear pass narrow the search around its minimum.')+
        pos.html+calc('r(t) ≈ '+vector(pos.p,4)+' m')+say('Carry this relative position into the surface check below.')]);
    }else{
      const ww=round(Flight.dot(rel.v,rel.v),12),rw=round(Flight.dot(rel.p,rel.v),9);
      const raw=ww?-rw/ww:0,tNear=round(Flight.clamp(round(raw,2),0,end),2);
      const nearest=straightPosition(rel,tNear);
      steps.push(['Find the closest centre pass',say('Extend the coast through possible contact. The smallest centre distance occurs where the relative position is perpendicular to relative velocity, or at a time-window endpoint.')+
        (ww?calc('r<sub>0</sub> · w<sub>0</sub> ≈ '+number(rw,9)+' m²/s,   w<sub>0</sub> · w<sub>0</sub> ≈ '+number(ww,12)+' m²/s²')+
          calc('t<sub>c</sub> = −(r<sub>0</sub> · w<sub>0</sub>)/(w<sub>0</sub> · w<sub>0</sub>) ≈ −('+number(rw,9)+') / '+number(ww,12)+' ≈ '+number(raw)+' s')+
          say('Clamp that time to 0 through '+number(end)+' s.'):say('The displayed relative velocity is zero. Use the current separation.'))+
        say('The closest centre pass on the extended coast is '+eventTime(s,tNear)+'.')+calc('r<sub>0</sub> + tw<sub>0</sub> ≈ '+vector(nearest,4)+' m')+calc('Centre distance ≈ ‖'+vector(nearest,4)+'‖ ≈ '+number(norm(nearest),3)+' m')+
        say(Debris.gapAt(nearest,body)<=0?'At this centre pass the suit already overlaps the padded box on the extended coast. Search back toward the pause for the first surface touch.':'Centre distance alone cannot establish surface clearance. The tilted faces and corners can reach their closest point at a different time. Test the box next.')]);
    }
    steps.push(['Check the suit against the debris box',say('At each trial time, propagate both centres, clamp the relative position to the padded box and subtract the suit radius. Narrow the earliest interval containing contact, or the interval with the smallest positive gap. Check the '+body.short.toLowerCase()+' '+eventTime(s,event)+'.')+
      (s.orbital?'':'<details><summary>Work the relative position at this time</summary>'+pos.html+'</details>')+boxWork(body,pos.p)+
      (hit?say('First touch occurs at zero surface gap. A check at the displayed time can leave a small residual because the search estimates contact and the hand calculation uses rounded readings.'):'')]);
    const orbitalVelocity=s.orbital && hit?velocityWork(rel,t,'The initial position and velocity here are relative to the debris.'):null;
    const relativeV=orbitalVelocity?.v??rel.v;
    const speed=hit?norm(Flight.sub(Flight.motion(s,event,s.mode).v,Flight.motion(body,s.time+event,s.mode).v)):0;
    steps.push(['Compare the order of events',flightCheck(s,hit?body.short+' contact '+eventTime(s,event)+', at a relative impact speed of '+number(speed,4)+' m/s. Both pieces were checked.':
      'Both pieces clear the suit through '+(s.grab?'the grab':'oxygen expiry')+'. The closest '+body.short.toLowerCase()+' gap is '+number(encounter.gap,3)+' m and the '+other.body.short.toLowerCase()+' clears by '+number(other.gap,3)+' m.')+
      (orbitalVelocity?.html??'')+(hit?calc('Relative impact speed ≈ ‖'+vector(relativeV,6)+'‖ ≈ '+number(norm(relativeV),4)+' m/s'):'')+say('On the station coast alone, use '+Readout.capture(s.captureRule)+'. '+(s.nextEntry?stationVerdict(s,stationPass(s)):'There is no qualifying grab before oxygen expiry.'))+
      (s.orbital && s.nextEntry?velocityWork(s,s.nextEntry.t,'Use the suit readings for the station-entry speed.').html:'')]);
    return {question:'Will the debris reach Tommi before the bars?',prompt:'Work the '+body.name.toLowerCase()+' encounter using the active flight model. Compare the first surface contact with the station and oxygen clocks.',
      given:vectorTable([['Suit p (m)',suit.p,4],[body.short+' p (m)',origin.p,4],['Suit v (m/s)',suit.v,6],[body.short+' v (m/s)',origin.v,6]])+
      quantities([['Coast interval, t',number(end)+' s'],['Suit radius, R',number(Debris.suitRadius,3)+' m'],...(s.orbital?[orbitalRate]:[])])+
      say('The search interval ends at the next qualifying grab or oxygen expiry. '+axisNote)+stationAxes(s.pose),steps};
  }

  // Evaluate one uninterrupted leg through its first terminal event. Clearances
  // for either piece end there, even if an extrapolation would pass it later.
  function routeLeg(state,epoch,window,s,bodies,grab){
    const toGrab=grab?Flight.clamp(grab.t,0,window):window;
    let debris=Debris.forecast(state,epoch,toGrab,s.mode,bodies);
    const hit=debris.hit && (!grab || debris.hit.t<toGrab-1e-8)?debris.hit:null;
    const t=hit?hit.t:toGrab;
    if(hit && t<toGrab)debris=Debris.forecast(state,epoch,t,s.mode,bodies);
    return {t,hit,grab:hit?null:grab,passes:debris.approaches};
  }
  function delayedReturn(s,flight,last,actual){
    const bodies=flight.debrisPieces,remaining=flight.limit-last.time,delay=Math.min(5,remaining);
    const before={p:last.p,v:last.before};
    function assess(state,epoch,duration){
      const entries=Flight.entries(state,duration,s.mode,false,s.captureRule,s.pose);
      const grab=entries.find(h=>Flight.canGrab(h,s.captureRule));
      return {...routeLeg(state,epoch,duration,s,bodies,grab),entries};
    }
    const wait=assess(before,last.time,delay);
    const prefix=FlightLog.reconstruct({...flight,time:last.time,log:{releases:flight.log.releases.slice(0,-1)}}).tracks;
    const minGaps=prefix.map((p,i)=>Math.max(0,Math.min(p.gap,wait.passes[i].gap)));
    const intro=say('Keep the recorded tool, bearing and power. Coast five seconds longer before releasing. Both columns cover the entire route from separation to their respective endings, including the identical earlier legs.');
    let terminal=last.time+wait.t,reason,work='';
    if(wait.hit || wait.grab || remaining<=5){
      reason=wait.hit?wait.hit.body.short+' contact':wait.grab?'a qualifying grab':'oxygen expiry';
      if(wait.hit)minGaps[bodies.indexOf(wait.hit.body)]=0;
      work=say('The coast reaches '+reason+' before the delayed pitch can be made.');
    }else{
      const epoch=last.time+5,late=Flight.motion(before,5,s.mode);
      const next=Flight.release(late,last.tool,last.power,last.dir,last.rack);
      let leg=assess(next,epoch,remaining-5);
      const rackAfter=Flight.rackAfterThrow(last.rack,last.tool,flight.story);
      if(!rackAfter && !leg.grab && !leg.hit){
        reason=leg.entries.length || Flight.inside(next.p,s.pose)?'an empty rack with no qualifying entry':'an empty rack with no route to the bars';
        leg=assess(next,epoch,0);
      }else reason=leg.hit?leg.hit.body.short+' contact':leg.grab?'a qualifying grab at '+number(leg.grab.speed,5)+' m/s':'oxygen expiry';
      terminal=epoch+leg.t;
      for(const [i,pass] of leg.passes.entries())minGaps[i]=leg.hit?.body===pass.body?0:Math.max(0,Math.min(minGaps[i],pass.gap));
      const m=Flight.gear[last.tool],mass=round(Flight.mass(last.rack),1),j=round(m.mass/mass*m.speed*last.power/100,7);
      const orbitalVelocity=s.orbital?velocityWork(before,5,'Start at the original pitch time with the velocity immediately before that pitch.'):null;
      const dir=rounded(last.dir,6),v=orbitalVelocity?.v??rounded(late.v,6);
      work=calc('t<sub>release</sub> = '+number(last.time)+' + 5.00 = '+number(round(last.time,2)+5)+' s')+
        calc('j ≈ ('+number(m.mass,1)+' / '+number(mass,1)+') × '+number(m.speed,1)+' × '+last.power+'/100 ≈ '+number(j,7)+' m/s')+
        (orbitalVelocity?.html??say('Velocity stays constant over the extra five seconds.'))+
        say('At the delayed release '+eventTime(s,epoch-s.time)+', the worked coast gives '+vector(v,6)+' m/s before recoil.')+
        calc('v<sub>after</sub> ≈ '+vector(v,6)+' − '+number(j,7)+' × '+vector(dir,6)+' ≈ '+vector(Flight.sub(v,Flight.scale(dir,j)),6)+' m/s');
    }
    const table='<table class="gapComparison"><caption>Estimated minimum surface gap from separation to each ending</caption><thead><tr><th scope="col">Debris</th><th scope="col">Recorded pitches</th><th scope="col">Delayed</th></tr></thead><tbody>'+
      actual.map((p,i)=>'<tr><th scope="row">'+p.body.short+'</th><td>'+number(p.gap,3)+' m</td><td>'+number(minGaps[i],3)+' m</td></tr>').join('')+'</tbody></table>';
    return intro+work+table+flightCheck(s,'The alternate route ends with '+reason+' '+eventTime(s,terminal-s.time)+'.');
  }
  function randomDodgeball(s,flight){
    const bodies=flight.debrisPieces,releases=flight.log.releases,last=releases.at(-1);
    const past=FlightLog.reconstruct(flight).tracks;
    const future=routeLeg(s,s.time,s.oxygen,s,bodies,s.grab?{...s.grab,t:s.horizon}:null);
    const terminal=s.time+future.t;
    const givens=[['Suit p (m)',s.p,4],['Suit v (m/s)',s.v,6]];
    for(const body of bodies){
      const now=Flight.motion(body,s.time,s.mode);
      givens.push([body.short+' p (m)',now.p,4],[body.short+' v (m/s)',now.v,6]);
    }
    const history=releases.map((r,i)=>['Pitch '+(i+1)+' · '+eventTime(s,r.time-s.time),Flight.gear[r.tool].name+' · '+r.power+'% · M = '+number(Flight.mass(r.rack),1)+' kg · d = '+vector(r.dir,6)]);
    const anchor=last??flight.initial,w=reading(anchor);
    const age=round(round(s.time,2)-round(last?.time??0,2),2);
    const coast=coastWork(w,age,s.orbital);
    const steps=[['Coast from '+(last?'the last pitch':'separation')+' to the pause',
      say(last?'A pitch changes velocity instantly. Start at the recorded release position with the suit’s post-release velocity.':'Tommi has made no throws. Her whole route so far is one coast from separation.')+
      calc('Δt = '+number(s.time)+' − '+number(last?.time??0)+' = '+number(age)+' s')+
      calc('p<sub>0</sub> ≈ '+vector(w.p,4)+' m,   v<sub>0</sub> ≈ '+vector(w.v,6)+' m/s')+coast.html+calc('p<sub>pause</sub> ≈ '+vector(coast.p,4)+' m')+say('Compare this with the paused suit position above. Rounding the release readings and each coast term can change the last digit.')]];
    const passes=future.passes.map((pass,i)=>{
      if(future.hit?.body===pass.body)return {body:pass.body,gap:0,time:terminal,label:'projected contact'};
      if(past[i].gap<=pass.gap)return {body:pass.body,gap:past[i].gap,time:past[i].time,label:'already flown'};
      return {body:pass.body,gap:Math.max(0,pass.gap),time:s.time+pass.tNear,label:'projected'};
    });
    const tight=passes.reduce((a,b)=>a.gap<=b.gap?a:b);
    const segment=tight.time>=s.time?{...s,time:s.time}:
      releases.findLast(r=>r.time<=tight.time)??{...flight.initial,time:0};
    const suit=rounded(Flight.motion(segment,tight.time-segment.time,s.mode).p,5);
    const body=rounded(Flight.motion(tight.body,tight.time,s.mode).p,5);
    const r=rounded(Flight.sub(suit,body),5);
    function positionsAtPass(label,initial,epoch){
      const w=reading(initial),duration=round(round(tight.time,2)-round(epoch,2),2);
      return '<details><summary>Work the '+label+' position at the tightest pass</summary>'+
        say('Start '+eventTime(s,epoch-s.time)+' with the following flight-frame readings.')+
        calc('p<sub>0</sub> ≈ '+vector(w.p,4)+' m,   v<sub>0</sub> ≈ '+vector(w.v,6)+' m/s')+
        calc('Δt ≈ '+number(tight.time)+' − '+number(epoch)+' ≈ '+number(duration)+' s')+
        coastWork(w,duration,s.orbital).html+'</details>';
    }
    steps.push(['Check the cover and the frame on every leg',
      say('On each coast leg, calculate the suit-to-box surface gap for each piece. Refine intervals around a minimum or the earliest zero. Stop at the first ending and keep the smallest gap for each piece across the legs.')+
      quantities(passes.map(p=>[p.body.short,number(p.gap,3)+' m · '+eventTime(s,p.time-s.time)+' · '+p.label]))+
      say('Check the tightest pass using the projected or recorded positions at that instant. Subtract the '+tight.body.short.toLowerCase()+' position from the suit position.')+
      positionsAtPass('suit',segment,segment.time)+positionsAtPass(tight.body.short.toLowerCase(),tight.body,0)+
      say('Use the game’s positions rounded below for the gap check. Propagating the printed inputs by hand can shift the last digits. The minimum gap and contact time are numerical estimates.')+
      calc('r ≈ '+vector(suit,5)+' − '+vector(body,5)+' ≈ '+vector(r,5)+' m')+boxWork(tight.body,r)]);
    const pass=stationPass(s);
    const p=rounded(pass.state.p,4),local=project(p,s.pose,4);
    const stationVelocity=s.orbital && pass.kind!=='miss'?velocityWork(s,pass.t):null;
    const v=stationVelocity?.v??rounded(pass.state.v,6);
    steps.push(['Test the station in its own axes',
      say('Find the first time all three station-frame coordinates lie inside the grab volume, or minimize the distance to the box through oxygen expiry. In flight axes the selected position is '+vector(p,4)+' m '+eventTime(s,pass.t)+'. Test the '+(pass.kind==='inside'?'current position':pass.kind==='entry'?'next entry':'nearest pass')+' against the bars.')+
      calc('q<sub>y</sub> ≈ '+vector(s.pose.axes[1],6)+' · '+vector(p,4)+' ≈ '+number(local[1],4)+' m')+
      calc('q(t) = Aᵀp(t) ≈ '+vector(local,4)+' m')+
      say('Compare each coordinate’s magnitude with '+vector(Flight.half,1)+' m. Use '+Readout.capture(s.captureRule)+'.')+
      (pass.kind==='miss'?say('At least one component lies outside the box, so there is no contact speed to test.'):(stationVelocity?.html??'')+calc('speed ≈ ‖'+vector(v,6)+'‖ ≈ '+number(norm(v),5)+' m/s'))+say(stationVerdict(s,pass))]);
    const ending=future.hit?future.hit.body.short+' contact':future.grab?'Grab bars secured':'Oxygen exhausted';
    let impact='';
    if(future.hit){
      const suitV=rounded(Flight.motion(s,future.t,s.mode).v,6),bodyV=rounded(Flight.motion(future.hit.body,terminal,s.mode).v,6);
      const relative=rounded(Flight.sub(suitV,bodyV),6);
      const bodyAtPause=Flight.motion(future.hit.body,s.time,s.mode);
      const initialRelative={p:Flight.sub(s.p,bodyAtPause.p),v:Flight.sub(s.v,bodyAtPause.v)};
      impact=(s.orbital?velocityWork(initialRelative,future.t,'Use the suit velocity and position relative to the debris at the pause.').html:'')+
        calc('w at contact ≈ '+vector(suitV,6)+' − '+vector(bodyV,6)+' ≈ '+vector(relative,6)+' m/s')+
        calc('Impact speed ≈ ‖w‖ ≈ '+number(norm(relative),5)+' m/s');
    }
    steps.push(['Put the possible endings in time order',
      quantities([['Debris contact',future.hit?eventTime(s,future.t):'Clear through the end of this coast'],
        ['Qualifying grab on the station coast',s.grab?eventTime(s,s.horizon):'None before expiry'],['Oxygen expiry',eventTime(s,s.oxygen)]])+
      calc('Oxygen at first ending ≈ '+number(flight.limit)+' − '+number(terminal)+' ≈ '+number(round(flight.limit,2)-round(terminal,2))+' s')+
      impact+flightCheck(s,ending+' '+eventTime(s,future.t)+' if you make no further throws. Repeating the debris search from this pause and rounding to hundredths of a second can change the last digit of the logged event time.')]);
    if(last)steps.push(['What if the last pitch came five seconds later?',delayedReturn(s,flight,last,passes)]);
    return {question:'Can this route clear both pieces and finish the rescue?',prompt:'Reconstruct the last coast, then check both moving hazards, the station and the oxygen clock.',
      given:vectorTable(givens)+quantities([['Oxygen remaining',number(s.oxygen)+' s'],['Suit radius, R',number(Debris.suitRadius,3)+' m'],['Releases so far',String(releases.length)],...(s.orbital?[orbitalRate]:[])])+
        (last?'<details><summary>Pitch record and release directions</summary>'+say('M is the suit and rack mass before each pitch. Each unit vector d points along the tool’s bearing in the flight axes. Rebuild the route from these separation readings, or start at the latest release.')+
          vectorTable([['Separation p (m)',flight.initial.p,4],['Separation v (m/s)',flight.initial.v,6],['Last release p (m)',w.p,4],['After release v (m/s)',w.v,6]])+
          quantities(history)+'</details>':'')+stationAxes(s.pose),steps};
  }

  function setStep(item,expanded){
    item.querySelector('button').setAttribute('aria-expanded',String(expanded));
    item.querySelector('.spaceCadetAnswer').hidden=!expanded;
  }
  function updateProgress(){
    const list=el('spaceCadetSteps'),total=list.children.length;
    const count=list.querySelectorAll('button[aria-expanded="true"]').length;
    el('spaceCadetProgress').textContent=count+' of '+total+' steps open';
    el('spaceCadetReset').disabled=count===0;
    el('spaceCadetAll').disabled=el('spaceCadetNext').disabled=count===total;
  }
  function revealNext(all){
    const closed=Array.from(el('spaceCadetSteps').querySelectorAll('button[aria-expanded="false"]'));
    if(!closed.length)return;
    for(const button of all?closed:[closed[0]])setStep(button.closest('li'),true);
    updateProgress();
    closed[0].focus({preventScroll:true});closed[0].scrollIntoView({block:'nearest'});
  }
  const lessons=[tether,lateral,wide,randomDrift,(s,f)=>dodgeball(s,f.debrisPieces),randomDodgeball];
  function open(){
    if(!available(flight,started,running) || document.querySelector('dialog[open]'))return;
    const s=snapshot(flight),lesson=lessons[flight.index](s,flight);
    el('spaceCadetScenario').textContent=flight.initial.name;
    el('spaceCadetContext').textContent='Flight '+number(s.time)+' s  ·  '+s.mode+'  ·  '+Readout.capture(flight.soft)+'  ·  '+poseLabel(s.pose)+'  ·  '+(flight.story?'Story':'Single-use');
    const threshold=el('spaceCadetThreshold');
    threshold.hidden=!s.practiceLimit;
    threshold.innerHTML=s.practiceLimit?say('<strong>Your Any-speed flight.</strong> '+coastEnding(s,flight))+say('The separate station-speed exercise uses '+Readout.capture('firm')+'.'):'';
    if(s.practiceLimit)lesson.steps.push(firmExercise(s,flight,lesson.firmThrow));
    el('spaceCadetQuestion').textContent=lesson.question;el('spaceCadetPrompt').textContent=lesson.prompt;
    el('spaceCadetGivenTitle').textContent=lesson.givenTitle??'Given at pause';
    el('spaceCadetGiven').innerHTML=lesson.given+say('Use the printed values at each step and round as shown. Flight checks use the unrounded readings.'+(s.orbital?' Keep the guard digits in the orbital coefficients. Subtracting nearly equal terms can erase digits needed for the final position or velocity.':''));
    el('spaceCadetSteps').innerHTML=lesson.steps.map(([name,html],i)=>
      '<li><h5><button type="button" aria-expanded="false" aria-controls="spaceCadetAnswer'+i+'"><span class="stepNumber">'+(i+1)+'</span><span>'+name+'</span></button></h5>'+
      '<div id="spaceCadetAnswer'+i+'" class="spaceCadetAnswer" hidden>'+html+'</div></li>').join('');
    flight.usedSpaceCadet=true;
    pauseForModal(el('spaceCadetNotebook'));
    updateProgress();el('spaceCadetReading').scrollTop=0;
  }
  el('openSpaceCadet').onclick=open;
  el('spaceCadetSteps').onclick=event=>{
    const button=event.target.closest('h5 button');
    if(!button)return;
    setStep(button.closest('li'),button.getAttribute('aria-expanded')==='false');
    updateProgress();
  };
  el('spaceCadetReset').onclick=()=>{
    for(const item of el('spaceCadetSteps').children)setStep(item,false);
    updateProgress();el('spaceCadetReading').scrollTop=0;el('spaceCadetNext').focus({preventScroll:true});
  };
  el('spaceCadetNext').onclick=()=>revealNext(false);
  el('spaceCadetAll').onclick=()=>revealNext(true);
  return {available};
})();
