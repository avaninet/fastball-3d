'use strict';

const el=id=>document.getElementById(id), {scale,unit,norm,dot,sub,clamp}=Flight;
// Gear indices identify physical items in flight records and inventory masks.
const rackOrder=Flight.gear.map((_,i)=>i).sort((a,b)=>Flight.gear[a].mass-Flight.gear[b].mass);
const clockSpeeds=[1,10,20,30];
const clock=Readout.clock, visor=el('forward'), aft=el('aft'), visorBackdrop=el('visorBackdrop');
let flight, yaw=0,pitch=0,selected=5,power=95,running=false,started=false,dirty=true,drag=null;
let lastTime=performance.now(),lastPaint=0,lastText=0,rate=1;
let lossDebriefAt=null;
let previewCache=null,coachCache=null;
let frameInterrupted=false;
const heldKeys=new Map(),presses=new Map();
let inputEpoch=0, inputSince=0, sliderPress=null;
const weightClass=g=>g.mass<1?'Light':g.mass<3?'Medium':'Heavy';
const offlineMessage='Relative nav offline. Aft camera and suit status available.';
const compactInstruments=matchMedia('(max-height: 800px), (max-width: 740px)');
function sizeVelocityDetails(){el('velocityDetails').open=!compactInstruments.matches;}
sizeVelocityDetails();
compactInstruments.addEventListener('change',sizeVelocityDetails);

// Keep live guidance in one place. A short cockpit can open the same text at full width.
const hintViewport=el('hintViewport'),hintText=el('hintText'),fullGuidance=el('fullGuidance');
function fitGuidance(){
  if(fullGuidance.matches(':popover-open'))return;
  const panel=hintViewport.parentElement;
  const available=panel.getBoundingClientRect().bottom-parseFloat(getComputedStyle(panel).paddingBottom)
    -hintViewport.getBoundingClientRect().top;
  el('moreGuidance').hidden=hintText.getBoundingClientRect().height<=available+1;
}
const guidanceSize=new ResizeObserver(fitGuidance);
for(const node of [hintText,hintViewport,hintViewport.parentElement])guidanceSize.observe(node);
fullGuidance.addEventListener('beforetoggle',event=>{
  (event.newState==='open'?fullGuidance:hintViewport).append(hintText);
});
const isSeeded=index=>index===3||index===5;
function debrisForSeed(row){return Debris.layoutPieces(Catalog.debrisKey(row));}
function randomInt(n){
  // Rejection sampling keeps every approved tilt equally likely.
  const limit=2**32-(2**32%n),word=new Uint32Array(1);
  do{crypto.getRandomValues(word);}while(word[0]>=limit);
  return word[0]%n;
}
function refreshChallengeTag(){
  const code=Challenge.encode(flight);
  el('seedTag').hidden=flight.lesson!==null||flight.skippedGuidance;
  el('seedTag').setAttribute('aria-label','Copy opening '+code);
  el('seedCode').textContent=code;
}
function setView(vector){if(norm(vector)>1e-10){[yaw,pitch]=Flight.angles(vector);dirty=true;}}
function writeText(node,text){if(node.textContent!==text)node.textContent=text;}
function setMsg(msg){writeText(el('message'),msg);}
function separationBrief(index){
  if(index===3)return 'A step up from the named openings. This unfamiliar separation may take several throws.';
  return index>=4?'A platform tears free. Tommi drifts with its cover and bent frame.':
    "Tommi’s tether has parted and the suit thrusters are stuck closed.";
}
function stationDirection(){return scale(flight.pos.p,-1);}
function forecastFrom(anchor,skipInitial){
  const left=Math.max(0,flight.limit-flight.time);
  const route=Flight.forecast(anchor,left,flight.mode,skipInitial,flight.soft,flight.pose);
  if(flight.debrisPieces){
    const grab=route.hits.find(h=>Flight.canGrab(h,flight.soft));
    route.debris=Debris.forecast(anchor,flight.time,grab?.t??left,flight.mode,flight.debrisPieces);
  }
  return route;
}
function clearDebrisBrake(){
  el('clockWarning').hidden=true;
  el('clockRate').closest('label').classList.remove('debrisBrake');
}
function reseat(skipInitial=false) {
  clearDebrisBrake();previewCache=null;coachCache=null;flight.missBrakeGiven=false;
  flight.anchor={p:flight.pos.p.slice(),v:flight.pos.v.slice()};flight.age=0;flight.hitIndex=0;
  flight.forecast=forecastFrom(flight.anchor,skipInitial);
}
function predictThrow(){
  if(flight.sightOnly||!el('showPreview').checked||flight.done||selected<0||!(flight.mask&(1<<selected)))return null;
  // Both visors project from the live suit position. Reuse only at the same flight time.
  if(previewCache && previewCache.time===flight.time && previewCache.yaw===yaw && previewCache.pitch===pitch &&
    previewCache.tool===selected && previewCache.power===power)return previewCache.value;
  const anchor=Flight.release(flight.pos,selected,power,Flight.direction(yaw,pitch),flight.mask);
  const forecast=forecastFrom(anchor,Flight.inside(anchor.p,flight.pose)&&flight.misses>0);
  const value={anchor,pos:anchor,pose:flight.pose,mode:flight.mode,soft:flight.soft,age:0,forecast,hitIndex:0};
  if(flight.debrisPieces)previewCache={value,time:flight.time,yaw,pitch,tool:selected,power};
  return value;
}
function describePreview(preview){
  const debris=preview.forecast.debris;
  if(debris?.hit)return debris.hit.body.short+' impact in '+clock(Math.ceil(debris.hit.t))+'. Change the throw.';
  const clearance=debris?debris.nearest.body.short+' clears by '+Readout.clearance(Math.max(0,debris.nearest.gap))+' m. ':'';
  const hit=preview.forecast.hits[0];
  if(hit){
    const event=Flight.canGrab(hit,preview.soft)?'Grab':'Fast entry';
    return clearance+event+(hit.t===0?' now':' in '+clock(Math.ceil(hit.t)))+' · '+Readout.speed(hit.speed,preview.soft)+' m/s';
  }
  const near=preview.forecast.near;
  if(Flight.inside(preview.anchor.p,preview.pose))return clearance+'Inside bars · '+Readout.speed(norm(preview.anchor.v),preview.soft)+' m/s';
  if(near.t<.01){
    const opening=barRangeRate(preview.anchor,preview.pose);
    if(opening>0)return clearance+'Still opening at '+Readout.speed(opening,false)+' m/s. Try a different throw.';
  }
  return clearance+(debris?'Bars missed by ':'Closest clearance ')+Readout.clearance(near.d)+' m · '+(near.t<.01?'now':clock(Math.ceil(near.t))+' from now');
}
function currentAids(){
  return {manual:el('manualNav').checked,preview:el('showPreview').checked,coach:el('dodgeCoach').checked};
}
function flightAids(index,manual,aids){
  return {manual,preview:!manual && !!aids.preview,coach:!manual && index>=4 && !!aids.coach};
}
function start(index,mode,soft,seed=0,story=false,lesson=null,aids=currentAids(),poseId=0) {
  const sightOnly=lesson===null && !!aids.manual;
  const startingAids=flightAids(index,sightOnly,aids);
  el('manualNav').checked=sightOnly;
  el('showPreview').checked=startingAids.preview;
  el('dodgeCoach').checked=startingAids.coach;
  const initial=Flight.opening(index,seed,story);
  lossDebriefAt=null;
  invalidateInput();
  flight={
    index,mode,soft,seed,story,initial,lesson,pose:Flight.poses[poseId],limit:Flight.oxygenReserve,
    sightOnly,manualThroughout:sightOnly,startingAids,usedPreview:startingAids.preview,usedCoach:startingAids.coach,usedFaceDrift:false,usedSpaceCadet:false,
    debrisPieces:index===5?debrisForSeed(seed):index===4?Debris.pieces:null,
    skippedGuidance:false,checkAt:null,checked:false,stagedPitch:null,brakeCueHit:null,visorLens:1,recoilPrediction:null,
    log:{releases:[],fast:[]},pos:{p:initial.p.slice(),v:initial.v.slice()},
    anchor:null,age:0,hitIndex:0,forecast:null,time:0,throws:0,mask:Flight.fullRack,
    objects:[],misses:0,done:'',finishedAt:null,visualTime:0,breathAt:-2,rescued:false
  };
  selected=5;power=95;el('power').value=power;setClockStop(0);
  loadSky();
  running=false;started=false;lastTime=performance.now();reseat();setView(stationDirection());
  el('name').textContent=initial.name;
  el('coachControl').hidden=!flight.debrisPieces;
  el('flightDeck').classList.toggle('sightOnly',sightOnly);
  el('manualNavControl').hidden=lesson!==null;
  el('brief').textContent=sightOnly?separationBrief(index):lessons[lesson]?.brief??initial.brief;
  el('modeTag').textContent=mode;
  el('captureTag').textContent=Readout.capture(soft);
  refreshChallengeTag();
  Replays.updateAddress(flight);
  el('toStation').hidden=el('away').hidden=!story;el('storyTag').hidden=!story;
  el('lesson').hidden=lesson===null;
  setMsg(sightOnly?offlineMessage:story?'Story flight. Every tool reloads. Aim while staged or paused. Throw runs the clock at 1×.':'Begin flight to aim and throw. Then drag the visor or use the arrow keys.');
  updateRack();instruments();
  if(index===5){
    const view=Visor.layoutView(visor,flight);
    yaw=view.look;pitch=view.tilt;flight.visorLens=view.lens;
  }else if(flight.debrisPieces && visor.clientWidth<600){
    // Frame both pieces in the clear strip between the inset and the rack.
    const {forward,right,up}=orientation(yaw,pitch);
    setView(Flight.add(forward,Flight.add(scale(right,.38),scale(up,.085))));
  }
  dirty=true;
}
const outcomes={capture:'Grab bars secured',oxygen:'Oxygen exhausted',stranded:'Out of tools',overspeed:'Too fast to grab',collision:'Debris collision'};
function finish(result) {
  running=false;flight.done=result;flight.finishedAt=new Date();invalidateInput();dirty=true;
  el('retry').querySelector('span').textContent=flight.skippedGuidance?'Retry single-use opening':'Retry';
  const won=result==='capture',drill=!flight.skippedGuidance&&!flight.log.releases.some(r=>r.tool===4);
  el('endTitle').textContent=(won?'':'Game over · ')+outcomes[result];
  el('upmassHero').hidden=!(won&&drill);
  el('lossEpilogue').hidden=won||result==='collision';
  el('collisionEpilogue').hidden=result!=='collision';
  clearDebrisBrake();
  const hardGrab=won&&!flight.soft&&norm(flight.pos.v)>2*Flight.limit;
  el('hardGrab').hidden=!hardGrab;
  el('hardGrab').textContent=hardGrab?'The catch pulls Tommi’s arm straight. She clips in, then shakes out her catching hand.':'';
  if(won){
    revealRescue();
    showRescueCall(flight.initial.name,flight.mode,flight.lesson);
  }else if(result==='collision'){
    el('endCopy').textContent=flight.forecast.debris.hit.body===flight.debrisPieces[1]
      ?'Pack snagged. The bent frame catches Tommi’s life-support pack. She can’t reach the station on reserve oxygen.'
      :'The service cover clips Tommi’s pack and sends her tumbling. The unpowered return ends here.';
  }else if(result==='stranded'){
    const distance=flight.forecast.near.d;
    const clearance=Readout.clearance(distance);
    el('endCopy').textContent='The rack is empty. The remaining coast misses the bars by '+clearance+' m before oxygen expiry.';
  }else if(result==='overspeed'){
    const approach=Flight.inside(flight.pos.p,flight.pose)?'You are inside the bars at '+Readout.speed(norm(flight.pos.v),flight.soft):
      'Projected speed at the bars is '+Readout.speed(flight.forecast.hits[0].speed,flight.soft);
    el('endCopy').textContent=approach+' m/s. With the rack empty, the remaining coast offers no grab at or below '+Flight.captureLimit(flight.soft).toFixed(3)+' m/s before oxygen runs out.';
  }else{
    el('endCopy').textContent=flight.log.fast.length?'The reserve ran out after you reached the bars too fast to hold on. Aim along your drift to brake before entry.':'The reserve ran out before a successful grab. Start the return earlier and check the time left for a correction.';
  }
  const entryNote=Readout.firstFastEntry(flight);
  el('endFastEntry').textContent=entryNote;
  el('endFastEntry').hidden=!entryNote;
  const {budget,speed}=FlightLog.resultReadout(flight);
  el('endBudget').textContent=budget;
  el('endStats').textContent=speed+' · '+Readout.aids(flight)+' · '+clock(flight.time)+' flight time · '+Readout.count(flight.throws,'throw')+(flight.misses?' · '+Readout.count(flight.misses,'fast entry','fast entries'):'');
  setMsg(el('endTitle').textContent+'. '+budget+' · '+el('endStats').textContent);
  const hideShare=flight.lesson!==null||flight.skippedGuidance;
  el('debriefShare').hidden=el('copyEndSeed').hidden=el('openShareCard').hidden=hideShare;
  el('endSeed').textContent=Challenge.encode(flight);
  el('endShareStatus').textContent='';
  if(!won){
    if(result!=='collision')showLossCall(result);
    lossDebriefAt=performance.now()+1350;
  }
  updateLessonEnd();instruments();updateRack();
  if(won)el('debrief').showModal();
}
function updateLossDebrief(now){
  if(lossDebriefAt===null || now<lossDebriefAt)return;
  lossDebriefAt=null;
  revealRescue();
  el('pause').disabled=false;
  if(!document.querySelector('dialog[open]'))el('debrief').showModal();
}
function advance(dt) {
  if(flight.done || dt<=0)return;
  const hazard=flight.forecast.debris?.hit;
  const entry=flight.forecast.hits[flight.hitIndex];
  const clearPass=!flight.sightOnly && rate>1 && !flight.missBrakeGiven && !hazard && !entry && flight.throws && flight.mask && flight.forecast.debris?.approaches
    .filter(p=>p.gap>=0 && p.gap<2 && p.tNear>flight.age && p.tNear<=flight.age+dt)
    .sort((a,b)=>a.tNear-b.tNear)[0];
  if(clearPass){
    flight.missBrakeGiven=true;
    const untilClear=clearPass.tNear-flight.age;
    dt=untilClear+(dt-untilClear)/rate;
    setClockStop(0);
    setMsg(clearPass.body.short+' clear. Clock returned to 1x to correct the station miss.');
  }
  const fastApproach=!hazard && flight.soft && entry && !Flight.canGrab(entry,flight.soft) && flight.brakeCueHit!==entry;
  if(!flight.sightOnly && flight.mask && (hazard || fastApproach) && rate>1){
    const untilBrake=Math.max(0,(hazard?hazard.t-Debris.warningLead:entry.t-30)-flight.age);
    if(dt>=untilBrake){
      // Consume the remainder of this frame at real time, even at 30×.
      dt=untilBrake+(dt-untilBrake)/rate;
      if(hazard)showDebrisBrake(hazard);
      else{
        flight.brakeCueHit=entry;
        setClockStop(0);
        setMsg('Fast approach. Clock returned to 1× for braking.');
      }
    }
  }
  const step=Math.min(dt,flight.limit-flight.time,hazard?Math.max(0,hazard.t-flight.age):Infinity,
    flight.checkAt===null?Infinity:Math.max(0,flight.checkAt-flight.time)),end=flight.age+step;
  const hits=flight.forecast.hits;
  while(flight.hitIndex<hits.length && hits[flight.hitIndex].t<=end+1e-8) {
    const h=hits[flight.hitIndex++];
    if(Flight.canGrab(h,flight.soft)) {
      flight.time+=Math.max(0,h.t-flight.age);flight.age=h.t;flight.pos=Flight.motion(flight.anchor,h.t,flight.mode);
      Equipment.advance(flight);
      finish('capture');return;
    }
    flight.log.fast.push({time:flight.time-flight.age+h.t,p:h.p.slice(),speed:h.speed});
    flight.misses++;
    if(!flight.sightOnly)setMsg('Fast entry at '+Readout.speed(h.speed,flight.soft)+' m/s. '+(flight.mask?'Brake while within reach, or circle back for a slower grab.':'Keep coasting. A slower grab is still ahead.'));
  }
  flight.time+=step;flight.age=end;flight.pos=Flight.motion(flight.anchor,end,flight.mode);
  Equipment.advance(flight);
  if(hazard && end>=hazard.t-1e-8)finish('collision');
  else if(flight.time>=flight.limit-1e-8)finish('oxygen');
  else if(flight.checkAt!==null && flight.time>=flight.checkAt-1e-8){
    flight.checkAt=null;flight.checked=true;freezeClock();
    setMsg('Course check. Read both cameras and Current coast before resuming.');
  }
}
function sync(now=performance.now()) {
  now=Math.max(now,lastTime);
  const elapsed=now-lastTime;
  lastTime=now;
  if(running && elapsed>1000){
    freezeClock();setMsg('Flight paused after a clock interruption. Resume when ready.');
    return false;
  }
  if(running)advance(elapsed/1000*rate);
  return true;
}
function updateRack() {
  dirty=true;
  el('manualNav').disabled=!!flight.done || flight.lesson!==null;
  el('showPreview').disabled=!!flight.done || flight.sightOnly || selected<0;
  el('dodgeCoach').disabled=!!flight.done || flight.sightOnly;
  for(const [i,g] of Flight.gear.entries()) {
    const b=el('tool'+i),present=!!(flight.mask&(1<<i));b.disabled=!present||!canPitch();
    b.classList.toggle('spent',!present);
    const mass=g.mass.toFixed(1)+' kg';
    const detail=!present?'Released':flight.sightOnly?mass:(Flight.impulse(i,flight.mask)*power/100).toFixed(3)+' m/s';
    const description=present&&!flight.sightOnly?detail+' recoil, '+mass:detail;
    b.setAttribute('aria-label',b.getAttribute('aria-keyshortcuts')+' '+g.name+', '+description);
    b.setAttribute('aria-pressed',String(present&&selected===i));b.querySelector('small').textContent=detail;
  }
  const budget=el('budget');
  budget.title=flight.sightOnly?'Equipment remaining':flight.story?'Each tool reloads immediately. Suit and gear mass stays constant.':'Total speed change available if you throw every remaining tool at full power';
  budget.textContent=flight.story?'Unlimited · auto-reload':Flight.gear.filter((_,i)=>flight.mask&(1<<i)).length+'/'+Flight.gear.length+' aboard';
  if(!flight.story && !flight.sightOnly)budget.textContent+=' · '+Flight.budgets[flight.mask].toFixed(3)+' m/s Δv';
  el('turnAft').disabled=!canPitch();
  el('throw').disabled=selected<0||!canPitch();el('power').disabled=selected<0||!canPitch();
  el('prograde').disabled=flight.sightOnly||!canPitch()||norm(flight.pos.v)<.00001;
  el('powerValue').textContent=power+'%';
  el('power').setAttribute('aria-valuetext',power+'%');
  updateRecoilReadout();
}
function updateRecoilReadout(){
  if(flight.sightOnly){writeText(el('impulseInfo'),'');return;}
  let cue='';
  if(!flight.story && !flight.throws && !flight.done){
    const toward=dot(Flight.direction(yaw,pitch),unit(stationDirection()));
    cue=toward>.7?' · Suit recoils away from station.':toward<-.7?' · Suit recoils toward station.':' · Suit recoils sideways.';
  }
  writeText(el('impulseInfo'),selected<0?'No equipment remaining':weightClass(Flight.gear[selected])+' · '+(Flight.impulse(selected,flight.mask)*power/100).toFixed(3)+' m/s recoil'+cue);
}
function choose(i){if(canPitch() && (flight.mask&(1<<i))){selected=i;updateRack();}}
function settleCoast(){
  // The forecast includes later entries and Orbital slowdowns inside the bars.
  const hits=flight.forecast.hits;
  const grab=hits.find(hit=>Flight.canGrab(hit,flight.soft));
  if(grab?.t===0){finish('capture');return true;}
  if(!flight.sightOnly && !flight.mask && !grab && !flight.forecast.debris?.hit){
    const reachesBars=hits.length>0 || Flight.inside(flight.pos.p,flight.pose);
    finish(reachesBars?'overspeed':'stranded');return true;
  }
  return false;
}
function throwTool() {
  if(!canPitch())return;
  const epoch=inputEpoch;
  sync();if(epoch!==inputEpoch||!canPitch()||selected<0||!(flight.mask&(1<<selected)))return;
  const aim=orientation(yaw,pitch),dir=aim.forward,g=Flight.gear[selected],old=flight.pos;
  flight.pos=Flight.release(old,selected,power,dir,flight.mask);
  flight.log.releases.push({time:flight.time,tool:selected,power,dir:dir.slice(),p:old.p.slice(),
    v:flight.pos.v.slice(),before:old.v.slice(),rack:flight.mask});
  Equipment.launch(flight,selected,power,aim);
  flight.mask=Flight.rackAfterThrow(flight.mask,selected,flight.story);
  flight.throws++;
  flight.breathAt=flight.visualTime;
  flight.stagedPitch=null;
  if(!flight.story)selected=rackOrder.find(i=>flight.mask&(1<<i))??-1;
  const opening=barRangeRate(flight.pos,flight.pose);
  const pushedAway=flight.throws===1 && !flight.sightOnly && opening>0 && opening>barRangeRate(old,flight.pose)+.0005;
  let release=g.name+' released at '+power+'%.';
  if(flight.lesson===0 && flight.throws===1){
    const prediction=flight.recoilPrediction;
    const verdict=prediction==='with'?'You predicted recoil with the tool. ':prediction==='opposite'?'You called it. ':'';
    release=verdict+'Your suit gained '+norm(sub(flight.pos.v,old.v)).toFixed(3)+' m/s opposite the '+g.name.toLowerCase()+'.';
  }else if(flight.story)release+=' Reloaded and ready.';
  else if(!flight.sightOnly && !pushedAway)release+=' Read the committed coast before spending another tool.';
  if(pushedAway)release+=' That pitch pushed you away from the bars. Turn and throw the other way to counter it.';
  setMsg(release);
  reseat(Flight.inside(old.p,flight.pose)&&flight.misses>0);
  const hazard=flight.forecast.debris?.hit;
  if(!flight.sightOnly){
    if(flight.mask && rate>1 && hazard && hazard.t<=Debris.warningLead)showDebrisBrake(hazard);
    else setClockStop(0);
  }
  if(settleCoast())return;
  if(!running)invalidateInput();
  started=true;running=true;
  if(flight.lesson===0&&!flight.checked)scheduleHalfwayCheck();
  lastTime=performance.now();dirty=true;updateRack();instruments();
}
function describeSide(point,bar) {
  const diff=sub(point,bar),side=['radially inward','radially outward','behind the station','ahead along-track','below the orbital plane','above the orbital plane'];
  const axis=diff.reduce((a,b,i,arr)=>Math.abs(b)>Math.abs(arr[a])?i:a,0);
  return side[2*axis+(diff[axis]>0?1:0)];
}
function nav(status) {
  if(flight.sightOnly)return;
  status??=Flight.coastStatus(flight);
  const c=el('coast'),a=el('advice'),s=flight;
  const {kind,hit:h,near:n}=status;
  el('debrisClearance').hidden=true;
  c.className='readout';
  if(kind==='finished'){c.textContent=outcomes[s.done];c.classList.add(s.done==='capture'?'good':'danger');a.textContent='Flight time '+clock(s.time)+' · '+Readout.count(s.throws,'throw')+'.';return;}
  if(!started && !s.throws){
    c.textContent=s.story?'Ready for first pitch':'Ready to begin';
    a.textContent=s.story?'Line up while staged. Throw starts the oxygen clock.':'The tool follows the crosshair. Your suit recoils the other way. Begin flight starts the clock.';return;
  }
  const hazard=s.forecast.debris?.hit;
  if(hazard){
    const left=Math.max(0,hazard.t-s.age);
    c.textContent=hazard.body.short+' impact in '+clock(Math.ceil(left));c.classList.add('warn');
    a.textContent='Your suit will touch the amber box. The blue cross marks where. Preview a sideways throw or brake to let it pass.';
    if(!s.mask){a.textContent='The rack is empty. Brace for contact.';return;}
    if(el('dodgeCoach').checked){
      if(!coachCache || s.time-coachCache.time>=4){
        const aim=Debris.avoidance(s.pos,s.mask,s.mode,s.time,s.limit-s.time,{...hazard,t:left},s.debrisPieces,s.pose);
        coachCache={aim,time:s.time};
      }
      const aim=coachCache.aim;
      if(aim){
        const [az,elev]=Flight.angles(aim.dir);
        a.textContent=trimHint(aim.dir,yaw,pitch)+' Throw '+Flight.gear[aim.tool].name.toLowerCase()+
          ' at '+aim.power+'%. '+Readout.bearing(az,elev)+'.';
      }else a.textContent='No clear single throw found by Coach. Try an oblique brake in Preview throw.';
    }
    return;
  }
  const clearPass=s.throws && s.forecast.debris?.approaches
    .filter(p=>p.gap>=0 && p.gap<2 && p.tNear>s.age && p.tNear-s.age<90)
    .sort((a,b)=>a.tNear-b.tNear)[0];
  if(clearPass && (!h || clearPass.tNear<h.t)){
    const note=el('debrisClearance');
    writeText(note,clearPass.body.short+' clears by '+Readout.clearance(clearPass.gap)+' m in '+clock(Math.ceil(clearPass.tNear-s.age))+'.');
    note.hidden=false;
  }
  if(h){
    const tooFast=kind==='fastEntry';
    c.textContent=(tooFast?'Fast entry in ':'Contact in ')+clock(Math.ceil(Math.max(0,h.t-s.age)));c.classList.add(tooFast?'warn':'good');
    if(tooFast){
      const brake=h.t-s.age>30?'Line up along drift. Aim to brake in the final 30 s.':'Brake now along your drift. Check the new coast.';
      a.textContent='Projected '+Readout.speed(h.speed,s.soft)+' m/s. '+(s.mask?brake:'Stay on this coast. Orbital drift will bring you within reach at a safe speed.');
    }else{
      a.textContent='Grab bars on course. Projected grab speed '+Readout.speed(h.speed,flight.soft)+' m/s. You can advance the clock.';
    }
    return;
  }
  if(kind==='inside'){c.textContent='Inside the grab bars';c.classList.add('warn');a.textContent='Throw along your drift to brake while the bars are still within reach, or coast through and return.';return;}
  if(kind==='cleared'){
    const last=s.log.fast.at(-1);
    c.textContent='Cleared after fast entry';
    a.textContent='Last entry '+clock(s.time-last.time)+' ago at '+Readout.speed(last.speed,s.soft)+' m/s. Set up a slower return.';
    c.classList.add('warn');return;
  }
  let advice;
  if(kind==='receding'){
    c.textContent='Drifting away';
    advice='The gap has been opening since this coast began.';
  }else if(kind==='past'){
    c.textContent='Opening the gap';
    advice='Closest pass '+Readout.clearance(n.d)+' m '+describeSide(n.p,n.bar)+', '+clock(s.age-n.t)+' ago.';
  }else if(kind==='expiry'){
    c.textContent=Readout.clearance(n.d)+' m short at expiry';
    advice='Closest at oxygen expiry in '+clock(Math.ceil(n.t-s.age))+', '+describeSide(n.p,n.bar)+'.';
  }else{
    c.textContent='Miss by '+Readout.clearance(n.d)+' m';
    advice='Nearest pass '+describeSide(n.p,n.bar)+' in '+clock(Math.ceil(n.t-s.age))+'.';
  }
  const cues=[advice];
  if(!stagedPitchMatches()){
    if(kind==='miss' && n.t-s.age>1){
      const trim=missTrim(s.pos,n,n.t-s.age,s.limit-s.time,s.mode,s.pose,s.mask,s.story);
      cues.push(trim.message);
      if(trim.bearing)cues.push(trimHint(trim.bearing,yaw,pitch));
      if(trim.recoil===null)cues.push('Check the new course in Preview.');
      else cues.push(trim.recoil<.005?'Fine trim, under 0.005 m/s recoil.':'Trim ≈ '+trim.recoil.toFixed(3)+' m/s recoil.');
    }else{
      cues.push(trimHint(n.t>s.age?sub(n.p,n.bar):sub(s.pos.p,Flight.nearest(s.pos.p,s.pose)),yaw,pitch));
    }
  }
  if(s.soft && !Flight.softEnough(norm(s.pos.v),s.soft)){
    cues.push(!s.throws&&!s.debrisPieces?'Consider slowing along drift first.':'Save braking power.');
  }
  writeText(a,cues.filter(Boolean).join(' '));
  c.classList.add('warn');
}
function barRangeRate({p,v},pose){
  return dot(unit(sub(p,Flight.nearest(p,pose))),v);
}
function updateNavigationInstruments() {
  const {p,v}=flight.pos,distance=Flight.clearance(p,flight.pose);
  const rr=barRangeRate(flight.pos,flight.pose),sp=norm(v);
  writeText(el('range'),distance.toFixed(1));writeText(el('rate'),Readout.signed(rr,3));el('rate').className=rr<0?'good':rr>0?'warn':'';
  writeText(el('speed'),Readout.speed(sp,flight.soft));el('speed').className=flight.soft&&!Flight.softEnough(sp,flight.soft)?'danger':'';
  const gauge=el('speedGauge'),ceiling=Math.max(Flight.captureLimit('firm'),Math.ceil(sp/.04)*.04);
  gauge.style.setProperty('--fill',(100*sp/ceiling)+'%');
  gauge.style.setProperty('--tick',(100*Flight.captureLimit(flight.soft)/ceiling)+'%');
  gauge.classList.toggle('over',flight.soft&&!Flight.softEnough(sp,flight.soft));
  gauge.setAttribute('aria-valuemax',ceiling.toFixed(3));gauge.setAttribute('aria-valuenow',sp.toFixed(3));
  const threshold=flight.soft==='firm'?'Firm limit':'Soft limit';
  el('speedRef').hidden=!flight.soft;
  gauge.classList.toggle('unlimited',!flight.soft);
  writeText(el('speedRef'),threshold+' '+Flight.captureLimit(flight.soft).toFixed(3));
  gauge.setAttribute('aria-valuetext',Readout.speed(sp,flight.soft)+' meters per second. '+(flight.soft?threshold+' '+Flight.captureLimit(flight.soft).toFixed(3):'Any-speed capture'));
  for(const [i,axis] of ['X','Y','Z'].entries())writeText(el('vel'+axis),Readout.signed(v[i],4));
  writeText(el('suitMass'),Flight.mass(flight.mask).toFixed(1)+' kg');
  const [az,elv]=Flight.angles(v);
  writeText(el('driftAngles'),sp<.00001?'Stationary':Readout.bearing(az,elv));
}
function updateClockControl(){
  const deck=el('flightDeck');
  deck.classList.toggle('is-staged',!started&&!flight.done);
  deck.classList.toggle('is-paused',started&&!running&&!flight.done);
  el('openSpaceCadet').hidden=!SpaceCadet.available(flight,started,running);
  writeText(el('pause'),flight.done?'Debrief':running?'Pause':started?'Resume':'Begin flight');
}
function instruments() {
  if(!flight.sightOnly)updateNavigationInstruments();
  writeText(el('oxygen'),clock(Math.ceil(flight.limit-flight.time)));
  const lowAir=!flight.done && flight.limit-flight.time<120;
  el('flightDeck').classList.toggle('low-air',lowAir);
  writeText(el('oxygenLabel'),lowAir?'Low oxygen':'Oxygen reserve');
  updateClockControl();
  el('flightDeck').classList.toggle('is-secured',flight.done==='capture');
  el('flightDeck').classList.toggle('is-lost',!!flight.done&&flight.done!=='capture');
  el('flightDeck').classList.toggle('has-rescue',flight.rescued);
  el('flightDeck').classList.toggle('visor-cracked',flight.done==='collision');
  el('assists').inert=!!flight.done||flight.sightOnly;
  el('lesson').inert=!!flight.done;
  el('clockRate').disabled=!!flight.done;
  el('pause').disabled=lossDebriefAt!==null;
  el('pausedLineup').hidden=!flight.story;
  if(!flight.sightOnly){
    const status=Flight.coastStatus(flight);
    updateLessonCue(status);nav(status);
  }
}
function canPitch(){return !!flight && !flight.done && !document.hidden && !document.querySelector('dialog[open]') && (running||flight.story);}
function freezeClock(){
  if(running)setMsg('Flight paused. Resume when ready.');
  running=false;invalidateInput();dirty=true;updateRack();instruments();
}
function pause(){
  if(document.hidden||document.querySelector('dialog[open]'))return;
  if(!sync())return;
  if(flight.done){if(lossDebriefAt===null)el('debrief').showModal();return;}
  if(running){freezeClock();return;}
  const firstStart=!started;
  invalidateInput();started=true;running=true;lastTime=performance.now();dirty=true;updateRack();instruments();
  if(document.activeElement===el('pause') || document.activeElement===document.body)visor.focus({preventScroll:true});
  setMsg(flight.sightOnly && firstStart?offlineMessage:flight.story?'Clock running. Aim, throw, or pause to line up.':'Clock running. Drag or tap the visor, choose power, then throw.');
}
function paintVisors(){
  if(!flight.throws)updateRecoilReadout();
  const preview=predictThrow(),result=el('previewResult');
  result.hidden=!preview;
  const description=preview?'Throw preview · '+describePreview(preview):'';
  if(result.textContent!==description)result.textContent=description;
  const aim=el('dodgeCoach').checked&&!flight.done?coachCache?.aim:null;
  Visor.render(visor,yaw,pitch,flight,false,visorBackdrop,preview,aim);
  Visor.render(aft,yaw+180,-pitch,flight,true,null,preview,aim);
}
function updateFrame(now) {
  EarthSky.frame(now);
  if(running && !Storm.motion.matches && !document.hidden){
    flight.visualTime+=clamp((now-lastTime)/1000,0,.1);
  }
  sync(now);
  updateLossDebrief(now);
  if(dirty || running&&now-lastPaint>=32) {
    if(!flight.sightOnly){
      if(dirty && !running){nav();updateLessonCue();}
      writeText(el('visorHeading'),'HDG '+Readout.heading(yaw,2)+'°');
      writeText(el('visorElevation'),'EL '+Readout.signed(pitch,2)+'°');
    }
    writeText(el('flightTime'),clock(flight.time));
    paintVisors();lastPaint=now;dirty=false;
  }
  if(running && now-lastText>=135){instruments();lastText=now;}
}
function frame(now){
  requestAnimationFrame(frame);
  if(frameInterrupted && !running && !dirty)return;
  try{
    updateFrame(now);
    frameInterrupted=false;
  }catch(error){
    console.error('Fastball cockpit update failed',error);
    frameInterrupted=true;
    running=false;
    invalidateInput();
    updateRack();
    dirty=false;
    updateClockControl();
    setMsg('Cockpit update interrupted. Flight paused. Use the clock button to continue.');
  }
}
function recordAidChange(){
  if(flight.done)return;
  const aids=currentAids();
  flight.usedPreview ||= aids.preview;
  flight.usedCoach ||= !!flight.debrisPieces && aids.coach;
  if(!started){
    flight.startingAids=flightAids(flight.index,flight.sightOnly,aids);
    refreshChallengeTag();Replays.updateAddress(flight);
  }
  dirty=true;
}
el('manualNav').onchange=()=>{
  const enabled=el('manualNav').checked;
  if(flight.lesson!==null || !sync() || flight.done){
    el('manualNav').checked=flight.sightOnly;
    return;
  }
  flight.sightOnly=enabled;
  flight.manualThroughout=enabled && (!started || flight.manualThroughout);
  el('flightDeck').classList.toggle('sightOnly',enabled);
  if(enabled){
    el('showPreview').checked=false;el('dodgeCoach').checked=false;
    clearDebrisBrake();
  }
  if(!started)recordAidChange();
  previewCache=null;coachCache=null;
  el('brief').textContent=enabled?separationBrief(flight.index):flight.initial.brief;
  setMsg(enabled?offlineMessage:'Relative navigation restored.');
  dirty=true;
  if(!enabled && !flight.mask){
    // Re-evaluate only the coast still ahead when navigation comes back online.
    reseat(Flight.inside(flight.pos.p,flight.pose) && flight.misses>0);
    if(settleCoast())return;
  }
  updateRack();instruments();paintVisors();
};
el('showPreview').onchange=recordAidChange;
el('dodgeCoach').onchange=()=>{recordAidChange();coachCache=null;nav();};
for(const [slot,i] of rackOrder.entries()) {
  const g=Flight.gear[i],keyNumber=slot+1;
  const b=document.createElement('button');b.id='tool'+i;b.className='tool';b.title=g.name+' · '+weightClass(g)+' · '+g.mass.toFixed(1)+' kg · key '+keyNumber;
  const key=document.createElement('span');key.className='hotkey';key.textContent=keyNumber;
  b.setAttribute('aria-keyshortcuts',String(keyNumber));
  const img=document.createElement('canvas');img.setAttribute('aria-hidden','true');const name=document.createElement('b');name.textContent=g.name;
  const size=document.createElement('small');b.append(key,img,name,size);el('tools').append(b);Equipment.toolArt(img,i);
  b.onclick=e=>{
    choose(i);
    if(e.detail>0 || e.pointerType)visor.focus({preventScroll:true});
  };
}
function invalidateInput(){
  inputEpoch++;inputSince=performance.now();presses.clear();
  if(sliderPress?.ended)sliderPress=null;
  if(drag && visor.hasPointerCapture(drag.id))visor.releasePointerCapture(drag.id);
  drag=null;document.body.classList.remove('dragging');
}
function changePower(value){if(canPitch())power=Flight.snapPower(value);el('power').value=power;updateRack();}
function turnAft(){
  if(!canPitch() || !sync() || !canPitch())return;
  yaw=(yaw+180)%360;pitch=-pitch;dirty=true;
}
el('turnAft').onclick=turnAft;
function snap(vector){if(flight.story&&!flight.sightOnly&&canPitch())setView(vector);}
el('toStation').onclick=()=>snap(stationDirection());el('away').onclick=()=>snap(flight.pos.p);el('prograde').onclick=()=>{
  if(flight.sightOnly || !canPitch() || !sync() || !canPitch() || norm(flight.pos.v)<.00001)return;
  if(!flight.story)flight.usedFaceDrift=true;
  setView(flight.pos.v);
};
// The browser counts consecutive pointer clicks. Keyboard activations have detail zero.
el('throw').onclick=e=>{if(e.detail<=1)throwTool();};
el('pause').onclick=pause;
function setClockStop(index){
  rate=clockSpeeds[index];el('clockRate').value=String(index);el('rateLabel').textContent=rate+'×';
  el('clockRate').setAttribute('aria-valuetext',rate+' times real time');
}
function showDebrisBrake(hazard){
  setClockStop(0);
  el('clockRate').closest('label').classList.add('debrisBrake');
  const warning=el('clockWarning');
  warning.hidden=false;
  warning.textContent='Speed held at 1× for '+hazard.body.short.toLowerCase()+' avoidance.';
}
el('clockRate').oninput=()=>{
  const requested=el('clockRate').valueAsNumber;
  sync();if(flight.done)return;
  const hazard=flight.forecast.debris?.hit;
  if(!flight.sightOnly && flight.mask && requested && hazard && hazard.t-flight.age<=Debris.warningLead)showDebrisBrake(hazard);
  else setClockStop(requested);
};
for(let stop=10;stop<=100;stop+=Flight.powerStep)el('powerStops').append(new Option('',String(stop)));
el('power').oninput=()=>changePower(sliderPress && sliderPress.epoch!==inputEpoch?power:Number(el('power').value));

// Tie browser-generated activation to the press that began it. Pause, dialogs,
// a new opening and a hidden tab each invalidate outstanding cockpit gestures.
const pitchTargets='.tool,#throw,#away,#toStation,#prograde,#lessonAction,#turnAft';
document.addEventListener('pointerdown',e=>{
  presses.delete(e.pointerId);
  if(e.target===el('power'))sliderPress={id:e.pointerId,epoch:canPitch()?inputEpoch:-1};
  const button=e.target.closest(pitchTargets);
  for(const [id,press] of presses)if(press.up&&press.button===button)presses.delete(id);
  if(button && canPitch() && e.button===0)presses.set(e.pointerId,{button,epoch:inputEpoch,up:false});
},true);
document.addEventListener('pointerup',e=>{
  const press=presses.get(e.pointerId);
  if(press){
    press.up=press.button===e.target.closest(pitchTargets);
    if(!press.up)presses.delete(e.pointerId);
  }
  if(sliderPress?.id===e.pointerId){
    const released=sliderPress;released.ended=true;
    // Native range inputs may deliver their final input after pointerup.
    setTimeout(()=>{if(sliderPress===released)sliderPress=null;},0);
  }
},true);
document.addEventListener('pointercancel',e=>{
  presses.delete(e.pointerId);if(sliderPress?.id===e.pointerId)sliderPress=null;
},true);
document.addEventListener('click',e=>{
  const button=e.target.closest(pitchTargets);
  if(!button)return;
  let valid=canPitch()&&e.timeStamp>=inputSince;
  if(e.detail>0 || (e.pointerType && e.pointerId>=0)){
    // A compatibility mouse click can omit or relabel the original touch ID.
    let id=e.pointerId;
    if(!presses.has(id)){
      for(const [candidate,completed] of presses){
        if(completed.button===button&&completed.up&&completed.epoch===inputEpoch){id=candidate;break;}
      }
    }
    const press=presses.get(id);
    valid=valid && press?.button===button && press.up && press.epoch===inputEpoch;
    presses.delete(id);
  }
  if(!valid){e.preventDefault();e.stopImmediatePropagation();}
},true);
visor.addEventListener('pointerdown',e=>{
  if(!canPitch() || drag || e.button!==0)return;
  visor.focus({preventScroll:true});if(e.isTrusted)visor.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,moved:false};document.body.classList.add('dragging');
});
visor.addEventListener('pointermove',e=>{
  if(!canPitch()||!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>3)drag.moved=true;
  if(drag.moved){yaw=drag.yaw+dx*.25;pitch=clamp(drag.pitch+dy*.25,-90,90);dirty=true;}
});
function endDrag(e,accept){
  if(!drag||e.pointerId!==drag.id)return;
  if(accept&&canPitch()&&!drag.moved){
    const r=visor.getBoundingClientRect(),cam=Visor.camera(flight.pos.p,yaw,pitch,r.width,r.height,false,!!flight.forecast.debris,flight.visorLens);
    const dx=(e.clientX-r.left-r.width/2)/cam.f,dy=(r.height/2-e.clientY+r.top)/cam.f;
    setView(Flight.add(cam.forward,Flight.add(scale(cam.right,dx),scale(cam.up,dy))));
  }
  drag=null;document.body.classList.remove('dragging');dirty=true;
}
visor.onpointerup=e=>endDrag(e,true);visor.onpointercancel=e=>endDrag(e,false);visor.onlostpointercapture=e=>endDrag(e,false);
function cockpitKey(e){
  const target=e.target;
  return target instanceof Element && !target.closest('dialog') &&
    (target===visor || target.matches('input[type=range],input[type=checkbox]') || target.matches(pitchTargets));
}
document.addEventListener('keyup',e=>{
  const key=e.code||e.key;
  if(heldKeys.has(key)&&heldKeys.get(key)!==inputEpoch&&cockpitKey(e)){e.preventDefault();e.stopImmediatePropagation();}
  heldKeys.delete(key);
},true);
document.addEventListener('keydown',e=>{
  if(typeof e.key!=='string'||!e.key)return;
  const code=e.code||e.key,key=e.key.toLowerCase();
  if(document.querySelector('dialog[open]')||e.metaKey)return;
  const altBracket=(key==='['||key===']')&&(e.getModifierState('AltGraph')||(e.ctrlKey&&e.altKey));
  if((e.altKey||e.ctrlKey)&&!altBracket)return;
  const target=e.target instanceof Element?e.target:document.body;
  if(target.isContentEditable || target.matches('textarea,select,input:not([type=range]):not([type=checkbox])'))return;
  const visorOrInput=target===visor || target===document.body || target.matches('input[type=range],input[type=checkbox]');
  if(key===' ' && target===visor && running){e.preventDefault();return;}
  const activation=target.matches(pitchTargets)&&(key==='enter'||key===' ');
  const arrow=['arrowleft','arrowright','arrowup','arrowdown'].includes(key);
  if(arrow && target.matches('input[type=range]')){
    if(target===el('power'))sliderPress=null;
    return;
  }
  const digit=/^Digit([1-9])$/.exec(code)?.[1] || (/^[1-9]$/.test(key)?key:null);
  const decrease=key==='['||code==='BracketLeft'||code==='NumpadSubtract';
  const increase=key===']'||code==='BracketRight'||code==='NumpadAdd';
  const pitchKey=key==='v'||arrow||digit||decrease||increase||(key==='enter'&&visorOrInput);
  if(key!=='p'&&!activation&&!pitchKey)return;
  if(!e.repeat)heldKeys.set(code,canPitch()||key==='p'?inputEpoch:-1);
  if(e.repeat&&heldKeys.get(code)!==inputEpoch){if(cockpitKey(e))e.preventDefault();return;}
  if(key==='p'){e.preventDefault();if(!e.repeat)pause();return;}
  if(activation){
    e.preventDefault();if(canPitch()&&!e.repeat)target.click();return;
  }
  if(!canPitch()){
    if(target===visor||target===el('power'))e.preventDefault();
    return;
  }
  if(target===el('power'))sliderPress=null;
  if(key==='v'){e.preventDefault();if(!e.repeat)turnAft();return;}
  const step=e.shiftKey?.25:2;
  if(decrease||increase){e.preventDefault();changePower(power+(decrease?-Flight.powerStep:Flight.powerStep));return;}
  if(digit){e.preventDefault();choose(rackOrder[Number(digit)-1]);return;}
  if(key==='enter'&&visorOrInput){e.preventDefault();if(!e.repeat)throwTool();return;}
  if(!key.startsWith('arrow'))return;
  e.preventDefault();if(key==='arrowleft')yaw+=step;if(key==='arrowright')yaw-=step;
  if(key==='arrowup')pitch=clamp(pitch+step,-90,90);if(key==='arrowdown')pitch=clamp(pitch-step,-90,90);dirty=true;
});
function pauseForModal(d){
  sync();freezeClock();
  if(el('debrief').open)el('debrief').close();
  d.showModal();updateRack();
}
const setupScenarios=el('setupForm').elements.namedItem('scenarioChoice');
let setupAids,setupSeed=0,setupPoseId=0;
function setupRules(){
  const rule=el('captureRule').value,index=Number(setupScenarios.value),manual=el('setupManualNav').checked;
  return {index,seed:setupSeed,poseId:setupPoseId,mode:document.querySelector('input[name=model]:checked').value,
    soft:rule==='firm'?'firm':rule==='soft',story:el('storyMode').checked,
    startingAids:flightAids(index,manual,setupAids)};
}
function chooseSetupPose(){
  const index=Number(setupScenarios.value),mask=Catalog.mask(index,setupSeed);
  const choices=Flight.poses.slice(1).filter(p=>mask&(1<<(p.id-1)));
  setupPoseId=el('randomOrientation').checked?choices[randomInt(choices.length)].id:0;
}
function updateSetup(){
  const rules=setupRules(),{index,seed,poseId,story}=rules;
  const opening=Flight.opening(index,seed,story),pose=Flight.poses[poseId];
  el('randomOrientation').checked=!!poseId;
  el('orientationNote').textContent=rules.startingAids.manual && poseId?'Fixed tilt.':poseId?pose.label:'Start at a fixed tilt.';
  el('seed').value=Challenge.encode(rules);el('seed').removeAttribute('aria-invalid');
  el('reroll').hidden=!isSeeded(index)&&!poseId;
  el('setupBrief').textContent=rules.startingAids.manual?separationBrief(index):(opening.briefing??opening.brief);

  if(rules.startingAids.manual){
    el('seedPreview').textContent='';
  }else if(index===5){
    const ranges=debrisForSeed(seed).map(b=>b.short+' '+norm(sub(b.p,opening.p)).toFixed(1)+' m');
    const layout=Debris.layouts[Math.floor(Catalog.debrisKey(seed)/Debris.layoutStride)];
    el('seedPreview').textContent=[layout.name,...ranges].join(' · ')+' from Tommi at separation';
  }else{
    el('seedPreview').textContent=Flight.clearance(opening.p,pose).toFixed(1)+' m from the bars · '+Readout.speed(norm(opening.v),rules.soft)+' m/s at separation';
  }
}
function applySetup(r){
  setupScenarios.value=String(r.index);setupSeed=r.seed;setupPoseId=r.pose?.id??r.poseId;
  setupAids={...r.startingAids};el('setupManualNav').checked=!!setupAids.manual;
  document.querySelector('input[name=model][value="'+r.mode+'"]').checked=true;
  el('captureRule').value=r.soft==='firm'?'firm':r.soft?'soft':'none';el('storyMode').checked=r.story;
  updateSetup();
}
function loadSetupSeed(){
  const r=Challenge.decode(el('seed').value);
  if(r){applySetup(r);return r;}
  el('seed').setAttribute('aria-invalid','true');
  el('seedPreview').textContent=Challenge.isLegacy(el('seed').value)
    ?'This opening is from an earlier version. Choose a scenario to start a new flight.'
    :'Unknown challenge. Check the full code, including its last character, or generate a new opening.';
  el('seed').focus();return null;
}
function openSetup(){
  applySetup({...flight,startingAids:currentAids()});
  pauseForModal(el('setup'));el('setupBody').scrollTop=0;
}
el('new').onclick=openSetup;el('again').onclick=openSetup;el('manual').onclick=()=>pauseForModal(el('guide'));

{
  const guide=el('guide');
  const tablist=guide.querySelector('[role="tablist"]');
  const tabs=Array.from(tablist.querySelectorAll('[role="tab"]'));
  const reader=guide.querySelector('.guideReading');
  function selectTopic(tab){
    for(const item of tabs){
      const selected=item===tab;
      item.setAttribute('aria-selected',String(selected));
      item.tabIndex=selected?0:-1;
      item.autofocus=selected;
      el(item.getAttribute('aria-controls')).hidden=!selected;
    }
    reader.scrollTop=0;
    tab.focus({preventScroll:true});
    tab.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  tablist.addEventListener('click',event=>{
    const tab=event.target.closest('[role="tab"]');
    if(tab)selectTopic(tab);
  });
  tablist.addEventListener('keydown',event=>{
    const index=tabs.indexOf(event.target);
    if(index<0 || event.altKey || event.ctrlKey || event.metaKey)return;
    let next;
    switch(event.key){
      case 'Home': next=0;break;
      case 'End': next=tabs.length-1;break;
      case 'ArrowLeft': next=(index-1+tabs.length)%tabs.length;break;
      case 'ArrowRight': next=(index+1)%tabs.length;break;
      default: return;
    }
    event.preventDefault();
    selectTopic(tabs[next]);
  });
  reader.addEventListener('click',event=>{
    const button=event.target.closest('.guideNext');
    if(!button)return;
    const panel=button.closest('[role="tabpanel"]');
    const current=el(panel.getAttribute('aria-labelledby'));
    selectTopic(tabs[tabs.indexOf(current)+1]);
  });
}

function generateSetupSeed(){
  setupSeed=isSeeded(Number(setupScenarios.value))?randomInt(Catalog.count):0;
  chooseSetupPose();updateSetup();
}
el('scenario').onchange=generateSetupSeed;
el('randomOrientation').onchange=()=>{chooseSetupPose();updateSetup();};
el('scenario').onkeydown=e=>{
  // Native Left/Right and Space already select radios. Up/Down keep the grid column.
  const choices=Array.from(setupScenarios),current=choices.indexOf(e.target);
  if(current<0)return;
  let next;
  switch(e.key){
    case 'ArrowUp': case 'ArrowDown': next=(current+3)%choices.length;break;
    case 'Home': next=0;break;
    case 'End': next=choices.length-1;break;
    case 'Enter': next=current;break;
    default: return;
  }
  e.preventDefault();choices[next].focus();choices[next].click();
};
el('reroll').onclick=generateSetupSeed;
el('loadSeed').onclick=loadSetupSeed;
el('seed').oninput=()=>{
  const r=Challenge.decode(el('seed').value);
  if(r)applySetup(r);
  else{el('seed').removeAttribute('aria-invalid');el('seedPreview').textContent='Enter a full challenge code or link.';}
};
el('seed').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();loadSetupSeed();}};
for(const input of document.querySelectorAll('input[name=model],#captureRule,#storyMode,#setupManualNav'))input.onchange=updateSetup;
function launchFlight(index,mode,soft,seed,story,lesson=null,aids,poseId=0){
  start(index,mode,soft,seed,story,lesson,aids,poseId);
  if(!story)pause();
  visor.focus({preventScroll:true});
}
el('setupForm').onsubmit=e=>{
  e.preventDefault();
  const replay=loadSetupSeed();
  if(!replay)return;
  const {mode,soft,seed,story}=replay;
  el('setup').close();launchFlight(replay.index,mode,soft,seed,story,null,replay.startingAids,replay.poseId);
};
el('retry').onclick=()=>{
  el('debrief').close();launchFlight(flight.index,flight.mode,flight.soft,flight.seed,flight.story,flight.lesson,flight.startingAids,flight.pose.id);
};
el('viewLog').onclick=()=>{FlightLog.show(flight);el('flightLog').showModal();};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
// Require both ends of a gesture on the backdrop, including on touch screens.
for(const dialog of document.querySelectorAll('dialog')){
  let pointer=null;
  const outside=e=>{
    const r=dialog.getBoundingClientRect();
    return e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);
  };
  dialog.addEventListener('pointerdown',e=>{pointer=e.button===0 && outside(e)?e.pointerId:null;});
  dialog.addEventListener('pointercancel',()=>{pointer=null;});
  dialog.addEventListener('click',e=>{
    if(pointer!==null && (e.pointerId===undefined||pointer===e.pointerId) && outside(e))dialog.close();
    pointer=null;
  });
  dialog.addEventListener('close',()=>{pointer=null;});
}
for(const d of [el('guide'),el('setup'),el('confirmRescue'),el('spaceCadetNotebook')])d.addEventListener('close',()=>{
  dirty=true;updateRack();instruments();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){sync();freezeClock();}
  lastTime=performance.now();updateRack();instruments();
});
Visor.observeCockpit(visor,()=>{dirty=true;});
const earth=el('earthArt');
const calmEarth=el('calmEarthArt');
el('guide').style.setProperty('--guide-sky','url("'+earth.src+'")');
el('debrief').style.setProperty('--rescue-sky','url("'+calmEarth.src+'")');
function loadSky(){
  const image=flight?.rescued?calmEarth:earth;
  if(image.complete&&image.naturalWidth)EarthSky.load(image);
  dirty=true;
}
function revealRescue(){
  flight.rescued=true;
  el('flightDeck').classList.add('has-rescue');
  loadSky();
}
earth.onload=calmEarth.onload=loadSky;
Storm.motion.addEventListener('change',()=>{flight.breathAt=-2;dirty=true;});
