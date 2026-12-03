(() => {
  const passed=[],errors=[],rects={};
  const eq=(v,msg)=>{if(!v)throw Error(msg);};
  const close=(a,b,tol=1e-7)=>eq(Math.abs(a-b)<tol,a+' ≠ '+b);
  const click=id=>el(id).click();
  function checkCardOutcome(art,ending){
    const heading=art.querySelector('.cardOutcome text'),icon=art.querySelector('.cardOutcome path');
    const won=ending==='capture';
    eq(heading.textContent===outcomes[ending] && heading.getAttribute('fill')===(won?'#b1e8c4':'#ffb29f'),'outcome title keeps the flight result and its status color');
    eq(icon.getAttribute('stroke')===heading.getAttribute('fill') && (icon.getAttribute('d').includes('m')===!won),'check or two-stroke cross survives SVG export');
  }
  const set=(id,value)=>{el(id).value=value;el(id).dispatchEvent(new Event('input',{bubbles:true}));};
  const keys=(key,shiftKey=false,target=visor,repeat=false)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,shiftKey,repeat,bubbles:true,cancelable:true}));
  const pointer=(target,type,id,x=20,y=20)=>target.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:id%2?'mouse':'touch',clientX:x,clientY:y,bubbles:true,button:0,detail:type==='click'?1:0,cancelable:true}));
  function test(name,fn){
    try{
      if(passed.length||errors.length){
        heldKeys.clear();sliderPress=null;el('showPreview').checked=false;el('manualNav').checked=false;
        start(0,'Straight-Line',false);
      }
      fn();passed.push(name);
    }catch(e){errors.push(name+' / '+e.stack);}
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
  }
  function enterLesson(id){
    click(id);if(el('confirmRescue').open)click('replaceFlight');
  }
  function checkDebriefSpacing(){
    const buttons=[...el('debrief').querySelectorAll('.endActions button:not([hidden])')];
    eq(getComputedStyle(el('again')).boxShadow!=='none','New flight glows in the debrief');
    const expected=['viewLog','retry','again'];
    if(!el('debriefShare').hidden)expected.push('openShareCard','copyEndSeed');
    if(!el('nextLesson').hidden)expected.unshift('nextLesson');
    eq(buttons.map(button=>button.id).join()===expected.join(),'applicable debrief actions in keyboard order');
    const rects=buttons.map(button=>button.getBoundingClientRect());
    eq(rects[1].left>=rects[0].right && rects[2].left>=rects[1].right,'three distinct debrief columns');
    rects.forEach((rect,i)=>{
      eq(Math.abs(rect.top-rects[i<3?0:3].top)<1,'actions align in rows');
      eq(Math.abs(rect.left-rects[i%3].left)<1 && Math.abs(rect.width-rects[0].width)<1,'actions align in equal columns');
      if(i>=3)eq(rect.top>=rects[0].bottom,'second action row below first');
    });
    let previousBottom;
    for(const p of el('debrief').querySelectorAll('p')){
      if(!p.getClientRects().length || !p.textContent.trim())continue;
      const text=document.createRange();
      text.selectNodeContents(p);
      const {top,bottom}=text.getBoundingClientRect();
      if(previousBottom!==undefined)eq(top-previousBottom>=12,'paragraph gap before '+p.textContent.trim().slice(0,40));
      previousBottom=bottom;
    }
  }
  function completeLossTransition(){
    const due=lossDebriefAt;
    eq(due!==null&&!el('debrief').open,'loss starts on the visors');
    eq(due-performance.now()<=2000,'fade uses at most two real seconds');
    updateLossDebrief(due-1);eq(!el('debrief').open,'debrief waits for the fade');
    updateLossDebrief(due);eq(el('debrief').open&&!el('pause').disabled,'debrief ready');
    eq(!el('lossEpilogue').hidden&&el('lossEpilogue').querySelector('em').textContent==="Raspberry, I’m coming home.",'game over closes with Tommi’s thought');
    checkDebriefSpacing();
  }
  function configure(index,mode,soft=false,story=false){
    click('new');click('pick-'+index);
    document.querySelector('input[name=model][value="'+mode+'"]').checked=true;
    el('captureRule').value=soft==='firm'?'firm':soft?'soft':'none';if(isSeeded(index))setupSeed=index===5?2560:0;
    el('storyMode').checked=story;updateSetup();el('setupForm').requestSubmit();
  }
  function aim(az,elv){
    const d=(az-yaw+540)%360-180;
    for(let j=0;j<Math.round(Math.abs(d)*4);j++)keys(d>0?'ArrowLeft':'ArrowRight',true);
    const e=elv-pitch;
    for(let j=0;j<Math.round(Math.abs(e)*4);j++)keys(e>0?'ArrowUp':'ArrowDown',true);
  }
  test('Manual first pitch requires a live clock',()=>{
    const original=yaw;keys('ArrowLeft');click('away');click('throw');set('power',10);
    eq(yaw===original&&power===95&&!flight.throws&&!started,'staged input');
    click('pause');eq(running&&started,'begin');
    click('away');eq(original===yaw&&el('away').hidden,'manual snap gated');
    keys('ArrowLeft');eq(yaw!==original,'live aim');keys('p');eq(!running,'P pause');keys('p',false,visor,true);eq(!running,'P held');
  });
  test('Mouse, touch and keyboard gestures cannot cross a pause',()=>{
    configure(0,'Straight-Line');
    pointer(visor,'pointerdown',8);pointer(visor,'pointermove',8,54,41);
    pointer(el('power'),'pointerdown',11);pointer(el('throw'),'pointerdown',7);keys('p');const before=[yaw,pitch,power,selected];
    pointer(visor,'pointermove',8,90,80);keys('ArrowLeft');keys('3');keys(']');keys('Enter');
    set('power',15);click('tool2');click('throw');eq(!flight.throws,'paused release');
    pointer(el('throw'),'pointerdown',9);keys('p');
    set('power',20);pointer(el('power'),'pointerup',11);set('power',25);
    pointer(visor,'pointerup',8,110,140);pointer(el('throw'),'pointerup',7);pointer(el('throw'),'click',7);
    pointer(el('throw'),'pointerup',9);pointer(el('throw'),'click',9);
    keys('ArrowLeft',false,visor,true);keys(']',false,visor,true);keys('Enter',false,visor,true);
    eq(JSON.stringify(before)===JSON.stringify([yaw,pitch,power,selected])&&!flight.throws,'held input crossed resume');
    pointer(el('throw'),'pointerdown',4);pointer(el('throw'),'pointerup',4);pointer(el('throw'),'click',4);pointer(el('throw'),'click',4);
    eq(flight.throws===1,'fresh click exactly once');
    pointer(el('throw'),'pointerdown',4);pointer(el('throw'),'pointerup',4);
    el('throw').dispatchEvent(new PointerEvent('click',{pointerId:4,pointerType:'mouse',detail:2,bubbles:true,cancelable:true}));
    eq(flight.throws===1,'second click of a double-click keeps the next tool aboard');
    keys('Enter');eq(flight.throws===2,'an intentional keyboard throw still works immediately');
  });
  test('Guide, setup and hidden tab suspend controls',()=>{
    configure(1,'Orbital');
    for(const [button,dialog] of [['manual','guide'],['new','setup']]){
      pointer(visor,'pointerdown',3);click(button);const before=yaw;
      eq(!running&&el(dialog).open,'dialog');keys('p');throwTool();snap(flight.pos.v);eq(!flight.throws&&yaw===before,'action gate');
      el(dialog).querySelector('.close').click();eq(!running,'explicit resume');
      click('pause');pointer(visor,'pointerup',3,200,70);eq(before===yaw,'late pointer');
    }
    pointer(el('throw'),'pointerdown',5);
    Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));
    eq(!running,'tab hidden');keys('p');delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
    eq(!running,'tab return stays paused');click('pause');pointer(el('throw'),'pointerup',5);pointer(el('throw'),'click',5);eq(!flight.throws,'stale tab click');
  });
  test('Paused Space Cadet Mode worksheets use the current coast and keep flight controls suspended',()=>{
    start(0,'Straight-Line',false,0,true);pause();freezeClock();
    click('openSpaceCadet');const notebook=el('spaceCadetNotebook');
    eq(notebook.open && !running && el('spaceCadetSteps').querySelectorAll('.spaceCadetAnswer[hidden]').length===4,'frozen worksheet opens unsolved');
    const givenBox=el('spaceCadetGivenTitle').parentElement.getBoundingClientRect();
    const workBox=el('spaceCadetWorkTitle').parentElement.getBoundingClientRect();
    eq(workBox.top>=givenBox.bottom && workBox.width===givenBox.width,'solutions span the whole worksheet below the givens');
    const components=el('spaceCadetGiven').querySelector('table').getBoundingClientRect();
    const scalars=el('spaceCadetGiven').querySelector('dl').getBoundingClientRect();
    eq(innerWidth>=850?scalars.left>=components.right:scalars.top>=components.bottom,'compact input groups pair or stack as space allows');
    const headings=el('spaceCadetSteps').querySelectorAll('h5 button');
    headings[2].click();click('spaceCadetNext');
    eq(headings[0].getAttribute('aria-expanded')==='true' && headings[1].getAttribute('aria-expanded')==='false' &&
      headings[2].getAttribute('aria-expanded')==='true','next opens the first closed heading');
    headings[2].click();eq(el('spaceCadetSteps').querySelectorAll('button[aria-expanded="true"]').length===1,'independent collapse');
    click('spaceCadetAll');eq(el('spaceCadetSteps').textContent.includes('−20.140') && el('spaceCadetSteps').textContent.includes('19.540'),'authored Story coast');
    keys('p');click('spaceCadetReset');eq(!running && flight.time===0 && !el('spaceCadetSteps').querySelector('button[aria-expanded="true"]'),'reset preserves the snapshot');
    notebook.close();eq(!el('openSpaceCadet').hidden && !running,'return to paused flight');
    start(4,'Orbital',true);pause();advance(20);freezeClock();click('openSpaceCadet');click('spaceCadetAll');
    eq(notebook.open && el('spaceCadetSteps').textContent.includes('relative orbital coast') && el('spaceCadetContext').textContent.includes('20.00 s'),'orbital debris at the pause epoch');
    notebook.close();
    start(4,'Straight-Line',true,0,false,null,{manual:true});pause();freezeClock();click('openSpaceCadet');
    eq(el('openSpaceCadet').hidden && !notebook.open && flight.manualThroughout,'Manual hides worksheet telemetry');
    for(const mode of ['Straight-Line','Orbital'])for(let i=0;i<6;i++){
      start(i,mode,false,0,false,null,{manual:false});pause();freezeClock();
      const before=JSON.stringify([flight.index,flight.mode,flight.seed,flight.pos,flight.time,flight.mask,flight.log,location.href]);
      click('openSpaceCadet');click('spaceCadetAll');
      eq(notebook.open && el('spaceCadetSteps').children.length>=4 && !/NaN|undefined|Infinity/.test(notebook.textContent),'complete worksheet '+i+' '+mode);
      eq(el('spaceCadetScenario').textContent===flight.initial.name && el('spaceCadetContext').textContent.includes(mode),'worksheet belongs to this flight');
      eq(!notebook.querySelector('select'),'worksheet cannot select another flight');
      const text=el('spaceCadetSteps').textContent;
      if(mode==='Straight-Line')eq(!/cos\(a\)|sin\(a\)|coupled pair/.test(text),'straight worksheet uses straight motion');
      if(i===3)eq(mode==='Orbital'?text.includes('det = BD + H²') && text.includes('y0 + 6(s − a)x0'):text.includes('Δv = e/T'),'active targeting law');
      notebook.close();
      eq(before===JSON.stringify([flight.index,flight.mode,flight.seed,flight.pos,flight.time,flight.mask,flight.log,location.href]),'return preserves flight and address');
    }
  });
  test('Space Cadet Mode follows throws and subsequent pauses in all twelve New flight combinations',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(let index=0;index<6;index++){
      configure(index,mode,'firm');advance(4);
      click('throw');advance(2);click('pause');
      const release=flight.log.releases[0],state=flight.pos;
      const checkRow=(row,vector,places)=>{
        [...row.cells].slice(1).forEach((cell,i)=>
          close(Number(cell.lastChild.textContent.replace('−','-')),Number(vector[i].toFixed(places))));
      };
      click('openSpaceCadet');
      let rows=el('spaceCadetGiven').querySelector('tbody').rows;
      if(index===1){
        checkRow(rows[0],release.before,6);checkRow(rows[1],release.dir,6);
        eq(/release · \d+\.\d+ s before the pause/.test(el('spaceCadetGivenTitle').textContent),'earlier release has a positive duration before the pause');
      }else{
        checkRow(rows[0],state.p,4);checkRow(rows[index===4?2:1],state.v,6);
      }
      el('spaceCadetNotebook').querySelector('.close').click();
      click('pause');advance(8);click('pause');click('openSpaceCadet');
      rows=el('spaceCadetGiven').querySelector('tbody').rows;
      if(index!==1)checkRow(rows[0],flight.pos.p,4);
      eq(el('spaceCadetContext').textContent.includes(flight.time.toFixed(2)+' s') &&
        el('spaceCadetScenario').textContent===flight.initial.name,'reopening uses the new timestamp and the same scenario');
      el('spaceCadetNotebook').close();
    }
  });
  test('Space Cadet Mode arithmetic carries the printed readings and distinguishes a fast entry from a later grab',()=>{
    const read=(i,mode,rule,state,time=0)=>{
      start(i,mode,rule);pause();freezeClock();flight.time=time;flight.pos=state;reseat();
      click('openSpaceCadet');click('spaceCadetAll');
      return el('spaceCadetSteps').textContent;
    };
    const nums=line=>Array.from(line.replaceAll('−','-').matchAll(/-?\d+\.\d+/g),m=>Number(m[0]));
    const arithmetic=()=>[...el('spaceCadetSteps').querySelectorAll('.arithmetic')].map(p=>p.textContent);
    read(0,'Straight-Line',false,{p:[8.34319,-7.053728,5],v:[0,.01675234,.009446]});
    const [vy,t,dy]=nums(arithmetic().find(str=>str.startsWith('Δy')));
    eq(Number((vy*t).toFixed(4))===dy,'multiply the displayed Y velocity');
    el('spaceCadetNotebook').close();
    read(2,'Straight-Line',true,{p:[11.3,-37.224878,0],v:[0,-.01858234,0]});
    for(const line of arithmetic().filter(str=>str.startsWith('Y face'))){
      const [h,q,u,result]=nums(line).slice(1);
      eq(Number(((h-q)/u).toFixed(2))===result,'divide by the displayed local velocity');
    }
    el('spaceCadetNotebook').close();
    const entry={p:[6,-1.6,0],v:[-.06,Math.sqrt(.120012**2-.06**2),0]};
    const approach=Flight.motion(entry,-12,'Orbital');
    const fast=read(2,'Orbital','firm',approach);
    eq(flight.forecast.hits.length>=2 && fast.includes('above the 0.120 m/s limit') && fast.includes('slows Tommi to the limit inside the bars'),'identify both events');
    el('spaceCadetNotebook').close();
    const inside=read(2,'Straight-Line',true,{p:[1,0,0],v:[0,.14,0]});
    eq(inside.includes('already inside') && inside.includes('inside the grab volume now') && inside.includes('Entire coast'),'inside and stationary local components');
    el('spaceCadetNotebook').close();
    const short=read(3,'Orbital',true,{p:[22,12,3],v:[.04,.02,.01]},599.6);
    eq(!short.includes('Find the correction') && el('spaceCadetGiven').textContent.includes('ends early at oxygen expiry'),'short remaining interval');
    el('spaceCadetNotebook').close();
    const miss=read(2,'Straight-Line',true,{p:[0,-35,12],v:[0,.04,0]});
    eq(miss.includes('After oxygen expiry') && miss.includes('Never inside') && miss.includes('Entire coast') &&
      miss.includes('How far off') && !miss.includes('Take their length'),'a late crossing and a stationary miss have different explanations');
    el('spaceCadetNotebook').close();
    const laterGrab=read(3,'Straight-Line',true,{p:[0,-15,0],v:[0,.07,0]});
    eq(laterGrab.includes('+191.43 s after the pause') && laterGrab.includes('That speed qualifies') &&
      !laterGrab.includes('Find the correction'),'a rescue beyond the 120-second exercise window needs no correction');
    el('spaceCadetNotebook').close();
    const correction=read(3,'Straight-Line',true,{p:[60,-45,24],v:[.04,-.02,0]});
    eq(correction.includes('ideal correction exceeds one throw') && correction.includes('One throw you can make') &&
      correction.includes('Tommi misses the grab volume through the deadline'),'an unaffordable ideal is followed by the actual single-throw result');
    el('spaceCadetNotebook').close();
  });
  test('Space Cadet Mode uses one flight clock for the same debris contact',()=>{
    for(const mode of ['Straight-Line','Orbital']){
      start(4,mode,false,0,false,null,{});pause();advance(12);
      setView(Flight.direction(-62,14));changePower(100);
      lastTime=performance.now()+1000; // Keep the release at exactly 12 flight seconds.
      throwTool();advance(11.458);freezeClock();
      const hit=flight.forecast.debris.hit;
      const clock='(flight time '+(flight.time-flight.age+hit.t).toFixed(2)+' s)';
      click('openSpaceCadet');
      const steps=el('spaceCadetSteps').children;
      eq(el('spaceCadetThreshold').textContent.includes(clock),'Any-speed header uses the flight contact time');
      eq(steps[2].textContent.includes(clock) && steps[3].textContent.includes(clock),'box check and result agree to the hundredth');
      if(mode==='Orbital')eq(steps[1].textContent.includes(clock),'orbital propagation uses the same event time');
      el('spaceCadetNotebook').close();
    }
  });
  test('Space Cadet Mode capture exercises apply the selected threshold independently of the flying coast',()=>{
    const notebook=el('spaceCadetNotebook'),notice=el('spaceCadetThreshold');
    function read(index,mode,rule,state){
      start(index,mode,rule,0,false,null,{manual:false});pause();freezeClock();
      flight.initial={...flight.initial,...state};flight.pos=state;
      if(index>=4)flight.debrisPieces=Debris.pieces.map((b,i)=>({...b,p:[i*40,8,0],v:[0,0,0]}));
      reseat();
      const forecast=flight.forecast,address=location.href;
      click('openSpaceCadet');click('spaceCadetAll');
      eq(notebook.open,'worksheet opens for this fixture');
      eq(el('spaceCadetContext').textContent.includes(Readout.capture(rule)),'actual flight rule stays visible');
      eq(flight.soft===rule && forecast===flight.forecast && address===location.href,'reading does not replace flight rule or forecast');
      const text=el('spaceCadetSteps').textContent;
      notebook.close();
      return text;
    }
    for(const mode of ['Straight-Line','Orbital'])for(const rule of [false,'firm',true])for(let i=0;i<6;i++){
      const text=read(i,mode,rule,{p:[0,-5,0],v:[0,.16,0]});
      const practice=rule===false && i!==1;
      eq(notice.hidden===!practice,'exercise notice for '+i+' '+mode+' '+rule);
      if(practice)eq(notice.textContent.includes(Readout.capture('firm')),'Firm explicitly named for Any-speed');
      if(i>=2)eq(el('spaceCadetGiven').textContent.includes(Readout.capture(rule||'firm')) ||
        text.includes(Readout.capture(rule||'firm')),'numeric exercise threshold appears in worksheet');
      if(mode==='Straight-Line' && i!==1){
        eq(text.includes('above the '+Flight.captureLimit(rule||'firm').toFixed(3)+' m/s limit'),'reject fast entry');
        if(!rule)eq(notice.firstElementChild.textContent.includes('secures the bars +21.25 s after the pause (flight time 21.25 s)') &&
          el('spaceCadetSteps').lastElementChild.textContent.includes('Hypothetical exercise'),'live capture leads and the separate Firm test comes last');
        if(i>=4)eq(text.includes('Cover contact'),'debris after the rejected entry still counts');
      }
    }
    for(const [rule,speed,qualifies] of [[false,.120,true],['firm',.120,true],[true,.080,true],[true,.100,false],['firm',.100,true],[false,.120001,false]]){
      const text=read(2,'Straight-Line',rule,{p:[0,-5,0],v:[0,speed,0]});
      const result=rule?text:el('spaceCadetSteps').lastElementChild.textContent;
      eq(result.includes(rule?'That speed qualifies':'within the Firm limit')===qualifies,'inclusive threshold '+rule+' at '+speed);
      if(speed===.120001)eq(text.includes('0.120001000 m/s, above'),'show enough precision to explain a near-threshold rejection');
    }
    read(0,'Straight-Line',false,{p:[20,-30,10],v:[.01,-.01,0]});
    eq(notice.hidden,'free coast has no capture exercise');
    const entry={p:[6,-1.6,0],v:[-.06,Math.sqrt(.120012**2-.06**2),0]};
    const later=read(2,'Orbital',false,Flight.motion(entry,-12,'Orbital'));
    eq(later.includes('slows Tommi to the limit inside the bars') && notice.firstElementChild.textContent.includes('Your Any-speed flight'),'recompute orbital threshold crossing beyond live grab');
    advance(15);
    eq(flight.done==='capture' && flight.time<13,'resumed Any-speed flight takes the earlier entry');
  });
  test('Flight controls highlight Begin flight, Resume and the post-flight New flight',()=>{
    const flag=el('paused'),button=el('pause');
    function check(label){
      const paused=label==='Resume';
      eq(button.textContent===label,'clock button reads '+label);
      eq((getComputedStyle(flag).display!=='none')===paused,'pause label visibility');
      eq((getComputedStyle(button).boxShadow!=='none')===(paused||label==='Begin flight'),'clock glow for '+label);
      eq((getComputedStyle(el('new')).boxShadow!=='none')===(label==='Debrief'),'header New flight glow for '+label);
      for(const canvas of [visor,aft]){
        eq((getComputedStyle(canvas).filter==='grayscale(1)')===paused,'camera '+canvas.id);
        const veil=getComputedStyle(canvas.parentElement,'::after');
        eq((veil.content!=='none')===paused,'bright veil '+canvas.id);
        if(paused)eq(veil.pointerEvents==='none','visor input passes through the overlay');
      }
      if(paused)eq(button.textContent==='Resume'&&parseFloat(getComputedStyle(flag).fontSize)>=28,'prominent pause label');
    }
    check('Begin flight');
    click('new');
    eq(getComputedStyle(el('setupForm').querySelector('[type="submit"]')).boxShadow!=='none','Begin flight glows in setup');
    el('setupForm').requestSubmit();check('Pause');keys('p');check('Resume');click('pause');check('Pause');
    enterLesson('storyEntry');check('Begin flight');click('away');click('throw');click('lessonAction');check('Resume');
    const r=visor.getBoundingClientRect(),midX=r.left+r.width/2,midY=r.top+r.height/2;
    const flagBox=flag.getBoundingClientRect();
    eq(!el('pausedLineup').hidden&&(flagBox.bottom<midY-8||flagBox.top>midY+8),'Story reticle stays clear');
    eq(document.elementFromPoint(midX,midY)===visor,'Story visor receives input');
    click('lessonAction');eq(flight.done==='capture','coast to debrief');check('Debrief');
    el('debrief').close();check('Debrief');
    click('new');el('setupForm').requestSubmit();check('Begin flight');
  });
  test('Wide visor, inset aft feed and nine-slot rack leave a clear aiming area',()=>{
    configure(0,'Straight-Line');scrollTo(0,0);
    const f=visor.getBoundingClientRect(),a=aft.closest('.aftPod').getBoundingClientRect();
    const stage=visor.closest('.hudStage').getBoundingClientRect();
    eq(f.width>=innerWidth*.92,'visor spans the cockpit');
    eq(a.top>=f.top&&a.right<=f.right&&a.bottom<=f.bottom,'aft feed contained by visor');
    close(a.top,f.top,1);close(a.left,f.left,1);
    eq(a.width>=Math.min(f.width*.25,525)-1&&a.width<=f.width*.42,'larger aft inset leaves the middle free');
    for(const [dx,dy] of [[0,0],[-18,0],[18,0],[0,-18],[0,18]]){
      eq(document.elementFromPoint(f.x+f.width/2+dx,f.y+f.height/2+dy)===visor,'reticle receives aim input');
    }
    const slots=[...el('tools').children].map(tool=>tool.getBoundingClientRect());
    eq(new Set(slots.map(s=>s.left)).size===3&&new Set(slots.map(s=>s.top)).size===3,'3 × 3 rack');
    const sidebar=el('coast').closest('.metrics'),rack=el('tools').closest('.pitchPod').getBoundingClientRect();
    const side=sidebar.getBoundingClientRect();
    close(rack.left,stage.left,1);close(rack.bottom,stage.bottom,1);
    close(side.top,stage.top,1);close(side.right,stage.right,1);
    eq(rack.top>=a.bottom&&a.right<=side.left&&rack.right<=side.left+1,'three corner panels clear each other');
    eq(side.height>side.width&&sidebar.contains(el('oxygen'))&&sidebar.contains(el('velX')),'tall combined instrument sidebar');
    for(const id of ['oxygen','coast','advice']){
      const node=el(id),bounds=node.getBoundingClientRect();
      eq(node.contains(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)),id+' visible above forward visor');
    }
    const button=el('throw'),size=button.getBoundingClientRect();
    for(const tool of rackOrder){
      click('tool'+tool);eq(button.textContent==='Throw','constant release label');
      close(button.getBoundingClientRect().width,size.width);close(button.getBoundingClientRect().height,size.height);
    }
    for(const canvas of [visor,aft]){
      Visor.render(canvas,yaw,pitch,flight,canvas===aft);
      const ctx=canvas.getContext('2d'),ratio=canvas.width/canvas.clientWidth;
      const pixels=ctx.getImageData(Math.round(canvas.width/2+5*ratio),Math.floor(canvas.height/2-2*ratio),Math.ceil(3*ratio),Math.ceil(4*ratio)).data;
      eq(pixels.some((v,i)=>i%4===0&&v<160&&pixels[i+1]>195&&pixels[i+2]>200),'bright cyan aiming mark in '+canvas.id);
    }
  });
  test('Instrument glass reveals the live scene while text and controls keep their opacity',()=>{
    configure(0,'Straight-Line');
    const pigment=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    function alpha(color){
      pigment.clearRect(0,0,1,1);pigment.fillStyle=color;pigment.fillRect(0,0,1,1);
      return pigment.getImageData(0,0,1,1).data[3]/255;
    }
    for(const selector of ['.metrics','.pitchPod','.tool[aria-pressed="false"]','.tool[aria-pressed="true"]']){
      const style=getComputedStyle(document.querySelector(selector));
      eq(alpha(style.backgroundColor)>0&&alpha(style.backgroundColor)<.8,selector+' transmits visor light');
      eq(alpha(style.borderLeftColor)<1&&style.opacity==='1',selector+' has a translucent edge and solid contents');
    }
    const released=el('tool'+selected);
    click('throw');
    const faded=Number(getComputedStyle(released).opacity);
    eq(released.disabled&&released.querySelector('small').textContent==='Released'&&faded>0&&faded<1,'released slot and its contents fade together');
    keys('p');
    eq(Number(getComputedStyle(released).opacity)===faded,'spent slot stays faded while paused');
    for(const slot of document.querySelectorAll('.tool:not(.spent)')){
      eq(slot.disabled&&getComputedStyle(slot).opacity==='1','paused inventory stays at full opacity');
    }
    keys('p');
    for(const node of [el('oxygen'),el('advice'),el('throw'),el('tool'+selected)]){
      eq(getComputedStyle(node).opacity==='1'&&alpha(getComputedStyle(node).color)===1,'solid control or label');
    }
    if(visorBackdrop.clientHeight){
      const glass=visorBackdrop.getBoundingClientRect(),rack=el('tools').getBoundingClientRect();
      function sample(azimuth){
        Visor.render(visor,azimuth,0,flight,false,visorBackdrop);
        const ratio=visorBackdrop.width/glass.width;
        return visorBackdrop.getContext('2d').getImageData(Math.floor((rack.left-glass.left)*ratio),
          Math.floor((rack.top-glass.top)*ratio),Math.floor(rack.width*ratio),Math.floor(rack.height*ratio)).data;
      }
      eq(visorBackdrop.clientHeight>visor.clientHeight&&rack.top>=visor.getBoundingClientRect().bottom,'rack overlays extended scene');
      const space=sample(0),earth=sample(180);
      eq(space.some((v,i)=>Math.abs(v-earth[i])>20),'scene under portrait rack follows the camera');
    }
  });
  test('Stars follow visor bearings, drift with the orbital frame and disappear behind Earth',()=>{
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;left:-1000px;width:640px;height:320px';
    document.body.append(canvas);
    try{
      const ctx=canvas.getContext('2d'),paint=ctx.fillRect.bind(ctx);
      let points;
      ctx.fillRect=(x,y,w,h)=>{
        if(w===h&&w>=1.24&&w<1.84)points.set(w,[x+w/2,y+h/2]);
        paint(x,y,w,h);
      };
      function look(az,el,time=0,small=false){
        points=new Map();
        Visor.render(canvas,az,el,{...flight,mode:'Orbital',time,objects:[]},small);
        return points;
      }
      for(const small of [false,true]){
        const initial=look(0,0,0,small),dragged=look(8,5,0,small);
        eq(initial.size>8&&initial.size<160,'sparse sky');
        const [size,xy]=[...initial].find(([key])=>dragged.has(key));
        const camera=Visor.camera([0,0,0],0,0,640,320,small);
        const ray=Flight.add(camera.forward,Flight.add(scale(camera.right,(xy[0]-320)/camera.f),scale(camera.up,(160-xy[1])/camera.f)));
        const turned=Visor.camera([0,0,0],8,5,640,320,small);
        const expected=turned.screen(turned.local(ray));
        dragged.get(size).forEach((v,i)=>close(v,expected[i]));
        const orbital=look(-60*Flight.n/Flight.rad,0,60,small);
        orbital.get(size).forEach((v,i)=>close(v,xy[i]));
        eq(look(180,0,0,small).size===0,'Earth occludes the starfield');
      }
    }finally{canvas.remove();}
  });
  test('Fractional display scale repaints every pixel along the visor edges',()=>{
    const canvas=document.createElement('canvas'),backdrop=document.createElement('canvas');
    // Odd logical dimensions put the bottom and right edges on half pixels.
    const density=Object.getOwnPropertyDescriptor(window,'devicePixelRatio');
    try{
      Object.defineProperty(window,'devicePixelRatio',{configurable:true,value:1.5});
      for(const [surface,height] of [[canvas,261],[backdrop,303]]){
        surface.style.cssText='position:fixed;left:-1000px;top:0;width:451px;height:'+height+'px';
        document.body.append(surface);
      }
      for(const extended of [false,true]){
        const surface=extended?backdrop:canvas;
        const render=()=>Visor.render(canvas,127.06,-18.8,flight,false,extended?backdrop:null);
        render();
        const ctx=surface.getContext('2d'),width=surface.width,height=surface.height;
        const transform=ctx.getTransform();
        close(transform.a*surface.clientWidth,width,.0001);
        close(transform.d*surface.clientHeight,height,.0001);
        const edge=color=>{
          ctx.save();ctx.resetTransform();ctx.fillStyle=color;ctx.fillRect(0,0,width,height);ctx.restore();
          render();
          return [...ctx.getImageData(0,height-1,width,1).data,...ctx.getImageData(width-1,0,1,height).data];
        };
        const red=edge('#f00'),blue=edge('#00f');
        eq(red.every((c,i)=>c===blue[i]),'edges are independent of the previous frame');
      }
    }finally{
      canvas.remove();backdrop.remove();
      if(density)Object.defineProperty(window,'devicePixelRatio',density);else delete window.devicePixelRatio;
    }
  });
  test('Both lenses sample the native city lights and aurora at the correct bearings',()=>{
    const image=el('earthArt'),source=document.createElement('canvas');
    source.width=image.naturalWidth;source.height=image.naturalHeight;
    eq(source.width===2048&&source.height===512,'embedded wraparound Earth panorama loaded');
    const reference=source.getContext('2d',{willReadFrequently:true});reference.drawImage(image,0,0);
    const target=document.createElement('canvas');target.width=451;target.height=261;
    const ctx=target.getContext('2d',{willReadFrequently:true});
    const colors=[];
    // The first pair looks at opposite sides of the former mirror axis. Only
    // one direction contains a bright curtain. The last two straddle the wrap.
    for(const [sx,sy] of [[489,215],[2*(.28*2048-.5)-489,215],[429.25,345],[1442,318],[2047.25,252],[-.25,252]]){
      const u=(sx+.5)/source.width,v=(sy+.5)/source.height;
      const polar=(66-(v-.494)/.021)*Flight.rad,longitude=(u-.28)*2*Math.PI;
      const ray=[-Math.cos(polar),Math.sin(polar)*Math.cos(longitude),Math.sin(polar)*Math.sin(longitude)];
      const [az,elevation]=Flight.angles(ray),ix=Math.floor(sx),iy=Math.floor(sy);
      const column=x=>reference.getImageData((x+source.width)%source.width,iy,1,2).data;
      const left=column(ix),right=column(ix+1),fx=sx-ix,fy=sy-iy;
      for(const small of [false,true]){
        // The forward lens on a phone can end part-way down the background.
        const lensHeight=small?261:181,centerY=lensHeight/2;
        const camera=Visor.camera([0,0,0],az,elevation,451,lensHeight,small);
        EarthSky.draw(ctx,451,261,centerY,camera);
        const actual=ctx.getImageData(225,Math.floor(centerY),1,1).data;
        if(!small)colors.push(actual);
        for(let k=0;k<3;k++){
          const top=(1-fx)*left[k]+fx*right[k],bottom=(1-fx)*left[4+k]+fx*right[4+k];
          const expected=(1-fy)*top+fy*bottom;
          close(actual[k],expected,6);
        }
      }
    }
    eq(colors[1][0]-colors[0][0]>80 && colors[1][0]>2*colors[1][1],'opposite azimuths resolve the red auroral curtain');
    for(let k=0;k<3;k++)close(colors.at(-1)[k],colors.at(-2)[k],6);
  });
  test('Reserve frost, breath and the recovery palette follow flight events',()=>{
    configure(0,'Straight-Line',false,true);
    flight.time=flight.limit-120;instruments();
    const deck=el('flightDeck');
    eq(!deck.classList.contains('low-air'),'two full minutes remains normal');
    flight.time+=.1;instruments();
    eq(deck.classList.contains('low-air') && el('oxygenLabel').textContent==='Low oxygen','warning has a text cue');
    const c=Storm.fog.getContext('2d');
    eq(c.getImageData(96,96,1,1).data[3]===0 && c.getImageData(0,0,1,1).data[3]>100,'transparent center and condensed edges');
    flight.visualTime=5;click('throw');
    eq(flight.breathAt===5,'accepted release starts a breath');
    advance(130);
    eq(!flight.rescued && !deck.classList.contains('visor-cracked'),'oxygen loss starts in emergency light');
    updateLossDebrief(lossDebriefAt);
    eq(flight.rescued && deck.classList.contains('has-rescue') && el('debrief').open,'rescue restores the scene with its epilogue');
    function curtain(image){
      const surface=document.createElement('canvas');surface.width=surface.height=1;
      const context=surface.getContext('2d');
      context.drawImage(image,657,215,1,1,0,0,1,1);return context.getImageData(0,0,1,1).data;
    }
    const storm=curtain(el('earthArt')),calm=curtain(el('calmEarthArt'));
    eq(storm[0]>storm[1]*2 && calm[1]>calm[0]*1.5,'the two embedded skies resolve red and green at the same bearing');
    click('retry');
    eq(!flight.rescued && !deck.classList.contains('has-rescue') && !deck.classList.contains('low-air') && flight.breathAt<0,'retry clears rescue and frost');
  });
  test('Pressing, dragging and releasing keep Earth detail at a matching bearing',()=>{
    configure(0,'Straight-Line',false,true);
    function snapshot(){
      paintVisors();
      return [visor,aft].map(canvas=>{
        const w=Math.floor(canvas.width/2),h=Math.floor(canvas.height/2);
        return canvas.getContext('2d').getImageData(Math.floor(w/2),Math.floor(h/2),w,h).data;
      });
    }
    const equal=(a,b)=>a.every((pixels,i)=>pixels.every((v,k)=>v===b[i][k]));
    for(const heading of [134.66,314.66]){
      setView(Flight.direction(heading,heading<180?35.4:-35.4));
      const initial=snapshot();
      pointer(visor,'pointerdown',7,40,40);eq(equal(initial,snapshot()),'press holds the same detail');
      pointer(visor,'pointermove',7,56,44);const turned=snapshot();
      eq(!equal(initial,turned),'drag changes the view');
      pointer(visor,'pointerup',7,56,44);eq(equal(turned,snapshot()),'release preserves the moving image');
      keys('ArrowLeft');const aimed=snapshot();
      visor.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowLeft',bubbles:true}));
      eq(equal(aimed,snapshot()),'keyup preserves the moving image');
    }
  });
  test('Cockpit rectangles, hit targets and keyboard focus',()=>{
    configure(0,'Straight-Line',true);scrollTo(0,0);
    for(const id of ['forward','aft','tool0','tool1','tool2','tool3','tool4','tool5','tool6','tool7','tool8','clockRate','power','throw','coast','advice','speedGauge','speedRef','pause']){
      const node=el(id),r=node.getBoundingClientRect();
      if(['forward','tool0','power','throw','advice'].includes(id))rects[id]=[r.x,r.y,r.width,r.height].map(Math.round);
      eq(r.width>=24&&r.height>0&&r.left>=0&&r.right<=innerWidth+.01&&r.top>=0&&r.bottom<=innerHeight+.01,id+' viewport '+JSON.stringify(r));
      if(!['aft','coast','advice','speedGauge','speedRef'].includes(id)){
        eq(r.height>=24&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),id+' hit target');
        node.focus();eq(document.activeElement===node&&scrollY===0,id+' keyboard focus scroll');
      }
    }
    eq(document.documentElement.scrollWidth<=innerWidth,'horizontal overflow');
    click('tool2');keys('ArrowLeft');set('power',73);click('throw');instruments();
    eq(el('tool2').disabled&&el('tool2').textContent.includes('Released')&&el('budget').textContent.includes(Flight.budgets[flight.mask].toFixed(3)),'rack budget');
    eq(el('advice').getBoundingClientRect().bottom<=innerHeight&&scrollY===0,'read coast');
  });
  test('Preview follows the selected release and agrees with both flight models',()=>{
    const toggle=el('showPreview');
    eq(!toggle.checked&&!predictThrow(),'preview defaults off');
    click('showPreview');
    try{
      for(const mode of ['Straight-Line','Orbital']){
        configure(0,mode,true,true);click('away');
        const committed=flight.forecast,rack=flight.mask,heavy=predictThrow();
        click('tool6');const light=predictThrow();
        eq(norm(sub(light.pos.v,flight.pos.v))<norm(sub(heavy.pos.v,flight.pos.v)),'selected mass');
        eq(el('power').step==='5'&&el('power').list.options.length===19&&power===95,'19-stop range starts at 95%');
        set('power',43);const low=predictThrow();
        eq(power===45&&el('powerValue').textContent==='45%','range input snaps before release');
        close(norm(sub(low.pos.v,flight.pos.v))/norm(sub(light.pos.v,flight.pos.v)),45/95);
        keys('ArrowLeft');eq(norm(sub(predictThrow().pos.v,low.pos.v))>1e-6,'reticle heading');
        click('tool5');changePower(96);click('away');
        const preview=predictThrow();
        paintVisors();eq(!el('previewResult').hidden&&el('previewResult').textContent==='Throw preview · '+describePreview(preview),'labeled throw forecast');
        eq(flight.forecast===committed&&flight.mask===rack&&!flight.throws&&!flight.log.releases.length,'no simulated release committed');
        click('throw');
        eq(JSON.stringify(flight.forecast)===JSON.stringify(preview.forecast),'full sampled coast, entries and nearest pass match');
        eq(flight.log.releases.length===1&&flight.log.releases[0].power===95&&norm(sub(flight.pos.v,preview.pos.v))<1e-10,'logged stop and real recoil match');
        advance(20);const later=predictThrow();
        eq(later.forecast.path.at(-1).t===flight.limit-flight.time,'uses remaining oxygen');
        eq(norm(sub(later.anchor.p,flight.pos.p))<1e-10,'starts from current position');
      }
      configure(0,'Orbital',true);keys('p');
      const freeze=predictThrow();keys('ArrowUp');click('tool6');set('power',35);
      eq(JSON.stringify(freeze.anchor)===JSON.stringify(predictThrow().anchor)&&!flight.throws,'manual pause still locks aim and release');
      flight.mask=0;selected=-1;updateRack();paintVisors();
      eq(toggle.disabled&&el('previewResult').hidden&&!predictThrow(),'empty rack clears preview');
    }finally{
      configure(0,'Straight-Line');if(toggle.checked)click('showPreview');paintVisors();
    }
  });
  test('Accelerated Dodgeball approaches keep the preview on the suit in both visors',()=>{
    // One simulated second between paints is a 30 Hz visor at 30x.
    const approaches=[
      {mode:'Orbital',first:[-35,25],look:[88,-30],tool:0,power:95,time:520,aft:false},
      {mode:'Orbital',first:[-35,25],look:[95,-23],tool:4,power:90,time:490,aft:true},
      {mode:'Straight-Line',first:[-59,28],look:[102,-31],tool:7,power:95,time:448,aft:false},
      {mode:'Straight-Line',first:[-59,28],look:[-94,28],tool:4,power:95,time:472,aft:true}
    ];
    for(const run of approaches){
      start(4,run.mode,false,0,false,null,{preview:true,coach:false});pause();
      setView(Flight.direction(...run.first));throwTool();
      advance(run.time-flight.time);
      setView(Flight.direction(...run.look));choose(run.tool);changePower(run.power);setClockStop(3);
      const [w,h]=run.aft?[402,196]:[1393,713];
      let lastAngle=null;
      for(let i=0;i<30;i++){
        const preview=predictThrow();
        close(norm(sub(preview.anchor.p,flight.pos.p)),0);
        close(preview.forecast.path.at(-1).t,flight.limit-flight.time);
        eq(!preview.forecast.debris.hit,'clear of debris on final approach');
        const cam=Visor.camera(flight.pos.p,yaw+(run.aft?180:0),run.aft?-pitch:pitch,w,h,run.aft,true);
        const {visible,heads}=Visor.courseGlyphs(cam,preview,w,h);
        eq(visible,'preview stays in the lens');
        if(run.mode==='Straight-Line'){
          eq(!heads.length,'straight coast keeps its end-on diamond');
        }else{
          eq(heads.length,'orbital arrow stays visible');
          const angle=heads[0].angle;
          if(lastAngle!==null)eq(Math.cos(angle-lastAngle)>.95,'orbital arrow turns smoothly between paints');
          lastAngle=angle;
        }
        advance(1);
      }
    }
  });
  test('Random Dodgeball preview tracks a moving suit and edits to a paused throw',()=>{
    start(5,'Orbital','firm',2560,true,null,{preview:true,coach:false});
    pause();
    const opening=predictThrow();
    advance(.25);pause();
    const coast=predictThrow();
    close(norm(sub(coast.anchor.p,flight.pos.p)),0);
    eq(coast!==opening && predictThrow()===coast,'reuse only for an unchanged preview');
    choose(0);const light=predictThrow();
    changePower(40);const low=predictThrow();
    setView(Flight.direction(33,-12));const aimed=predictThrow();
    for(const [a,b] of [[coast,light],[light,low],[low,aimed]])eq(norm(sub(a.anchor.v,b.anchor.v))>1e-6,'updated recoil');
    throwTool();
    eq(JSON.stringify(aimed.forecast)===JSON.stringify(flight.forecast),'release matches station and debris predictions');
  });
  test('Violet preview projects into either lens with depth and a distinct end-on mark',()=>{
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;left:-1000px;width:640px;height:320px';
    document.body.append(canvas);
    const ctx=canvas.getContext('2d'),stroke=ctx.stroke,fillText=ctx.fillText;
    let strokes=[],captions=[];
    ctx.stroke=function(){
      if(typeof this.strokeStyle!=='string')return stroke.call(this);
      const ink=this.strokeStyle,red=parseInt(ink.slice(1,3),16),green=parseInt(ink.slice(3,5),16),blue=parseInt(ink.slice(5,7),16);
      if(blue>red&&red>green+20&&green>=117)strokes.push([this.lineWidth,ink,this.getLineDash().length]);
      stroke.call(this);
    };
    ctx.fillText=function(...args){captions.push(args[0]);fillText.apply(this,args);};
    try{
      click('showPreview');
      for(const mode of ['Straight-Line','Orbital']){
        configure(0,mode,false,true);click('away');const path=predictThrow();
        const [az,elevation]=Flight.angles(path.pos.v);
        for(const small of [false,true]){
          strokes=[];captions=[];
          Visor.render(canvas,az,elevation,flight,small,null,path);
          eq(strokes.length>0&&strokes.every(s=>s[2]===0),'solid violet path');
          eq(new Set(strokes.map(s=>s[0])).size>2&&new Set(strokes.map(s=>s[1])).size>2,'weight and brightness vary with range');
          if(mode==='Straight-Line')eq(captions.includes('AFTER THROW'),'distinct end-on diamond caption');
          captions=[];Visor.render(canvas,az+180,-elevation,flight,small,null,path);
          eq((small?captions.includes('PREVIEW FORWARD'):captions.some(s=>s.startsWith('AFT · ') && s.includes('Preview'))),'opposite lens shows the preview bearing');
          strokes=[];Visor.render(canvas,az,elevation,flight,small);
          eq(!strokes.length,'violet disappears when preview is off');
        }
      }
    }finally{canvas.remove();if(el('showPreview').checked)click('showPreview');}
  });
  test('Coast and Preview endpoints stay legible together on a narrow grayscale visor',()=>{
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;left:-1000px;width:240px;height:140px;filter:grayscale(1)';
    document.body.append(canvas);
    const ctx=canvas.getContext('2d'),draw=ctx.fillText;
    let words=[];
    ctx.fillText=function(name,x,y){words.push({name,x,y});draw.call(this,name,x,y);};
    try{
      fixture('Straight-Line',true,[16,-25,0],[0,.14,0]);advance(1);
      click('showPreview');choose(0);changePower(35);
      const [az,elev]=Flight.angles(flight.pos.v);
      for(const offset of [0,40]){
        setView(Flight.direction(az+offset,elev));
        const preview=predictThrow();
        for(const small of [false,true]){
          words=[];Visor.render(canvas,az,elev,flight,small,null,preview);
          const coast=words.find(p=>p.name==='Coast'),next=words.find(p=>p.name==='Preview');
          eq(coast && next,'both paths named');
          eq(Math.abs(coast.y-next.y)>=15 || Math.abs(coast.x-next.x)>=48,'both names readable at a shared or nearby endpoint');
        }
      }
      words=[];Visor.render(canvas,az,elev,flight);
      eq(!words.some(p=>p.name==='Preview'),'no hypothetical label with preview off');
      words=[];Visor.render(canvas,az+180,-elev,flight,false,null,predictThrow());
      eq(!words.some(p=>['Preview','Coast'].includes(p.name)),'off-screen endpoints keep directional cues');
      // These two Orbital arcs cross high in the visor, then finish close together.
      canvas.style.width='360px';canvas.style.height='180px';
      start(0,'Orbital',false,0,false,null,{preview:true});click('pause');advance(1);
      setView(Flight.direction(-55,0));choose(0);changePower(15);
      const trial=predictThrow(),cam=Visor.camera(flight.pos.p,yaw,pitch,360,180,false);
      words=[];Visor.render(canvas,yaw,pitch,flight,false,null,trial);
      for(const [name,state] of [['Coast',flight],['Preview',trial]]){
        const end=state.forecast.hits[0]||state.forecast.path.at(-1);
        const [x,y]=cam.screen(cam.world(end.p)),caption=words.find(p=>p.name===name);
        eq(caption && Math.hypot(caption.x-x,caption.y-y)<65,'name stays by the endpoint beyond the crossing');
      }
    }finally{canvas.remove();}
  });
  test('Each thrown tool matches its rack silhouette in both lenses, including off-axis',()=>{
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;left:-2000px;width:640px;height:320px';document.body.append(canvas);
    const ctx=canvas.getContext('2d'),draw=ctx.drawImage;
    let draws=[];
    ctx.drawImage=function(image,x,y,w,h){
      if(arguments.length===5&&image.width===160&&image.height===112){
        const transform=this.getTransform(),density=canvas.width/canvas.clientWidth;
        const center=transform.transformPoint({x:x+w/2,y:y+h/2});
        draws.push({image,x:center.x/density-w/2,y:center.y/density-h/2,w,h});
      }
      return draw.apply(this,arguments);
    };
    function view(az,elv,small){draws=[];Visor.render(canvas,az,elv,flight,small);return draws;}
    try{
      for(const [i,g] of Flight.gear.entries()){
        start(0,'Straight-Line',false,0,true);click('away');choose(i);click('throw');
        const obj=flight.objects[0],atHand=view(yaw,pitch,false)[0];
        eq(obj.tool===i&&atHand&&atHand.y+atHand.h/2>canvas.clientHeight/2,'leaves the hand below the reticle');
        const image=atHand.image,rack=el('tool'+i).querySelector('canvas');
        const raster=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const pixels=raster(rack);eq(raster(image).every((v,j)=>v===pixels[j]),g.name+' uses its own rack art');
        close(atHand.w/atHand.h,image.width/image.height);
        eq(!view(yaw+180,-pitch,true).length,'in front of the suit only');
        const side=view(yaw+12,pitch,false)[0],aftView=view(yaw,pitch,true)[0];
        eq(side&&aftView&&Math.abs(side.x-atHand.x)>5,'world position follows camera bearing');
        eq(aftView.image===image&&side.image===image,'same cached bitmap for either lens');
        close(side.w/side.h,image.width/image.height);close(aftView.w/aftView.h,image.width/image.height);
      }
    }finally{canvas.remove();}
  });
  test('Real release speed sets sprite recession, fade and retirement',()=>{
    for(const mode of ['Straight-Line','Orbital']){
      const samples=[];
      for(const power of [10,100]){
        start(0,mode,false,0,true);click('away');choose(4);set('power',power);click('throw');
        advance(3);
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        const cam=Visor.camera(flight.pos.p,yaw,pitch,640,320,false),obj=flight.objects[0];
        let measured;
        ctx.drawImage=function(image,x,y,w){measured={w,alpha:this.globalAlpha,range:obj.range};};
        Equipment.draw(ctx,cam,640,320,flight.objects,false);samples.push(measured);
        click('pause');const position=obj.p.slice();sync(lastTime+300);
        close(norm(sub(position,obj.p)),0);click('pause');
        advance(12);eq(flight.objects.length===(power===10?1:0),'only the distant copy retires');
        eq(flight.log.releases.length===1&&flight.log.releases[0].tool===4,'complete flight record survives');
      }
      eq(samples[0].range<samples[1].range&&samples[0].w>samples[1].w&&samples[0].alpha>samples[1].alpha,'gentler toss stays larger and brighter');
    }
  });
  test('Tool visuals sweep hull and panels at speed and fly through empty gaps',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(const [x,z,open] of [[0,-2.5,false],[4,3.4,false],[2.3,1.4,true]]){
      const state={mode,time:0,pos:{p:[x,-6,z],v:[0,0,0]},objects:[]};
      Equipment.launch(state,4,100,orientation(90,0));eq(state.objects.length===1,'launch clear of structure');
      state.time=3;Equipment.advance(state);
      eq(state.objects.length===Number(open),'swept geometry at '+[mode,x,z]);
      if(open)eq(!state.objects[0].hidden,'unobstructed sight through the gap');
      state.time=30;Equipment.advance(state);eq(!state.objects.length,'no distant or retired visual returns');
    }
  });
  test('Station gradients and amber markings read in both lenses and distant grid lines drop away',()=>{
    const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;left:-2000px;width:640px;height:360px';
    document.body.append(canvas);
    const ctx=canvas.getContext('2d'),stroke=ctx.stroke,fill=ctx.fill,gradient=ctx.createLinearGradient;
    let grid,bands,gradients;
    ctx.stroke=function(){if(this.strokeStyle==='#c27e5f'||this.strokeStyle==='#79514a')grid++;stroke.call(this);};
    ctx.fill=function(){if(this.fillStyle==='#d39c48')bands++;fill.call(this);};
    ctx.createLinearGradient=function(...args){gradients++;return gradient.apply(this,args);};
    try{
      for(const small of [false,true])for(const far of [false,true]){
        flight.pos.p=Flight.scale([7,-18,8],far?120:1);const [az,elv]=Flight.angles(stationDirection());
        grid=bands=gradients=0;Visor.render(canvas,az,elv,flight,small);
        eq(far?grid===0:grid>0,'panel subdivisions depend on projected spacing');
        if(!far)eq(gradients>0&&bands>=2,'shading and marked end visible');
      }
    }finally{canvas.remove();}
  });
  test('Both visors paint the nearest station part across joints and overlapping silhouettes',()=>{
    const w=600,h=248,canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;left:-2000px;width:'+w+'px;height:'+h+'px';
    document.body.append(canvas);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const paint=Station.forEachVisibleFace,colors=new Map();
    const partColor=i=>((i+1)*0x45d9f3)&0xffffff;
    Station.parts.forEach((part,i)=>{
      const color='#'+partColor(i).toString(16).padStart(6,'0');
      for(const solid of [part,...(part.fracture?.slices??[])])for(const f of solid.faces)colors.set(f,color);
    });
    let raster;
    try{
      // Give each component an opaque ID in the production drawing path. Read
      // it before the transparent capture envelope and HUD are superimposed.
      Station.forEachVisibleFace=(eye,draw,damaged)=>{
        ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
        paint(eye,(f,skin)=>draw({...f,color:colors.get(f),edge:colors.get(f),lines:[],tones:null,grid:null,stripes:null,eye:null},
          skin && {...skin,marks:[],scorch:[]}),damaged);
        raster=ctx.getImageData(0,0,canvas.width,canvas.height);
      };
      const opening=Flight.opening(0,0,false);
      const approach=(time,v)=>Flight.add(opening.p,Flight.scale(v,time));
      const v1=[-.0271,.0548,-.0155],v2=[-.0503,.0859,-.0063];
      const poses=[
        [approach(391,v1),133.86,-15],[approach(247,v1),109.26,-16.8],
        [approach(30,v2),102.86,-18.8],[approach(64,v2),73.46,-17.6],
        [[-9,15,-6],-58,18],[[3,.1,12],182,-68],[[1.2,-1.9,1.4],130,-16],
        ...[[5,-12,4],[-3,12,3]].map(p=>[p,...Flight.angles(Flight.scale(p,-1)),true])
      ];
      let overlaps=0;
      for(const [p,az,elevation,torn] of poses)for(const small of [false,true]){
        const state={...flight,pos:{...flight.pos,p},debrisPieces:torn?Debris.pieces:null};
        Visor.render(canvas,az,elevation,state,small);
        const cam=Visor.camera(p,az,elevation,w,h,small),density=canvas.width/w;
        const solids=Station.parts.flatMap((part,i)=>(torn && part.fracture?part.fracture.slices:[part]).map(s=>({
          id:partColor(i),planes:s.faces.map(f=>[f.normal,f.plane-Flight.dot(f.normal,p)])
        })));
        let checked=0;
        const pixel=(x,y)=>{
          const k=(y*raster.width+x)*4,data=raster.data;
          return (data[k]<<16)|(data[k+1]<<8)|data[k+2];
        };
        for(let y=3;y<raster.height-2;y+=7)for(let x=3;x<raster.width-2;x+=7){
          const seen=pixel(x,y);
          if([pixel(x-1,y),pixel(x+1,y),pixel(x,y-1),pixel(x,y+1)].some(v=>v!==seen))continue;
          const u=((x+.5)/density-w/2)/cam.f,v=(h/2-(y+.5)/density)/cam.f;
          const ray=Flight.add(cam.forward,Flight.add(Flight.scale(cam.right,u),Flight.scale(cam.up,v)));
          let nearest=Infinity,id=0,hits=0;
          // Independent ray/convex-solid intersection, with no draw ordering.
          for(const {id:color,planes:faces} of solids){
            let enter=-Infinity,exit=Infinity;
            for(const [normal,gap] of faces){
              const rate=Flight.dot(normal,ray);
              if(Math.abs(rate)<1e-10){if(gap<0){exit=-Infinity;break;}}
              else if(rate<0)enter=Math.max(enter,gap/rate);
              else exit=Math.min(exit,gap/rate);
              if(enter>exit)break;
            }
            if(enter>=.09 && enter<exit){
              hits++;
              if(enter<nearest){nearest=enter;id=color;}
            }
          }
          if(hits>1)overlaps++;
          if(hits)checked++;
          eq(seen===id,'station depth at '+[x,y,az,small]+': raster '+seen+' vs ray '+id);
        }
        eq(checked>5,'camera actually sees the assembly');
      }
      eq(overlaps>100,'checked rays cross multiple components');
    }finally{Station.forEachVisibleFace=paint;canvas.remove();}
  });
  test('Each mounted pupil tracks across its own face in both lenses',()=>{
    const canvas=document.createElement('canvas'),w=560,h=400;
    canvas.style.cssText='position:fixed;left:-2000px;width:560px;height:400px';document.body.append(canvas);
    const ctx=canvas.getContext('2d',{willReadFrequently:true}),pose=Flight.poses.at(-1);
    try{
      for(const side of [-1,1])for(const x of [-9,9])for(const small of [false,true]){
        const local=[x,8*side,1],p=pose.world(local),y=side*1.26;
        const state={...flight,pose,pos:{...flight.pos,p},sightOnly:true};
        const aim=Flight.angles(Flight.sub(pose.world([0,0,1.6]),p));
        Visor.render(canvas,...aim,state,small);
        const cam=Visor.camera(p,...aim,w,h,small),look=Flight.unit(Flight.sub(local,[0,y,0]));
        const sample=offset=>{
          const target=pose.world([.84*(.21*look[0]+offset*Math.sign(x)),y,.84*.21*look[2]]);
          const [u,v]=cam.screen(cam.world(target));
          return ctx.getImageData(Math.floor(u*canvas.width/w),Math.floor(v*canvas.height/h),1,1).data;
        };
        const pupil=sample(.12),iris=sample(-.33);
        eq(pupil[0]<66 && pupil[1]<50 && iris[0]>200 && iris[1]>85,'tracked pupil and lit iris at '+[side,x,small]);
      }
    }finally{canvas.remove();}
  });
  test('Story bearings, paused lineup and historical battery',()=>{
    for(const mode of ['Straight-Line','Orbital']){
      configure(0,mode,false,true);eq(!running&&!started&&!el('assists').hidden,'Story staged');
      click('away');click('throw');eq(running&&flight.throws===1,'release starts Story');keys('p');
      keys('ArrowLeft');click('prograde');close(dot(Flight.direction(yaw,pitch),unit(flight.pos.v)),1);
      if(mode==='Straight-Line'){close(flight.forecast.hits[0].t,358.82173,.001);advance(flight.limit);eq(flight.done==='capture','baseline contact');click('retry');}
      else{close(flight.forecast.near.d,4.51749,.001);click('throw');eq(running&&flight.throws===2,'paused release resumes');}
    }
  });
  test('Story reloads every tool at full-rack mass and records the entire flight',()=>{
    for(const mode of ['Straight-Line','Orbital']){
      configure(3,mode,true,true);click('toStation');set('power',65);
      const mass=el('suitMass').textContent;
      for(const tool of rackOrder){
        click('tool'+tool);
        for(let j=0;j<3;j++){
          const before=flight.anchor,coastStart=flight.time-flight.age;
          click('throw');
          const r=flight.log.releases.at(-1),v=Flight.motion(before,r.time-coastStart,mode).v;
          close(norm(sub(v,r.v)),Flight.impulse(tool,Flight.fullRack)*.65,1e-8);
          eq(r.tool===tool&&selected===tool&&flight.mask===Flight.fullRack,'same tool ready');
          eq(el('suitMass').textContent===mass&&el('budget').textContent.includes('Unlimited'),'fixed mass and reload readout');
          eq(rackOrder.every(i=>!el('tool'+i).disabled)&&flight.checkAt===null&&running,'all nine slots live');
          advance(.5);
        }
        keys('ArrowLeft');
      }
      eq(flight.throws===27&&flight.log.releases.length===27,'all actual pitches logged');
      tick(600,30);eq(flight.done==='oxygen','clock ran through to oxygen expiry');
      completeLossTransition();click('viewLog');
      eq(el('logThrows').children.length===27&&el('logSummary').textContent.includes('27 throws'),'full release record');
      for(const svg of el('logPanes').querySelectorAll('svg')){
        eq(svg.querySelectorAll('polyline').length===28,'all coasts plotted');
        eq(svg.querySelectorAll('.releaseDot,.releaseMark').length===27,'every release marked');
      }
      el('flightLog').close();click('openShareCard');
      const art=el('cardArt');
      eq(art.textContent.includes('27 throws')&&art.textContent.includes('+18 more throws in flight log'),'compact overflow line and actual count');
      eq(art.querySelectorAll('.cardPlot').length===2,'two flight projections');
      for(const chart of art.querySelectorAll('.cardPlot')){
        eq(chart.querySelectorAll('.releaseMark').length===9&&chart.querySelectorAll('polyline').length===28,'first nine callouts on the complete track');
        eq(chart.querySelectorAll('.releaseDot').length===18,'later releases remain on both charts');
      }
      for(const length of [0,1,5,6,9,10,27]){
        const short={...flight,log:{...flight.log,releases:flight.log.releases.slice(0,length)}};
        const svg=new DOMParser().parseFromString(FlightLog.card(short),'image/svg+xml').documentElement;
        const rows=[...svg.querySelectorAll('.cardRelease')];
        eq(rows.length===Math.min(length,9),'one detail row per numbered release');
        eq(svg.textContent.includes('in flight log')===(length>9),'overflow starts on throw ten');
        eq(svg.textContent.includes('No tools released')===(length===0),'zero-throw flight');
        rows.forEach((row,i)=>eq(row.querySelector('text').textContent===String(i+1),'record reading order'));
      }
      el('shareCard').close();click('retry');
      eq(flight.story&&flight.throws===0&&el('budget').textContent.includes('Unlimited'),'retry resets history and keeps Story rules');
    }
  });
  test('Story can turn a long outward flight into a rescue with the same tool',()=>{
    configure(0,'Straight-Line',false,true);
    const originalGap=Flight.clearance(flight.pos.p);
    click('toStation');click('tool4');set('power',30);
    for(let i=0;i<6;i++){click('throw');advance(2);}
    eq(Flight.clearance(flight.pos.p)>originalGap&&!flight.forecast.hits.length,'six outward throws open the gap');
    click('away');set('power',60);
    for(let i=0;i<7;i++){click('throw');advance(.5);}
    const hit=flight.forecast.hits[0];eq(hit&&running,'the thirteenth throw leaves a return coast');
    tick(600,30);eq(flight.done==='capture'&&flight.throws===13,'captured after thirteen throws');
    eq(el('upmassHero').hidden,'a reloaded drill is a replacement');
    click('viewLog');eq(el('logThrows').children.length===13,'full rescue logged');
  });
  test('Skipping First rescue hands the replenished rack to manual flight',()=>{
    beginLesson(0);click('toStation');click('throw');
    eq(flight.checkAt===null,'opening away from the bars never crosses halfway');click('throw');
    click('skipLesson');eq(!flight.story&&running&&flight.checkAt===null&&flight.throws===2,'manual handover keeps history');
    eq(flight.mask===Flight.fullRack&&selected===5,'fresh battery aboard');
    click('throw');eq(!(flight.mask&(1<<5))&&el('tool5').disabled&&selected!==5,'manual battery is single-use');
    eq(el('suitMass').textContent===Flight.mass(flight.mask).toFixed(1)+' kg','manual mass falls');
  });
  test('A guided coast handed to manual controls keeps its assisted result',()=>{
    beginLesson(0);click('away');click('throw');click('skipLesson');tick(600,30);
    eq(flight.done==='capture','the assisted coast still reaches the bars');
    eq(el('endBudget').textContent.includes('Assisted')&&!el('endBudget').textContent.includes('%'),'no manual score');
    eq(el('upmassHero').hidden,'no manual award');
    click('viewLog');
    eq(el('logSummary').textContent.includes('Assisted')&&el('logSummary').textContent.includes('1 throw'),'log retains assisted release');
    el('flightLog').close();click('retry');
    eq(!flight.skippedGuidance&&!flight.story&&!flight.throws&&running,'fresh manual retry');
    eq(FlightLog.resultReadout(flight).budget.includes('Δv'),'manual scoring restored');
  });
  test('Tablet rack, landscape oxygen and narrow headers display complete labels',()=>{
    configure(0,'Straight-Line');
    const frame=window.frameElement,original=frame.style.cssText;
    const textRect=node=>{const range=document.createRange();range.selectNodeContents(node);return range.getBoundingClientRect();};
    try{
      for(const [w,h] of [[768,1024],[1024,768],[844,390],[360,640],[320,568]]){
        frame.style.width=w+'px';frame.style.height=h+'px';frame.getBoundingClientRect();
        const root=document.documentElement;
        eq(innerWidth===w&&root.scrollWidth<=innerWidth,'layout width at '+w+' actual '+root.scrollWidth);
        for(const b of document.querySelectorAll('.headerActions button'))eq(b.getBoundingClientRect().right<=root.clientWidth,'visible header button '+w);
        for(const unit of document.querySelectorAll('.metric small')){
          eq(textRect(unit).right<=unit.closest('.metric').getBoundingClientRect().right+1,'unit fits its reading at '+w);
        }
        if(w===768||w===1024){
          for(const n of document.querySelectorAll('.tool b,.tool small')){
            eq(n.scrollWidth<=n.clientWidth+1&&textRect(n).right<=n.closest('button').getBoundingClientRect().right,'complete '+n.textContent+' at '+w);
          }
          el('velocityDetails').open=true;
          const [x,y,z,mass]=[...document.querySelectorAll('.velocity dd')].map(n=>n.getBoundingClientRect());
          close(x.top,y.top,1);close(z.top,mass.top,1);
          close(x.right,z.right,1);close(y.right,mass.right,1);
          eq(y.left>x.right && z.top>=x.bottom,'two velocity columns and two visible rows');
          click('tool0');click('throw');const released=el('tool0').querySelector('small');
          eq(released.textContent==='Released'&&released.scrollWidth<=released.clientWidth,'released label');
        }
        if(w===844){
          const oxygenLabel=el('oxygen').previousElementSibling;
          eq(textRect(oxygenLabel).right<=oxygenLabel.closest('.metrics').getBoundingClientRect().right,'full oxygen caption');
        }
      }
      frame.style.width='667px';frame.style.height='375px';
      enterLesson('storyEntry');scrollTo(0,0);
      const view=visor.getBoundingClientRect(),cx=view.left+view.width/2,cy=view.top+view.height/2;
      eq(document.elementFromPoint(cx,cy+12)===visor,'landscape Story cue clears the reticle');
      eq(el('throw').getBoundingClientRect().bottom<=innerHeight,'landscape Story release is reachable');
    }finally{frame.style.cssText=original;}
  });
  test('Throw and the reticle fit phone and laptop windows with both font stacks',()=>{
    const frame=window.frameElement,root=document.documentElement;
    const savedFrame=frame.style.cssText,savedRoot=root.style.cssText;
    try{
      for(const fallback of [false,true]){
        if(fallback){root.style.setProperty('--sans','Arial, sans-serif');root.style.setProperty('--mono','"Courier New", monospace');}
        for(const [w,h] of [[320,568],[375,553],[360,640],[360,740],[375,667],[667,375],[1024,650],[1280,600],[1366,625],[1366,768]]){
          frame.style.width=w+'px';frame.style.height=h+'px';
          for(const story of [false,true]){
            if(story)beginLesson(0);else configure(0,'Straight-Line');
            scrollTo(0,0);
            const v=visor.getBoundingClientRect(),t=el('throw').getBoundingClientRect();
            const context=w+'x'+h+' '+(story?'lesson':'manual')+' '+(fallback?'fallback':'system');
            const deck=el('flightDeck').getBoundingClientRect(),tags=document.querySelector('.tags').getBoundingClientRect();
            const logo=document.querySelector('.wordmark');
            eq(parseFloat(getComputedStyle(el('name')).fontSize)<=parseFloat(getComputedStyle(logo).fontSize),context+' scenario title fits the wordmark scale');
            eq(Math.abs(tags.right-deck.right)<=1 && deck.top>=tags.bottom && deck.top-tags.bottom<=5,context+' settings sit above the right edge of the visor');
            eq(t.bottom<=h && t.top>=0 && document.elementFromPoint(t.x+t.width/2,t.y+t.height/2)===el('throw'),context+' Throw bottom '+t.bottom);
            eq(document.elementFromPoint(v.x+v.width/2,v.y+v.height/2)===visor,context+' reticle');
            if(w>=1024)eq(root.scrollHeight<=h,context+' page height '+root.scrollHeight);
          }
        }
      }
    }finally{frame.style.cssText=savedFrame;root.style.cssText=savedRoot;}
  });
  test('Physical hotkeys work across layouts and locked visors preserve browser keys',()=>{
    const send=(type,key,code,extra={})=>visor.dispatchEvent(new KeyboardEvent(type,{key,code,bubbles:true,cancelable:true,...extra}));
    configure(0,'Straight-Line');
    send('keydown','&','Digit1');eq(selected===rackOrder[0],'unshifted French number row');
    send('keydown','4','Numpad4');eq(selected===rackOrder[3],'numpad selection');
    const heading=yaw;
    send('keydown','ArrowLeft','Numpad4');
    eq(yaw===heading+2 && selected===rackOrder[3],'Num Lock off aims instead of selecting');
    eq(send('keydown','Home','Numpad7') && selected===rackOrder[3],'Num Lock off preserves Home');
    const before=power;
    send('keydown','ü','BracketLeft');eq(power===before-5,'physical left bracket');
    send('keydown','+','NumpadAdd');eq(power===before,'numpad power');
    send('keydown',']','Digit9',{ctrlKey:true,altKey:true});eq(power===before+5&&selected===rackOrder[3],'AltGr bracket changes power');
    eq(send('keydown','1','Digit1',{ctrlKey:true})&&selected===rackOrder[3],'browser tab shortcut');
    click('pause');
    for(const key of ['F5','F11','F12',' ','PageDown','Home','Escape','a','Tab']){
      eq(send('keydown',key,key)&&send('keydown',key,key,{repeat:true})&&send('keyup',key,key),'browser owns '+key);
    }
    eq(!send('keydown','ArrowLeft','ArrowLeft'),'paused visor still owns aiming keys');
    for(const [slot,i] of rackOrder.entries()){
      const button=el('tool'+i);
      const spoken=button.getAttribute('aria-label');
      eq(spoken.startsWith((slot+1)+' '+Flight.gear[i].name) && (button.classList.contains('spent') || spoken.includes(Flight.gear[i].mass.toFixed(1)+' kg')) && spoken.includes(button.querySelector('small').textContent),'spoken slot '+slot);
    }
  });
  test('Locked cockpit preserves native repeat and Space activation on other controls',()=>{
    const keyup=(target,key)=>target.dispatchEvent(new KeyboardEvent('keyup',{key,bubbles:true,cancelable:true}));
    for(const id of ['pause','showPreview','manual']){
      eq(keys(' ',false,el(id))&&keyup(el(id),' '),'native Space on '+id);
    }
    click('new');
    for(const [id,key] of [['seed','Backspace'],['storyMode',' '],['captureRule',' ']]){
      const target=el(id);
      eq(keys(key,false,target)&&keys(key,false,target,true)&&keyup(target,key),'native repeat and release on '+id);
    }
  });
  test('Focused cockpit sliders and checkboxes keep flight shortcuts',()=>{
    configure(4,'Straight-Line',false,true);
    for(const id of ['power','clockRate','showPreview','dodgeCoach']){
      const input=el(id);
      input.focus();
      const target=document.activeElement,before=flight.throws;
      eq(target===input,'keyboard focus on '+id);
      keys('3',false,target);eq(selected===rackOrder[2],'tool shortcut on '+id);
      set('power',80);keys(']',false,target);eq(power===85,'power shortcut on '+id);
      if(input.type==='range'){
        const bearing=yaw;
        eq(keys('ArrowRight',false,target) && yaw===bearing,'native slider arrow');
      }else eq(keys(' ',false,target),'native checkbox Space');
      keys('Enter',false,target);keys('Enter',false,target,true);
      eq(flight.throws===before+1,'one release on '+id);
    }
    eq(!keys(' ',false,visor),'live visor Space does not scroll');
  });
  test('A wrong-way First rescue pitch can be recovered using lesson actions',()=>{
    beginLesson(0);click('toStation');click('throw');click('lessonAction');
    eq(stagedPitchMatches() && flight.stagedPitch.partial && selected===5 && power===100,'heavy recovery pitch');
    eq(el('lessonCue').textContent.includes('another correction'),'explains the second pitch');
    click('throw');click('lessonAction');
    eq(stagedPitchMatches() && !flight.stagedPitch.partial,'return pitch found');
    click('throw');
    if(flight.checkAt!==null)click('lessonAction');
    click('lessonAction');
    eq(flight.done==='capture' && el('lessonCue').textContent.startsWith('Grab bars secured'),'completed rescue');
  });
  test('Lesson cues follow the live aim, tool, power and flight outcome',()=>{
    beginLesson(2);
    const cue=()=>el('lessonCue').textContent;
    for(const change of [()=>keys('ArrowRight'),()=>click('tool6'),()=>set('power',10)]){
      click('lessonAction');eq(cue().includes('is lined up'),'practice staged');
      change();instruments();eq(!cue().includes('is lined up'),'practice edited');
    }
    beginLesson(1);click('away');click('throw');click('lessonAction');
    eq(cue().startsWith('Correction staged') && !/Aim |Turn |Pitch straight/.test(el('advice').textContent),'staged trim matches coast guidance');
    keys('ArrowUp');instruments();eq(!cue().startsWith('Correction staged') && !el('lessonAction').hidden,'can re-stage after turning');
    beginLesson(0);click('pause');advance(600);
    eq(flight.done==='oxygen' && cue().includes('Retry') && el('lessonAction').hidden,'terminal loss cue');
  });
  test('Aft turns reverse the current bearing and recoil follows the selected stop and inventory',()=>{
    const battery=el('tool5').querySelector('small');
    eq(el('turnAft').disabled && el('message').textContent.includes('Begin flight to aim and throw'),'standard start explained');
    click('pause');keys('ArrowUp');keys('ArrowLeft');
    const original=Flight.direction(yaw,pitch);
    click('turnAft');close(dot(original,Flight.direction(yaw,pitch)),-1);
    keys('v');close(dot(original,Flight.direction(yaw,pitch)),1);
    keys('v',false,visor,true);close(dot(original,Flight.direction(yaw,pitch)),1);
    eq(!flight.throws && !flight.usedFaceDrift,'view turn spends nothing and uses no assist');
    set('power',63);eq(battery.textContent===(Flight.impulse(5,flight.mask)*.65).toFixed(3)+' m/s','recoil snaps during drag');
    click('tool4');setView(stationDirection());click('throw');
    eq(el('message').textContent.includes('pushed you away') && battery.textContent===(Flight.impulse(5,flight.mask)*.65).toFixed(3)+' m/s','actual first recoil and lighter rack');
    click('manualNav');eq(battery.textContent==='4.8 kg' && !el('showPreview').getClientRects().length,'offline rack and controls');
    const before=Flight.direction(yaw,pitch);keys('v');close(dot(before,Flight.direction(yaw,pitch)),-1);
    click('pause');eq(el('turnAft').disabled,'standard paused input locked');
  });
  test('Expensive Random Drift trims respect the real rack',()=>{
    const replay=Challenge.decode('F1D-5JJ00J');
    start(replay.index,replay.mode,replay.soft,replay.seed);click('pause');
    eq(el('advice').textContent.includes('more than one throw') && el('advice').textContent.includes('later approach') && !el('advice').textContent.includes('Trim ≈'),'affordable later approach offered');
    flight.mask=1<<6;instruments();
    eq(el('advice').textContent.includes('remaining rack') && !el('advice').textContent.includes('Trim ≈'),'checks remaining single-use inventory');
    flight.story=true;instruments();eq(!el('advice').textContent.includes('remaining rack'),'Story reload accounted for');
  });
  test('A clear Coach dodge keeps the station miss visible and slows once at clearance',()=>{
    const r=Challenge.decode('F1B-6P400X');
    start(r.index,r.mode,r.soft,r.seed,false,null,{coach:true,preview:false});click('pause');
    setView(Flight.direction(-63.14193,11.39882));click('throw');
    advance(flight.forecast.debris.hit.t-Debris.warningLead);instruments();
    const aim=coachCache.aim;
    choose(aim.tool);changePower(aim.power);setView(aim.dir);click('throw');
    eq(!flight.forecast.debris.hit && !flight.forecast.hits.length,'actual legal dodge clears debris and misses bars');
    eq(!el('debrisClearance').hidden && el('debrisClearance').textContent.includes('Frame clears by') && el('coast').textContent.startsWith('Miss by'),'both outcomes visible');
    const pass=flight.forecast.debris.approaches.find(p=>p.body.short==='Frame');
    set('clockRate',3);advance(pass.tNear-flight.age+1);
    eq(rate===1 && flight.missBrakeGiven,'clock returns at closest debris clearance');
    set('clockRate',3);advance(1);eq(rate===30,'pilot can fast-forward again');
  });
  test('Warnings leave Throw in place on desktop and compact screens',()=>{
    const frame=window.frameElement,original=frame.style.cssText;
    try{
      for(const [w,h] of [[1440,900],[1366,768],[360,740],[667,375]]){
        frame.style.width=w+'px';frame.style.height=h+'px';scrollTo(0,0);
        start(4,'Straight-Line',false);click('pause');setView(flight.pos.p);changePower(100);click('throw');
        const before=el('throw').getBoundingClientRect();
        set('clockRate',3);advance(8);instruments();
        const after=el('throw').getBoundingClientRect();
        eq(!el('clockWarning').hidden && after.bottom<=h,'warning and Throw reachable '+w);
        close(before.top,after.top,.5);close(before.left,after.left,.5);
      }
    }finally{frame.style.cssText=original;}
  });
  test('A receding preview, overspeed debrief and runaway card describe the flown approach',()=>{
    configure(0,'Straight-Line');setView(stationDirection());click('throw');
    setView(flight.pos.p);choose(4);click('showPreview');
    eq(describePreview(predictThrow()).includes('Still opening at'),'opening preview names the range rate');
    fixture('Straight-Line',true,[0,-25,0],[0,.266,0]);advance(600);completeLossTransition();
    const entry=el('endFastEntry');
    eq(!entry.hidden && entry.textContent.includes('First fast entry at 0.266 m/s · Soft limit 0.080 m/s') && entry.textContent.includes('sideways motion'),'measured speed and limit in oxygen debrief');
    for(const wide of [true,false]){
      const svg=new DOMParser().parseFromString(FlightLog.card(flight,wide),'image/svg+xml');
      eq(svg.querySelectorAll('.cardPlot .offChart').length===2 && svg.documentElement.textContent.includes('Approach detail'),'runaway path leaves the shared approach window');
      eq(!/\d:\d\d\.\d{3}/.test(svg.documentElement.textContent),'card times in whole seconds');
    }
    click('viewLog');eq(/\d:\d\d\.\d{3}/.test(el('logEvents').textContent),'log keeps precise fast entry');
    eq(el('logFastEntryText').textContent===entry.textContent && el('logPanes').querySelectorAll('.firstFastMark title').length===2,'first marker keyed in both projections');
    eq(Readout.firstFastEntry({soft:'firm',log:{fast:[{speed:.1201},{speed:.19}]}}).includes('First fast entry at 0.1201 m/s · Firm limit 0.120 m/s'),'first of two entries, including close calls');
  });
  test('Coast distinguishes an outward start from a past flyby',()=>{
    configure(2,'Straight-Line');
    eq(el('coast').textContent==='Drifting away' && !el('advice').textContent.includes('ago'),'receding at release');
    advance(20);instruments();eq(el('coast').textContent==='Drifting away','still on outward coast');
    fixture('Straight-Line',false,[10,-10,0],[0,.1,0]);
    advance(180);instruments();
    eq(el('coast').textContent==='Opening the gap' && el('advice').textContent.includes('ago'),'real closest pass');
  });
  test('High-speed Story Orbital forecast, capture and flight log agree',()=>{
    configure(0,'Orbital',false,true);click('away');set('power',100);
    for(let i=0;i<35;i++)click('throw');
    const hit=flight.forecast.hits[0],at=flight.time+hit.t;
    eq(hit.speed>3 && el('coast').textContent.startsWith('Contact'),'fast inbound forecast');
    advance(600);
    eq(flight.done==='capture' && Flight.inside(flight.pos.p),'grab at the boundary');
    close(flight.time,at);close(norm(flight.pos.v),hit.speed);
    const {closest}=FlightLog.reconstruct(flight);close(closest,0);
  });
  test('A failed cockpit paint pauses the clock and allows a fresh resume',()=>{
    configure(0,'Straight-Line');
    const render=Visor.render,schedule=window.requestAnimationFrame;
    try{
      window.requestAnimationFrame=()=>0;
      Visor.render=()=>{throw Error('Simulated paint failure');};
      dirty=true;frame(performance.now());
      eq(!running && el('throw').disabled && el('message').textContent.includes('interrupted'),'visible pause after paint error');
      const stopped=flight.time;
      frame(performance.now()+20);close(flight.time,stopped);
      Visor.render=render;click('pause');frame(performance.now());
      eq(running && !frameInterrupted && !el('throw').disabled,'resumed after paint recovered');
    }finally{
      Visor.render=render;window.requestAnimationFrame=schedule;
    }
  });
  test('Replay input accepts the length boundary and discards trailing prose punctuation',()=>{
    const code='#seed=F1B-5011G7';
    eq(Replays.parse(code.padStart(512)).seed===2560,'512-character challenge');
    eq(Replays.parse(code.padStart(513))===null,'overlong input rejected before trimming');
    eq(Replays.parse('Try this ('+code+').]').mode==='Orbital','sentence punctuation');
    eq(Replays.parse('#seed=invalid!')===null,'invalid seed');
    eq(!Replays.openHash('#notes='+'.'.repeat(512)),'unrelated long anchor ignored');
    eq(Replays.openHash('#seed='+'.'.repeat(512))&&el('setup').open,'overlong replay offers setup');
    eq(el('seed').getAttribute('aria-invalid')==='true'&&!el('seed').value,'overlong fragment discarded');
  });
  test('Pasted challenge imports once and keeps subsequent setup edits',()=>{
    configure(3,'Straight-Line');click('new');
    set('seed','Try this: https://example.test/#seed=F1B-5011G7 in Story.');
    eq(el('seed').value==='F1B-5011G7' && setupRules().mode==='Orbital' && (el('captureRule').value==='soft'),'imported pasted rules');
    click('storyMode');el('captureRule').value='none';document.querySelector('[name=model][value="Straight-Line"]').click();
    el('setupForm').requestSubmit();
    eq(flight.seed===2560&&flight.story&&!flight.soft&&flight.mode==='Straight-Line','manual changes take precedence');
    click('new');set('seed','a');keys('Enter',false,el('seed'));
    eq(el('seed').getAttribute('aria-invalid')==='true' && el('setup').open,'Enter rejects an incomplete code');
  });
  test('Grazing misses and a second Orbital approach report their clearance',()=>{
    fixture('Straight-Line',true,[0,-15,7.002],[0,.07,0]);instruments();
    eq(el('coast').textContent==='Miss by less than 0.1 m','live grazing miss');
    eq(describePreview({forecast:flight.forecast,anchor:flight.anchor}).includes('less than 0.1 m'),'grazing preview');
    advance(600);FlightLog.show(flight);
    eq(el('logSummary').textContent.includes('less than 0.01 m')&&FlightLog.card(flight).includes('less than 0.01 m'),'grazing log and card');
    fixture('Orbital',true,[2,25,8],[.046,-.049,-.030]);advance(416);instruments();
    close(flight.forecast.near.t,368.16,.1);
    close(Flight.coastPass(flight.forecast,flight.age).t,418.64,.1);
    eq(Number(el('rate').textContent)<0 && el('coast').textContent==='Miss by 4.6 m','closing on the second pass');
  });
  test('Pause status and the lesson correction follow the current coast',()=>{
    beginLesson(3);click('away');click('throw');
    flight.pos={p:[200,200,200],v:[.2,.2,.2]};reseat();
    click('lessonAction');
    eq(!running&&stagedPitchMatches()&&flight.stagedPitch.partial&&el('lessonAction').hidden,'partial correction staged');
    click('pause');advance(2);click('pause');
    eq(el('message').textContent.includes('paused')&&!el('lessonAction').hidden,'new coast time permits another correction');
  });
  test('Cancelled and lost visor pointers discard the pending tap',()=>{
    configure(0,'Orbital');
    for(const type of ['pointercancel','lostpointercapture']){
      const before=[yaw,pitch];pointer(visor,'pointerdown',4);pointer(visor,type,4);
      pointer(visor,'pointermove',4,110,90);pointer(visor,'pointerup',4);
      eq(!drag&&!document.body.classList.contains('dragging')&&yaw===before[0]&&pitch===before[1],type);
    }
  });
  const named=[
    [[[5,-62,14,94]],[[3,-44,-5,99]],[[5,-55,13,100],[2,-56,12,96]]],
    [[[5,-62,14,94]],[[3,-44,-5,99]],[[5,-55,13,100],[1,-54,13,85]]],
    [[[5,-38,11,100]],[[5,-34,-6,85]],[[5,-32,11,100],[3,-31,10,78]]],
    [[[5,-38,11,100]],[[5,-34,-6,85]],[[5,-28,10,100],[2,-29,11,97]]]
  ];
  for(let k=0;k<4;k++)for(let idx=0;idx<3;idx++)test('Named capture '+k+'/'+idx,()=>{
    configure(idx,k<2?'Straight-Line':'Orbital',!!(k%2));
    for(const [i,[tool,az,elv,pct]] of named[k][idx].entries()){
      if(i)advance(4);aim(az,elv);click('tool'+tool);set('power',pct);click('throw');
    }
    advance(flight.limit);eq(flight.done==='capture','reachable via ordinary aim and power controls');
    if(k%2)eq(norm(flight.pos.v)<=.080000001,'soft capture');
    click('retry');
  });

  test('Seed reuse and expiry',()=>{
    configure(3,'Orbital',true);const p=flight.pos.p.join(',');advance(flight.limit);
    eq(flight.done==='oxygen','expiry');completeLossTransition();click('viewLog');eq(el('logSummary').textContent.includes(Challenge.encode(flight))&&el('logThrows').textContent.includes('No tools'),'seeded log');
    el('flightLog').querySelector('.close').click();click('retry');eq(flight.pos.p.join(',')===p,'retry seed');
    configure(3,'Straight-Line');eq(flight.pos.p.join(',')===p,'same model-independent start');
  });
  function fixture(mode,soft,p,v){
    start(0,mode,soft);
    flight.initial={...flight.initial,p:p.slice(),v:v.slice()};flight.pos={p:p.slice(),v:v.slice()};reseat();click('pause');
  }
  test('Read a cross-track miss in the log and both visor directions',()=>{
    fixture('Straight-Line',true,[0,-15,10],[0,.07,0]);
    for(const [az,e] of [[90,0],[-90,0],[70,12],[0,90],[160,-30]]){
      advance(.01);Visor.render(visor,az,e,flight);Visor.render(aft,az+180,-e,flight,true);
    }
    advance(flight.limit);const {segments,closest}=FlightLog.reconstruct(flight),grid=FlightLog.layout(segments);
    close(closest,3);const crossing=[0,0,10];close(grid.project(crossing,0)[1],grid.cy);
    eq(grid.project(crossing,2)[1]<grid.cy-7*grid.scale,'cross-track trace clears projected envelope');
    completeLossTransition();click('viewLog');eq(el('logPanes').querySelectorAll('svg').length===2&&el('logSummary').textContent.includes('3.00 m'),'log rendered');
  });
  test('Step through four playable lessons, with a light trim and a brake',()=>{
    enterLesson('storyEntry');scrollTo(0,0);
    for(const id of ['forward','tool5','power','throw','advice','lessonCue','skipLesson']){
      const r=el(id).getBoundingClientRect();eq(r.top>=0&&r.bottom<=innerHeight,id+' staged lesson viewport '+JSON.stringify(r));
    }
    for(let i=0;i<4;i++){
      eq(flight.lesson===i&&!started,'fresh lesson '+i);
      eq(el('oxygen').textContent==='10:00','full oxygen at the start of lesson '+i);
      click(i===2?'lessonAction':'away');click('throw');
      if(i===1||i===3)eq(!flight.forecast.hits.length&&flight.forecast.near.d>1,'oblique/curved miss');
      if(i===2)eq(flight.forecast.hits[0].speed>Flight.limit,'approach too fast');
      if(i===0){
        const r=el('lessonAction').getBoundingClientRect();eq(r.top>=0&&r.bottom<=innerHeight,'halfway action visible');
        const at=flight.checkAt;eq(at>0&&el('lessonAction').textContent==='Coast to halfway','First rescue scheduled');
        tick(at+1,30);eq(flight.checked&&!running,'automatic course check');close(flight.time,at);
        close(Flight.clearance(flight.pos.p),Flight.clearance(flight.initial.p)/2,.0001);
      }else{
        eq(flight.checkAt===null&&!el('lessonAction').textContent.includes('Coast to'),'no scheduled check');
        const coast=flight.forecast.near.t*.60;
        tick(coast,30);eq(running&&!flight.checked,'clock continues past halfway');
        click('lessonAction');eq(!running&&stagedPitchMatches(),'requested correction staged '+i);
        if(i===1)eq(Flight.gear[selected].mass<=1.2,'light correction');
        if(i===2){
          eq(dot(Flight.direction(yaw,pitch),unit(flight.pos.v))>.999,'brake measured drift');
          close(flight.forecast.hits[0].t-flight.age,30,.03);
        }
        click('throw');
      }
      click('lessonAction');eq(flight.done==='capture'&&!el('upmassHero').hidden,'lesson '+i+' outcome '+flight.done+' / '+el('endCopy').textContent+' / '+el('lessonCue').textContent);
      if(i<3)click('nextLesson');
    }
    eq(el('nextLesson').textContent.includes('Fly single-use'),'last lesson offers an independent flight');
    click('nextLesson');eq(!flight.story && running && flight.lesson===null && flight.mode==='Orbital' && flight.mask===Flight.fullRack,'fresh single-use opening');
    beginLesson(3);click('skipLesson');eq(!flight.story&&running&&el('lesson').hidden,'manual handover');
    click('manual');enterLesson('replayLesson');eq(flight.lesson===0 && !started,'replay');
  });
  function tick(seconds,multiplier){
    rate=multiplier;
    const targetTime=flight.time+seconds;
    while(targetTime-flight.time>1e-7&&!flight.done&&running){
      const remaining=targetTime-flight.time;
      sync(lastTime+Math.min(250,remaining*1000/rate));
    }
  }
  test('A legacy mouse click consumes the matching completed gesture once',()=>{
    configure(0,'Straight-Line',false,true);
    const legacy=button=>button.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
    function release(button,id){pointer(button,'pointerdown',id);pointer(button,'pointerup',id);}
    const tool=el('tool0'),button=el('throw');
    release(tool,2);legacy(tool);eq(selected===0,'touch id 2 selects a slot');
    release(el('away'),0);legacy(el('away'));close(dot(Flight.direction(yaw,pitch),unit(flight.pos.p)),1);
    release(button,0);legacy(button);legacy(button);eq(flight.throws===1,'mouse id 0, no replay');
    release(button,4);pointer(button,'click',1);eq(flight.throws===2,'touch click relabelled as mouse');
    release(button,6);click('pause');click('pause');legacy(button);
    eq(flight.throws===2,'gesture invalidated across pause and resume');
    release(tool,8);legacy(button);eq(flight.throws===2,'different target');
    enterLesson('storyEntry');click('away');click('throw');release(el('lessonAction'),2);legacy(el('lessonAction'));
    eq(flight.checked&&!running,'legacy tap on lesson action');
  });
  test('A brake inside the bars captures immediately, including with the last tool',()=>{
    for(const last of [false,true]){
      configure(0,'Straight-Line',true);
      const fire=(i,p,v)=>{choose(i);changePower(p);setView(v);click('throw');};
      fire(5,100,flight.pos.p);fire(4,100,flight.pos.p);advance(flight.forecast.hits[0].t+4);
      eq(flight.misses===1&&Flight.inside(flight.pos.p),'inside after the fast entry');
      if(last){
        [6,0,1,2,7,3].forEach((i,k)=>fire(i,10,[0,0,k%2?1:-1]));
        fire(8,100,flight.pos.v);
      }else{
        fire(8,100,flight.pos.v);
        if(!flight.done)fire(3,100,flight.pos.v);
      }
      eq(flight.done==='capture'&&Flight.softEnough(norm(flight.pos.v)),'grab on release');
      eq((flight.mask===0)===last&&flight.misses===1,'correct remaining gear and entry count');
      if(last)eq(el('endBudget').textContent==='Δv brought home 0.000 / 0.456 m/s (0.0%)','last-tool rescue brings home zero remaining impulse');
      close(flight.time,flight.log.releases.at(-1).time);click('viewLog');
      eq(el('logSummary').textContent.includes('Grab speed'),'log shows actual grab speed');
      el('flightLog').close();el('debrief').close();
    }
  });
  test('The last tool leaves Orbital live when a safe grab is ahead or inside the bars',()=>{
    for(const speed of [1,30])for(const [y,fast] of [[-1.61,true],[-1.85,false]]){
      const tool=6,mask=1<<tool;
      fixture('Orbital',true,[0,y,1],[Flight.impulse(tool,mask)*.1,.005,.08]);
      flight.mask=mask;choose(tool);setView([1,0,0]);set('power',10);
      lastTime=performance.now()+1000; // Release at the fixture’s exact simulated t=0.
      click('throw');
      eq(!flight.mask&&!flight.done&&running&&!Flight.softEnough(norm(flight.pos.v)),'empty rack, initially above limit');
      const grab=flight.forecast.hits.at(-1);
      eq(Flight.softEnough(grab.speed)&&grab.t>40,'forecast sees a safe grab');
      tick(10,speed);eq(flight.misses===Number(fast)&&!flight.done,'coasting after last release');
      tick(60,speed);eq(flight.done==='capture'&&el('debrief').open&&!el('flightDeck').classList.contains('is-lost'),'normal rescue debrief');
      close(flight.time,grab.t,1e-6);close(norm(flight.pos.v),grab.speed);
      if(fast)close(flight.time,43.847571664,1e-6);
      el('debrief').close();
    }
  });
  test('First rescue protects a live flight and manual retry matches setup after skipping',()=>{
    configure(1,'Orbital');click('throw');const original=flight;
    for(const id of ['storyEntry','replayLesson']){
      if(id==='replayLesson')click('manual');
      click(id);eq(el('confirmRescue').open&&!running&&flight===original,'requires confirmation');
      el('confirmRescue').querySelector('.close').click();
      if(id==='replayLesson')el('guide').querySelector('.close').click();
      eq(flight===original&&flight.throws===1&&!running,'cancel preserves history and pause');
    }
    click('storyEntry');click('replaceFlight');eq(flight.lesson===0&&!started,'confirmed lesson');
    click('skipLesson');const position=flight.pos.p.slice();advance(600);click('retry');
    eq(running&&!flight.story&&norm(sub(flight.initial.p,position))>0,'manual retry uses standard geometry');
    const retried=JSON.stringify(flight.initial);click('new');el('setupForm').requestSubmit();
    eq(running&&JSON.stringify(flight.initial)===retried,'setup reproduces retry');
  });
  test('Firm capture, braking cues and manual aids survive the normal flight and replay controls',()=>{
    for(const elevation of [90,-90]){
      const hint=trimHint([.5,0,Math.sign(elevation)*.866],180,elevation);
      eq(hint.includes('horizon') && !hint.includes(elevation>0?'up':'down'),'turn at pitch stop');
    }
    configure(5,'Orbital','firm');
    eq(flight.soft==='firm'&&el('captureTag').textContent.includes('0.120'),'firm setup');
    const seed=flight.seed;
    start(5,'Orbital','firm',seed,false,null,{preview:true,coach:false});
    pause();click('showPreview');click('dodgeCoach');click('dodgeCoach');click('prograde');
    close(dot(Flight.direction(yaw,pitch),unit(flight.pos.v)),1);
    const replay=Replays.parse(Replays.fragment(flight));
    eq(replay.soft==='firm'&&replay.startingAids.preview&&!replay.startingAids.coach,'initial aid settings');
    freezeClock();click('openSpaceCadet');
    eq(flight.usedSpaceCadet && el('spaceCadetNotebook').open,'worksheet use is recorded on this attempt');
    el('spaceCadetNotebook').querySelector('.close').click();
    finish('capture');
    const card=new DOMParser().parseFromString(FlightLog.card(flight),'image/svg+xml');
    const assists='Assists used: Preview, Dodgeball Coach, Face drift, Space Cadet Mode';
    eq(el('endStats').textContent.includes(assists),'debrief assist record');
    eq([...card.querySelectorAll('.cardAssists text')].map(label=>label.textContent).join(', ')===assists,'visible card assist record');
    eq(card.querySelector('desc').textContent.includes(assists),'copied challenge assist record');
    click('viewLog');eq(el('logSummary').textContent.includes('Firm')&&el('logSummary').textContent.includes('Face drift'),'log records rule and aids');
    el('flightLog').close();el('debrief').close();
    for(const [rule,speed,ok] of [[true,.100,false],['firm',.100,true],['firm',.120,true],['firm',.12001,false]]){
      fixture('Straight-Line',rule,[0,-4,0],[0,speed,0]);advance(25);
      eq((flight.done==='capture')===ok,'inclusive boundary '+rule+' '+speed);
      if(ok)el('debrief').close();
    }
    fixture('Straight-Line','firm',[0,-9,0],[0,.125,0]);
    setClockStop(3);advance(30);
    eq(rate===1&&flight.forecast.hits[0].t-flight.age>29,'brake cue recovers real reaction time');
    instruments();eq(el('advice').textContent.includes('Brake now'),'late brake instruction');
    eq(Readout.speed(.1200001,'firm')!=='0.120','firm overspeed precision');
    const state={p:[0,-1.61,0],v:[0,.004,.120]};
    const hits=Flight.entries(state,100,'Orbital',false,'firm');
    eq(hits.length>=2&&!Flight.canGrab(hits[0],'firm')&&Flight.canGrab(hits[1],'firm')&&Flight.inside(hits[1].p),'in-volume firm slowdown');
  });
  test('Boundary values, singles and replay labels agree with the flight',()=>{
    fixture('Straight-Line',true,[0,-3,0],[0,.0803,0]);instruments();
    eq(el('coast').textContent.includes('Fast')&&el('advice').textContent.includes('0.0803'),'fast preview');
    advance(flight.forecast.hits[0].t+.1);eq(el('message').textContent.includes('0.0803'),'fast entry');
    flight.pos.v=[-.00004,.000003,0];instruments();
    eq(el('velX').textContent==='+0.0000'&&!el('rate').textContent.startsWith('-0.000'),'rounded zero');
    eq(Readout.heading(-.001,2)==='0.00'&&Readout.heading(-720.001,2)==='0.00','wrapped rounded headings');
    eq(Readout.speed(.0800001)!=='0.080'&&Readout.speed(.08)==='0.080','threshold detail');
    eq(Readout.count(1,'fast entry','fast entries')==='1 fast entry'&&Readout.count(1,'throw')==='1 throw','singular');
    fixture('Straight-Line',true,[0,-1.7,0],[0,.09,0]);advance(2);
    choose(6);changePower(100);setView(flight.pos.v);click('throw');
    eq(flight.done==='capture','single brake after one fast entry');
    const card=document.createElement('div');card.innerHTML=FlightLog.card(flight);
    const challenge=card.querySelector('desc').textContent;
    eq(challenge.includes('1 throw ·')&&challenge.endsWith('1 fast entry'),'singular challenge text');
    el('debrief').close();
    configure(3,'Orbital');eq(el('seedTag').textContent.startsWith('Copy opening'),'correct action label');
    eq(el('copyEndSeed').textContent.trim()==='Challenge a friend' && el('openShareCard').textContent.trim()==='Share flight card','opening and result actions distinct');
    click('throw');advance(600);eq(el('advice').textContent.includes('1 throw'),'singular coast');
  });
  test('Keyboard aim repeats and a real-time stall pauses at 30×',()=>{
    configure(0,'Straight-Line');
    let keyError=false;const onError=()=>{keyError=true;};
    window.addEventListener('error',onError);document.dispatchEvent(new Event('keydown'));window.removeEventListener('error',onError);
    eq(!keyError,'key-less event is ignored');
    const bearing=yaw;keys('ArrowLeft');keys('ArrowLeft',false,visor,true);close(yaw,bearing+4);
    visor.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowLeft',bubbles:true}));
    close(yaw,bearing+4);
    set('clockRate',3);const before=flight.time;sync(lastTime+20000);
    eq(!running&&started&&!flight.done&&flight.time===before,'no lost oxygen in a stall');
    click('pause');sync(lastTime+100);close(flight.time,before+3,.02);
    lastTime=performance.now()-5000;click('pause');eq(!running,'button after a stall leaves flight paused');
  });
  test('Event records and replay agree at 1× and 30×',()=>{
    for(const scenario of ['fast return','orbital return','expiry']){
      const records=[];
      for(const speed of [1,30]){
        if(scenario==='fast return'){
          fixture('Straight-Line',true,[0,-6,0],[0,.116,0]);
          flight.mask=Flight.fullRack^(1<<5)^(1<<3);updateRack();
          tick(74,speed);eq(flight.misses===1&&!Flight.inside(flight.pos.p),'fast entry and exit');
          setView(flight.pos.v);click('tool4');set('power',100);click('throw');tick(4,speed);
          setView(flight.pos.v);click('tool2');set('power',100);click('throw');tick(3,speed);
          setView([0,1,0]);click('tool1');set('power',90);click('throw');
        }else if(scenario==='orbital return'){
          configure(0,'Orbital',true,true);setView(Flight.direction(-43,13));set('power',99);click('throw');
        }else configure(3,'Straight-Line');
        tick(flight.limit,speed);eq(flight.done===(scenario==='expiry'?'oxygen':'capture'),'result');
        const {segments}=FlightLog.reconstruct(flight);
        close(norm(sub(segments.at(-1).at(-1).p,flight.pos.p)),0,.00001);
        eq(flight.log.releases.length===flight.throws,'release count');
        flight.log.releases.forEach((r,i)=>{close(norm(sub(segments[i].at(-1).p,r.p)),0);close(segments[i].at(-1).time,r.time);});
        if(scenario==='fast return'){close(flight.log.fast[0].time,4.4/.116);close(flight.log.fast[0].speed,.116);}
        if(scenario==='orbital return'){
          const path=segments.at(-1),mid=path[Math.floor(path.length/2)].p;
          eq(norm(sub(mid,Flight.scale(Flight.add(path[0].p,path.at(-1).p),.5)))>.4,'visible orbital curvature');
        }
        if(scenario==='expiry')completeLossTransition();
        click('viewLog');eq(el('logThrows').children.length===flight.throws,'readable release list');
        records.push([flight.time,...flight.log.releases.map(k=>k.time),...flight.log.fast.map(k=>k.time)]);
        el('flightLog').querySelector('.close').click();click('retry');
      }
      records[0].forEach((v,i)=>close(v,records[1][i],.06));
    }
  });

  test('Equivalent manual straight-back pitch on named and seeded starts',()=>{
    const rows=Array.from({length:8},(_,i)=>[3,i*512+17]);
    const trials=[...Flight.named.map((_,i)=>[i,0]),...rows];
    for(const mode of ['Straight-Line','Orbital'])for(const [index,seed] of trials){
      start(index,mode,true,seed);click('pause');advance(12);
      const [az,elev]=Flight.angles(flight.pos.p);
      // A real visor drag, rounded to the fine-key grid, without Story bearings.
      const dx=Math.round(((az-yaw+540)%360-180)*4),dy=Math.round((elev-pitch)*4);
      const r=visor.getBoundingClientRect();
      const strokes=Math.ceil(Math.max(Math.abs(dx)/(r.width*.72),Math.abs(dy)/(r.height*.72),1));
      for(let j=0;j<strokes;j++){
        const sx=Math.round((j+1)*dx/strokes)-Math.round(j*dx/strokes),sy=Math.round((j+1)*dy/strokes)-Math.round(j*dy/strokes);
        const x=Math.floor(r.x+r.width*(sx>0?.14:.86)),y=Math.floor(r.y+r.height*(sy>0?.14:.86));
        if(Math.hypot(sx,sy)<=3){aim(az,elev);break;}
        pointer(visor,'pointerdown',12,x,y);pointer(visor,'pointermove',12,x+sx,y+sy);pointer(visor,'pointerup',12,x+sx,y+sy);
      }
      click('throw');const release=flight.log.releases[0];
      eq(dot(release.dir,unit(release.p))>.99998,'manual angular tolerance');
      close(norm(sub(release.v,Flight.release(Flight.motion(flight.initial,release.time,mode),5,95,release.dir,Flight.fullRack).v)),0,.000001);
      const projected=flight.forecast.hits.find(h=>h.speed<=Flight.limit);
      advance(flight.limit);eq(flight.done===(projected?'capture':'oxygen'),'coast matches actual result');el('debrief').close();
    }
  });
  test('Seed generation, playback and log preserve the drift family',()=>{
    configure(3,'Straight-Line');click('new');click('reroll');const seed=el('seed').value;
    eq(Replays.parse(seed).index===3 && el('seed').checkValidity(),'generated drift code');
    el('setupForm').requestSubmit();const v=flight.pos.v.join(',');
    advance(600);click('viewLog');eq(el('logSummary').textContent.includes(seed),'code in log');
    el('flightLog').close();click('retry');eq(v===flight.pos.v.join(','),'same drift on retry');
  });
  test('Copy, load and open shared scenarios with the original rules',()=>{
    const source={index:3,seed:12,mode:'Orbital',soft:true,story:true};
    const hash=Replays.fragment(source);
    const web=Replays.link(source,'https://example.test/games/3d/index.html');
    eq(web==='https://example.test/games/3d/index.html'+hash,'Alpha-style URL');
    eq(Replays.link(source,'file:///somewhere/index.html')===hash,'portable offline replay');
    start(0,'Straight-Line',false);
    eq(Replays.openHash(hash)&&!started&&flight.index===3&&flight.soft&&flight.story,'open directly, staged');
    const ref=Flight.opening(3,source.seed,true);
    eq(flight.initial.p.join()===ref.p.join()&&flight.initial.v.join()===ref.v.join(),'same position and velocity');
    click('pause');advance(12);const current=flight;
    Replays.openHash('#seed=F1B-5011G7');
    eq(el('setup').open&&flight===current&&!running,'in-flight link prompts');
    el('setup').querySelector('.close').click();eq(flight===current&&flight.time>=12,'cancel keeps flight');
    click('new');el('seed').value='https://example.test/#seed=nope';click('loadSeed');
    eq(el('seed').getAttribute('aria-invalid')==='true'&&flight===current,'bad seed stays in setup');
    el('seed').value=web;click('loadSeed');
    eq(el('seed').value===Challenge.encode(source)&&el('seedPreview').textContent.includes('m/s')&&(el('captureRule').value==='soft')&&el('storyMode').checked,'load link with settings');
    const savedCopy=Replays.copy;let copied;
    try{
      Replays.copy=text=>{copied=text;};click('copyCode');
      eq(copied===Challenge.encode(source),'setup copies bare code');click('copySetupSeed');
      eq(copied.endsWith(hash),'setup copy');
      el('setupForm').requestSubmit();click('seedTag');
      eq(copied.endsWith(hash)&&flight.initial.p.join()===ref.p.join(),'in-flight copy and replay geometry');
    }finally{Replays.copy=savedCopy;}
    for(const value of ['G','D-','D-123456789','#seed=','https://example.test/#seed=3&level=Typo'])eq(!Replays.parse(value),'invalid '+value);
  });
  test('Flight card treats labels and replay identifiers as literal SVG text',()=>{
    configure(3,'Straight-Line');advance(600);
    const saved=outcomes.oxygen;
    try{
      outcomes.oxygen='End <tspan>of</tspan> flight & debrief';
      const seed='Practice <tspan>opening</tspan>';
      const card=new DOMParser().parseFromString(FlightLog.card({...flight,initial:{...flight.initial,name:seed}}),'image/svg+xml');
      eq(!card.querySelector('parsererror,tspan'),'well-formed SVG without injected markup');
      eq(card.querySelector('title').textContent.includes(outcomes.oxygen),'literal outcome in title');
      eq(card.querySelector('desc').textContent.includes(seed),'literal seed in description');
      eq([...card.querySelectorAll('text')].some(node=>node.textContent==='FASTBALL 3D · AvaniNet'),'credit on exported card');
    }finally{outcomes.oxygen=saved;}
  });
  test('Every random outcome offers a dated two-chart flight card',()=>{
    for(const ending of ['capture','oxygen','stranded','overspeed']){
      configure(3,'Straight-Line',true);
      if(ending==='capture'){
        const c=storyCorrection();eq(!!c,'test route available');
        setView(Flight.direction(c.az,c.el));choose(c.tool);changePower(c.power);click('throw');advance(600);
      }else if(ending==='stranded'){
        setView(stationDirection());for(const tool of rackOrder){choose(tool);click('throw');}
      }else if(ending==='overspeed'){
        flight.pos={p:[0,-8,0],v:[0,.12,0]};reseat();flight.mask=1<<6;
        choose(6);setView([0,-1,0]);set('power',10);click('throw');
      }else advance(600);
      if(ending!=='capture'){
        completeLossTransition();
        const detail={oxygen:'oxygen reserve',stranded:'last tool',overspeed:'grab speed'};
        eq(el('lossOpening').textContent.includes(detail[ending]),'radio call reflects '+ending);
        eq(el('lossEpilogue').textContent.includes('Raspberry softly nudging her leg'),'Raspberry memory');
      }
      eq(flight.done===ending&&el('debrief').open&&!el('debriefShare').hidden,'share after '+ending);
      eq(el('endSeed').textContent===Challenge.encode(flight),'debrief seed');
      const recovered=ending==='capture'?Flight.budgets[flight.mask]:0;
      const percent=(100*recovered/Flight.budgets[Flight.fullRack]).toFixed(1);
      const budget='Δv brought home '+recovered.toFixed(3)+' / 0.456 m/s ('+percent+'%)';
      const speed=(ending==='capture'?'Grab speed ':'Final relative speed ')+Readout.speed(norm(flight.pos.v))+' m/s';
      if(ending==='capture')eq(recovered>0&&recovered<Flight.budgets[Flight.fullRack],'partial rack recovered');
      if(ending==='oxygen')eq(flight.mask===Flight.fullRack,'suit lost with gear still aboard');
      eq(el('endBudget').textContent===budget&&el('endStats').textContent.includes(speed),'debrief metrics');
      click('viewLog');eq([budget,speed].every(s=>el('logSummary').textContent.includes(s)),'full log metrics');el('flightLog').close();
      click('openShareCard');const art=el('cardArt'),date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(flight.finishedAt);
      checkCardOutcome(art,ending);
      eq(el('shareCard').open&&art.querySelectorAll('svg').length===1&&art.textContent.includes('V-bar / R-bar')&&art.textContent.includes('Along-track / cross-track'),'both projections on one export');
      if(innerWidth>=680&&innerHeight<=480){
        const image=art.querySelector('svg'),height=image.getBoundingClientRect().height;
        eq(height<=art.clientHeight+1,'whole card fits in short landscape');
        click('cardSize');eq(image.getBoundingClientRect().height>height&&el('cardSize').textContent==='Fit card','enlarge for details');
        click('cardSize');close(image.getBoundingClientRect().height,height,.5);
      }
      eq([date,Challenge.encode(flight),outcomes[ending],flight.throws+'/'+Flight.gear.length+' tools used'].every(s=>art.textContent.includes(s)),'actual log and local completion date');
      eq([...art.querySelectorAll('.cardPlot')].every(chart=>chart.querySelectorAll('.releaseMark').length===flight.throws),'all real releases on both plots');
      const labels=[...art.querySelectorAll('text')].map(node=>node.textContent);
      if(ending==='capture')eq(labels.includes(percent+'%') && labels.includes(speed),'score and grab speed printed on card');
      else eq(labels.includes(budget)&&labels.includes(Readout.speed(norm(flight.pos.v),flight.soft)+' m/s'),'loss metrics printed on card');
      const savedCopy=Replays.copy;let copied;
      try{
        Replays.copy=text=>{copied=text;};click('copyChallenge');
        eq(copied.includes(outcomes[ending])&&Replays.parse(copied).seed===flight.seed,'challenge text can load directly');
        eq([budget,speed].every(s=>copied.includes(s)),'both metrics copied with replay');
        el('shareCard').querySelector('.close').click();eq(el('debrief').open,'return to debrief');
        click('copyEndSeed');eq(copied.endsWith(Replays.fragment(flight)),'debrief replay');
      }finally{Replays.copy=savedCopy;}
      el('debrief').close();
    }
    configure(0,'Straight-Line');advance(600);eq(!el('debriefShare').hidden,'named flights share their challenge code');
  });
  test('A projected flyby identifies the same instant on both charts',()=>{
    const s={...flight,mode:'Straight-Line',pose:Flight.poses[0],time:20,done:'oxygen',
      initial:{...flight.initial,p:[1,-8,-12],v:[0,1,0]},log:{releases:[],fast:[]},misses:0,finishedAt:new Date()};
    for(const [z,annotated] of [[-12,true],[12,true],[3,false]]){
      s.initial.p[2]=z;s.pos=Flight.motion(s.initial,s.time,s.mode);
      for(const wide of [true,false]){
        const svg=new DOMParser().parseFromString(FlightLog.card(s,wide),'image/svg+xml');
        const plots=[...svg.querySelectorAll('.cardPlot')];
        eq(plots.length===2&&plots.every(p=>!!p.querySelector('.crossingMark')===annotated),'paired crossing markers');
        if(annotated){
          const [upper,lower]=plots.map(p=>p.querySelector('.crossingMark circle'));
          eq(upper.getAttribute('cx')===lower.getAttribute('cx')&&upper.getAttribute('cy')!==lower.getAttribute('cy'),'shared along-track axis, different vertical position');
          eq(svg.documentElement.textContent.includes('0:08 · Z = '+Readout.signed(z,2)+' m')&&svg.documentElement.textContent.includes('5.00 m clear'),'measured event time, signed Z and 3D gap');
        }
      }
    }
  });
  test('Directional coast for closure, recession, a miss and an orbital bend',()=>{
    for(const [mode,position,velocity] of [
      ['Straight-Line',[0,-20,0],[0,.07,0]],['Straight-Line',[0,-20,0],[0,-.07,0]],
      ['Straight-Line',[2,-20,9],[.02,.08,.012]],['Orbital',[12,-19,8],[-.042,.058,-.015]]
    ]){
      fixture(mode,false,position,velocity);advance(.1);
      const [az,elev]=Flight.angles(velocity);
      const camera=(offset,small=false)=>Visor.camera(flight.pos.p,az+offset,offset===180?-elev:elev,640,320,small);
      const glyph=Visor.courseGlyphs(camera(0),flight,640,320);
      const reverse=Visor.courseGlyphs(camera(180,true),flight,640,320);
      eq(glyph.visible&&reverse.behind&&!reverse.visible,'bearing in forward and aft');
      if(mode==='Straight-Line')eq(!glyph.heads.length,'end-on fallback');
      else{
        eq(glyph.heads.length>0,'orbital arrowheads');const arrow=glyph.heads[0];
        const cam=camera(0),ahead=cam.screen(cam.world(Flight.motion(flight.anchor,arrow.t+.1,mode).p));
        eq(Math.cos(arrow.angle)*(ahead[0]-arrow.at[0])+Math.sin(arrow.angle)*(ahead[1]-arrow.at[1])>0,'points to later time');
        const partial=Array.from({length:100},(_,i)=>camera(i-50)).find(cam=>{
          const inside=t=>{const p=cam.world(Flight.motion(flight.anchor,t,mode).p);const xy=cam.screen(p);return p[2]>0&&xy[0]>8&&xy[0]<632&&xy[1]>15&&xy[1]<302;};
          const horizon=flight.forecast.hits[0]?.t??flight.limit;
          return inside(horizon*.12)&&!inside(horizon*.92);
        });
        eq(partial&&Visor.courseGlyphs(partial,flight,640,320).visible,'track bends out of frame');
      }
      for(const small of [false,true]){
        const canvas=small?aft:visor;Visor.render(canvas,az,elev,flight,small);Visor.render(canvas,az+180,-elev,flight,small);
      }
      instruments();eq(el('rate').textContent[0]===(Flight.dot(unit(sub(position,Flight.nearest(position))),velocity)<0?'-':'+'),'signed range rate');
    }
  });

  test('Coast depth is visible in both cameras and an end-on range ends at contact or oxygen expiry',()=>{
    for(const [model,speed] of [['Orbital',.07],['Straight-Line',.07],['Straight-Line',-.07]]){
      const velocity=model==='Orbital'?[-.042,.058,-.015]:[0,speed,0];
      fixture(model,false,model==='Orbital'?[12,-19,8]:[0,-20,0],velocity);advance(.1);
      const [az,elevation]=Flight.angles(velocity);
      for(const canvas of [visor,aft]){
        const ctx=canvas.getContext('2d'),dashes=[],labels=[];
        const stroke=ctx.stroke,fillText=ctx.fillText;
        ctx.stroke=function(){
          if(this.getLineDash().length)dashes.push({width:this.lineWidth,red:parseInt(this.strokeStyle.slice(1,3),16)});
          stroke.call(this);
        };
        ctx.fillText=function(...args){labels.push(args[0]);fillText.apply(this,args);};
        try{Visor.render(canvas,az,elevation,flight,canvas===aft);}
        finally{ctx.stroke=stroke;ctx.fillText=fillText;}
        const closeDash=dashes[0],farDash=dashes.at(-1);
        eq(closeDash.width>farDash.width&&closeDash.red>farDash.red,'nearer coast is thicker and brighter');
        if(model==='Straight-Line'){
          const hit=flight.forecast.hits[flight.hitIndex],end=hit||flight.forecast.path.at(-1);
          const metres=Math.round(norm(sub(end.p,flight.pos.p)));
          eq(labels.includes(metres+' m '+(hit?'to contact':'at O₂ expiry')),'end-on distance from suit');
        }else{
          const cam=Visor.camera(flight.pos.p,az,elevation,640,320,canvas===aft);
          const arrows=Visor.courseGlyphs(cam,flight,640,320).heads;
          eq(arrows.length>0,'curved coast has arrows');
          for(const arrow of arrows)close(arrow.range,norm(sub(Flight.motion(flight.anchor,arrow.t,model).p,flight.pos.p)));
        }
      }
    }
  });

  test('Empty rack ends a missed flight at the last actual release',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(const soft of [false,true]){
      configure(0,mode,soft);set('power',55);
      const sorted=[6,0,1,2,7,3,8,4,5];
      eq([...el('tools').children].map(b=>b.id).join()===sorted.map(i=>'tool'+i).join(),'ascending visible rack');
      for(const [slot,i] of sorted.entries()){
        const key=String(slot+1);keys(key);
        eq(selected===i&&el('tool'+i).querySelector('.hotkey').textContent===key,'number key selects displayed tool');
        click('throw');eq(flight.log.releases.at(-1).tool===i,'record preserves physical item');
      }
      eq(flight.mask===0&&flight.throws===9&&flight.done==='stranded','flight ends on ninth throw');
      completeLossTransition();
      close(flight.time,flight.log.releases.at(-1).time);eq(flight.time<10,'no expiry wait');
      click('viewLog');eq(el('logSummary').textContent.includes('Out of tools')&&el('logSummary').textContent.includes('0/9')&&el('logSummary').textContent.includes('Closest approach flown'),'stranded log');
      eq(el('logThrows').children.length===9,'all releases in log');
      el('flightLog').close();click('retry');eq(flight.mask===Flight.fullRack&&!flight.done,'retry restores all nine');
    }
  });
  test('Last tool preserves a safe coast and ends unavoidable overspeed at release',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(const [soft,velocity,result] of [[true,.05,'capture'],[false,.12,'capture'],[true,.12,'overspeed']]){
      fixture(mode,soft,[0,-8,0],[0,velocity,0]);
      flight.mask=1<<6;choose(6);setView([0,-1,0]);set('power',10);click('throw');
      const hit=flight.forecast.hits[0];eq(hit.t>40,'intercept still in the future');
      if(result==='overspeed'){
        eq(flight.done===result&&!running&&flight.log.fast.length===0,'no waiting or invented impact');
        eq(el('endFastEntry').hidden,'a forecast alone does not count as a measured entry');
        close(flight.time,flight.log.releases[0].time);
        eq(el('endCopy').textContent.includes(Readout.speed(hit.speed)+' m/s')&&el('endTitle').textContent.includes('Too fast to grab'),'explains projected overspeed');
        completeLossTransition();
      }else{
        eq(!flight.done&&running,'reachable coast stays live');
        advance(flight.limit);eq(flight.done===result,'actual grab');
        close(flight.time,flight.log.releases[0].time+hit.t,.00001);
      }
      el('debrief').close();
    }
  });
  test('Game over darkens both views, locks controls and clears on a new flight',()=>{
    configure(0,'Straight-Line',true,true);click('pause');advance(flight.limit);
    const deck=el('flightDeck'),due=lossDebriefAt;
    eq(deck.classList.contains('is-lost')&&!deck.classList.contains('is-paused'),'distinct loss state');
    for(const canvas of [visor,aft]){
      const flag=canvas.parentElement.querySelector('.gameOverFlag'),style=getComputedStyle(flag);
      const bounds=flag.getBoundingClientRect(),view=canvas.getBoundingClientRect();
      eq(style.display==='grid'&&style.placeItems==='center'&&flag.textContent==='GAME OVER','centered title');
      const split=canvas===visor&&deck.querySelector('.rack').getBoundingClientRect().top>=view.bottom-1;
      const right=split?deck.querySelector('.metrics').getBoundingClientRect().left:view.right;
      const top=split?deck.querySelector('.aftPod').getBoundingClientRect().bottom:view.top;
      close(bounds.left+bounds.width/2,(view.left+right)/2,1);
      close(bounds.top+bounds.height/2,(top+view.bottom)/2,1);
      const visual=getComputedStyle(canvas);
      eq(visual.animationName==='visor-power-down'||visual.filter.includes('brightness(0.18)'),'camera power-down');
    }
    eq(el('clockRate').disabled&&el('throw').disabled&&el('power').disabled&&el('assists').inert,'flight controls locked');
    eq(getComputedStyle(deck.querySelector('.rack')).filter.includes('brightness'),'rack darkened');
    keys('p');keys('Enter');eq(!running&&!el('debrief').open&&flight.throws===0,'keys cannot bypass the transition');
    completeLossTransition();el('debrief').close();click('pause');eq(el('debrief').open,'can reopen mission debrief');
    click('retry');eq(!deck.classList.contains('is-lost')&&!el('clockRate').disabled&&!el('assists').inert,'retry restores cockpit');
    click('pause');advance(flight.limit);eq(lossDebriefAt!==null,'another loss scheduled');
    click('storyEntry');updateLossDebrief(Math.max(due,performance.now())+2000);
    eq(flight.lesson===0&&!flight.done&&!el('debrief').open,'new flight cancels old reveal');
  });
  test('Ten-minute oxygen supply across flight modes, lessons and retries',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(const story of [false,true])for(const soft of [false,true]){
      configure(3,mode,soft,story);
      eq(flight.limit===600&&el('oxygen').textContent==='10:00','fresh flight '+[mode,story,soft]);
    }
    enterLesson('storyEntry');click('pause');advance(450);instruments();
    eq(!flight.done&&el('oxygen').textContent==='2:30','First rescue continues past its former deadline');
    advance(150);
    eq(flight.done==='oxygen'&&flight.time===600&&el('oxygen').textContent==='0:00','Story expires at ten minutes');
    completeLossTransition();click('retry');
    eq(flight.lesson===0&&el('oxygen').textContent==='10:00','retry starts First rescue with full oxygen');
    click('pause');advance(60);click('skipLesson');
    eq(!flight.story&&el('oxygen').textContent==='9:00','manual handover preserves remaining oxygen');
  });
  test('Clock, speed gauge and XYZ telemetry',()=>{
    configure(0,'Straight-Line');eq(el('clockRate').type==='range','play speed slider');
    const slider=el('clockRate');
    eq(slider.min==='0'&&slider.max==='3'&&slider.step==='1','four detents');
    for(const [i,multiplier] of [1,10,20,30].entries()){
      set('clockRate',i);eq(rate===multiplier&&el('rateLabel').textContent===multiplier+'×','detent label');
      const time=flight.time;sync(lastTime+1000);close(flight.time-time,multiplier,.00001);
    }
    click('throw');eq(rate===1&&slider.value==='0','release resets to first stop');
    for(const soft of [true,false]){
      fixture('Straight-Line',soft,[5,-18,3],[-.011,.105,.023]);instruments();
      eq(el('speedGauge').classList.contains('over')===soft && el('speedRef').hidden===!soft && (soft?el('speedRef').textContent.includes('0.080'):el('speedGauge').classList.contains('unlimited')),'threshold');
      eq(el('velX').textContent==='-0.0110'&&el('velY').textContent==='+0.1050'&&el('velZ').textContent==='+0.0230','signed axes');
      eq(el('suitMass').textContent===Flight.mass(flight.mask).toFixed(1)+' kg','mass');
    }
  });
  test('Backdrop dismisses only the active dialog',()=>{
    configure(0,'Straight-Line');
    const backdrop=d=>{
      const r=d.getBoundingClientRect(),x=r.left-1,y=r.top+2;
      pointer(d,'pointerdown',15,x,y);pointer(d,'pointerup',15,x,y);pointer(d,'click',15,x,y);
    };
    for(const [id,open] of [['guide','manual'],['setup','new']]){
      click(open);const d=el(id),r=d.getBoundingClientRect();
      pointer(d,'pointerdown',15,r.left+4,r.top+4);pointer(d,'click',15,r.left-1,r.top+3);
      eq(d.open,'inside press dragging out stays open');backdrop(d);eq(!d.open&&!running,'close while paused');
    }
    click('pause');advance(flight.limit);completeLossTransition();click('viewLog');backdrop(el('flightLog'));
    eq(!el('flightLog').open&&el('debrief').open,'back to debrief');backdrop(el('debrief'));eq(!el('debrief').open,'back to cockpit');
  });

  test('Miss hints follow the forward visor, including diagonals and depth',()=>{
    // At heading 0 the forward axis is +X, screen right is −Y, and up is +Z.
    eq(trimHint([0,-1,0],0,0).includes('right'),'right');
    eq(trimHint([0,-1,0],180,0).includes('left'),'left after half-turn');
    eq(trimHint([0,-1,1],0,0).includes('up and right'),'diagonal');
    eq(trimHint([0,0,1],0,90).includes('straight ahead'),'looking up at the throw');
    eq(trimHint([1,0,0],180,0).includes('behind'),'backward pitch');
    eq(trimHint([0,0,0],0,0)==='','no fabricated direction');
    for(const mode of ['Straight-Line','Orbital']){
      fixture(mode,false,[-20,0,10],[.08,0,0]);flight.story=false;
      setView([1,0,0]);advance(1);nav();
      eq(el('advice').textContent.includes('Aim up')&&el('advice').textContent.includes('forward visor'),'in-flight cue '+mode);
      const near=flight.forecast.near;
      setView(sub(near.p,near.bar));nav();
      eq(el('advice').textContent.includes('straight ahead'),'faces actual miss in '+mode);
    }
  });
  test('Nine closely spaced release labels clear the trace in both panes',()=>{
    for(const coincident of [false,true]){
      configure(2,'Orbital',true);set('power',30);
      for(const [n,tool] of rackOrder.entries()){
        if(n&&!coincident)advance(n<=3?30:1);
        choose(tool);click('throw');
      }
      eq(flight.done==='stranded','nine real releases');completeLossTransition();click('viewLog');
      for(const svg of el('logPanes').querySelectorAll('svg')){
        const marks=[...svg.querySelectorAll('.releaseMark')];
        const traces=[...svg.querySelectorAll('polyline')].map(p=>Array.from(p.points,v=>[v.x,v.y]));
        const prior=[];
        eq(marks.length===9,'all labels');
        for(const [i,mark] of marks.entries()){
          const [anchor,badge]=mark.querySelectorAll('circle'),x=badge.cx.baseVal.value,y=badge.cy.baseVal.value;
          eq(mark.textContent===String(i+1)&&badge.r.baseVal.value<=6,'small numbered badge');
          eq(Math.hypot(x-anchor.cx.baseVal.value,y-anchor.cy.baseVal.value)>24,'leader offset');
          eq(x>=38&&x<=400&&y>=23&&y<=228,'inside plot');
          eq(prior.every(([u,v])=>Math.hypot(x-u,y-v)>=14),'separate badges');prior.push([x,y]);
          for(const trace of traces)for(let j=1;j<trace.length;j++){
            const [a,b]=trace[j-1],[c,d]=trace[j],dx=c-a,dy=d-b;
            const f=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1);
            eq(Math.hypot(x-a-f*dx,y-b-f*dy)>8,'clear of coast');
          }
        }
      }
      el('flightLog').close();el('debrief').close();
    }
  });
  test('Each opening and model has its own rescue call, with a separate drill epilogue',()=>{
    const calls=new Set();
    for(let index=0;index<6;index++){
      for(const mode of ['Straight-Line','Orbital']){
        configure(index,mode);
        finish('capture');
        const call=el('endCopy').textContent;
        eq(el('lossEpilogue').hidden,'capture keeps its own ending');
        calls.add(call);
        const credit=el('endCopy').querySelector('.attribution');
        eq(credit.textContent.startsWith('— ')&&getComputedStyle(credit).whiteSpace==='nowrap','unbroken radio credit');
        eq(!el('upmassHero').hidden&&el('hardGrab').nextElementSibling===el('upmassHero'),'original drill appends epilogue');
        checkDebriefSpacing();
        el('debrief').close();
        configure(index,mode);
        click('tool4');click('throw');
        eq(flight.log.releases.some(r=>r.tool===4),'original drill released');
        finish('capture');
        eq(el('endCopy').textContent===call&&el('upmassHero').hidden,'same call without award');
        el('debrief').close();
      }
    }
    eq(calls.size===12,'twelve distinct rescue calls');
    fixture('Straight-Line',false,[0,-2,0],[0,.2,0]);advance(3);
    eq(flight.done==='capture'&&!el('hardGrab').hidden,'hard catch adds its own paragraph');
    checkDebriefSpacing();el('debrief').close();
    configure(0,'Straight-Line');advance(flight.limit);completeLossTransition();
    eq(el('upmassHero').hidden&&!el('endCopy').querySelector('.attribution'),'loss clears both parts of the welcome');
  });
  test('Guide topics scroll between anchored controls and work by keyboard',()=>{
    const guide=el('guide'),reader=guide.querySelector('.guideReading');
    const tabs=[...guide.querySelectorAll('[role="tab"]')];
    const panel=tab=>el(tab.getAttribute('aria-controls'));
    function selected(tab){
      eq(tabs.every(item=>item.tabIndex===(item===tab?0:-1) &&
        (item.getAttribute('aria-selected')==='true')===(item===tab) &&
        panel(item).hidden===(item!==tab) && panel(item).getAttribute('aria-labelledby')===item.id),'one associated topic and tab');
      eq(document.activeElement===tab,'focus follows the active topic');
    }
    el('manual').focus();click('manual');selected(tabs[0]);
    const head=guide.querySelector('.dialogHead'),foot=guide.querySelector('.dialogFoot');
    const bounds=()=>[head,guide.querySelector('.guideTabs'),foot].map(node=>node.getBoundingClientRect().top);
    const initial=bounds();
    eq(head.getBoundingClientRect().top>=0 && foot.getBoundingClientRect().bottom<=innerHeight,'title and exit fit');
    for(const nextTab of tabs.slice(1)){
      const visible=reader.querySelector('[role="tabpanel"]:not([hidden])');
      reader.scrollTop=reader.scrollHeight;
      const next=visible.querySelector('.guideNext');
      eq(next.textContent.includes(nextTab.textContent),'next names the destination');
      eq(next.getBoundingClientRect().bottom<=foot.getBoundingClientRect().top+1,'next fits above the footer');
      eq(bounds().every((value,i)=>Math.abs(value-initial[i])<1),'title, tabs and footer stay put');
      next.click();selected(nextTab);eq(reader.scrollTop===0,'new topic begins at the top');
    }
    eq(!panel(tabs.at(-1)).querySelector('.guideNext'),'final topic ends at credits');
    keys('ArrowRight',false,tabs.at(-1));selected(tabs[0]);
    keys('ArrowLeft',false,tabs[0]);selected(tabs.at(-1));
    keys('Home',false,tabs.at(-1));selected(tabs[0]);
    keys('End',false,tabs[0]);selected(tabs.at(-1));
    tabs[3].click();selected(tabs[3]);
    reader.scrollTop=reader.scrollHeight;eq(reader.scrollTop>0,'navigation has a scrollable reading pane');
    eq(!guide.scrollTop && reader.scrollWidth<=reader.clientWidth+1,'only vertical reading scroll');
    guide.querySelector('.primary.close').click();eq(!guide.open,'footer returns to cockpit');
    click('manual');selected(tabs[3]);tabs[0].click();
  });
  test('Guide and tutorial introduce recoil and the original mission',()=>{
    click('manual');const guide=el('guide').textContent.replace(/\s+/g,' ');
    eq(el('captureRule').querySelector('[value="firm"]').textContent==='Firm capture ≤ 0.120 m/s','public Firm capture option');
    eq(guide.includes('Firm (up to 0.120 m/s)'),'guide explains the Firm limit');
    eq(['presumed irretrievable','Newton’s third law','wrench','“unmanned” X-99 orbital spaceplane','night of the new moon','reserve oxygen'].every(s=>guide.includes(s)),'guide premise and backstory');
    const [release,dedication,contact]=el('guide').querySelectorAll('.credits p');
    const version=document.querySelector('.brand .version').textContent.slice(1);
    eq(release.textContent==='Fastball 3D version '+version+' · last updated '+el('gameUpdated').textContent,'version and date lead the credits');
    eq(dedication.textContent==='an AvaniNet game © 2026 // dedicated to the legends of tgirl baseball everywhere','credit line');
    eq(contact.textContent==='avani@avaninet.com'&&contact.querySelector('a').getAttribute('href')==='mailto:avani@avaninet.com','credit contact');
    enterLesson('replayLesson');
    eq(['predict your recoil','Face away','95%'].every(s=>el('lessonCue').textContent.includes(s)),'optional prediction and opening controls');
    eq(['Mission specialist Capt. Tommi Dylan','former high-school star pitcher','cold-reboot an inference server'].every(s=>el('brief').textContent.includes(s)),'character in opening');
  });
  test('First rescue compares an optional prediction with the measured recoil',()=>{
    for(const answer of ['with','opposite','skip',null]){
      beginLesson(0);click('away');choose(0);changePower(55);
      if(answer){
        click('lessonAction');eq(el('recoilQuestion').open,'prediction opens');
        const button=el('recoilChoices').querySelector('button[value="'+answer+'"]'),rect=button.getBoundingClientRect();
        eq(rect.width>0 && rect.left>=0 && rect.right<=innerWidth && rect.bottom<=innerHeight,'choice fits');
        click('throw');eq(!flight.throws,'modal guards the pitch');
        button.click();eq(!el('recoilQuestion').open && !started && !running && flight.lesson===0,'choosing preserves staged flight');
      }
      const before=flight.pos.v.slice();click('throw');
      const change=norm(sub(flight.pos.v,before)).toFixed(3),message=el('message').textContent;
      eq(flight.throws===1 && message.includes(change+' m/s opposite the '+Flight.gear[0].name.toLowerCase()),'feedback uses actual tool and velocity change');
      eq(message.includes('You called it.')===(answer==='opposite') && message.includes('You predicted recoil with the tool.')===(answer==='with'),'choice-specific feedback');
    }
  });
  test('New flight keeps the scenario grid and launch controls usable',()=>{
    click('new');
    const radios=Array.from(document.querySelectorAll('#scenario input[type=radio]'));
    for(const radio of radios){
      const caption=radio.closest('label').querySelector('.scenarioCaption').firstChild.textContent.trim();
      eq(caption===Flight.opening(Number(radio.value),0,false).name,'setup and cockpit share the scenario name');
    }
    eq(radios.map(r=>r.value).join()==='0,1,3,2,4,5','six scenarios in row order');
    const boxes=radios.map(r=>r.closest('label').getBoundingClientRect());
    eq(boxes[0].top===boxes[2].top && boxes[3].top===boxes[5].top && boxes[3].top>boxes[0].bottom,'two distinct rows');
    eq(boxes[2].left>boxes[1].left && boxes[1].left>boxes[0].left && boxes[2].left===boxes[5].left,'random scenarios share the right column');
    click('pick-3');keys('ArrowDown',false,el('pick-3'));
    eq(el('pick-5').checked && document.activeElement===el('pick-5'),'down selects and focuses Random Dodgeball');
    const seed=el('seed').value;
    click('pick-5');keys('Enter',false,el('pick-5'));
    eq(el('setup').open && el('seed').value===seed,'reselecting keeps the generated seed');
    const body=el('setupBody'),launch=el('setupForm').querySelector('[type=submit]');
    const before=launch.getBoundingClientRect();
    eq(before.top>=body.getBoundingClientRect().bottom-1 && before.bottom<=innerHeight,'launch visible with seed controls expanded');
    body.scrollTop=body.scrollHeight;
    close(launch.getBoundingClientRect().top,before.top,.5);
    keys('Home',false,el('pick-5'));eq(el('pick-0').checked && !el('seedGroup').hidden,'Home restores the fixed opening');
  });
  test('Dodgeball setup, prediction, coach, clock protection and collision ending',()=>{
    click('new');
    click('pick-4');
    eq(!el('seedGroup').hidden && el('setupBrief').textContent.includes('bent equipment frame'),'incident briefing');
    el('setup').close();
    for(const mode of ['Straight-Line','Orbital']){
      configure(4,mode,true,true);
      eq(!el('coachControl').hidden && flight.soft && flight.story,'challenge rules');
      click('showPreview');setView(flight.pos.p);changePower(95);choose(5);
      const preview=predictThrow();
      eq(preview.forecast.debris.hit?.body===Debris.pieces[0] && describePreview(preview).includes('Cover impact'),'preview identifies the cover');
      click('throw');
      const hit=flight.forecast.debris.hit;
      close(hit.t,preview.forecast.debris.hit.t,.002);
      eq(el('coast').textContent.includes('Cover impact'),'collision overrides station advice');
      el('dodgeCoach').checked=true;el('dodgeCoach').onchange();
      eq(coachCache.aim && el('advice').textContent.includes('100%'),'tested directional suggestion');
      const suggestion=coachCache.aim;
      const next=Flight.release(flight.pos,suggestion.tool,100,suggestion.dir,flight.mask);
      eq(!Debris.forecast(next,flight.time,600-flight.time,mode).hit,'suggestion clears both');
      paintVisors();
      setClockStop(3);advance(Math.max(0,hit.t-Debris.warningLead)+1);
      eq(rate===1&&!el('clockWarning').hidden && el('clockRate').closest('label').classList.contains('debrisBrake'),'1x and visible reason');
      set('clockRate',3);eq(rate===1,'inside warning window protection persists');
      advance(hit.t+1);
      eq(flight.done==='collision' && Math.abs(flight.time-hit.t)<.015,'time of impact');
      const glass=document.querySelector('.visorFracture'),pane=visor.getBoundingClientRect();
      eq(getComputedStyle(glass).display==='block' && !glass.closest('.aft'),'collision cracks the forward glass');
      const center=el('impactCracks').getPointAtLength(0).matrixTransform(glass.getScreenCTM());
      eq(center.x>pane.left+.45*pane.width && center.x<pane.left+.65*pane.width &&
        center.y>pane.top+.30*pane.height && center.y<pane.top+.60*pane.height,'fracture starts in the central visor');
      updateLossDebrief(lossDebriefAt);
      eq(!el('collisionEpilogue').hidden && el('lossEpilogue').hidden && el('collisionEpilogue').textContent.includes('jiggled something loose'),'Bern collision ending');
      checkDebriefSpacing();
      click('viewLog');eq(el('logEvents').textContent.includes('Debris collision'),'log records collision');
      eq(el('logPanes').querySelectorAll('.debrisTrack').length===4 && !el('logDebrisKey').hidden,'both pieces plotted on both axes');
      el('flightLog').close();click('openShareCard');
      const art=el('cardArt');
      checkCardOutcome(art,'collision');
      eq(art.querySelectorAll('.debrisTrack').length===4 && art.querySelector('.debrisArrow') && art.querySelectorAll('.debrisKey').length===1,'both debris tracks on each chart with one gap key');
      eq(art.textContent.includes('Dodgeball') && !el('copyEndSeed').hidden && art.textContent.includes(Challenge.encode(flight)),'fixed incident card');
      el('shareCard').close();el('debrief').close();
      el('showPreview').checked=false;el('dodgeCoach').checked=false;
    }
    configure(3,'Straight-Line');
    eq(getComputedStyle(document.querySelector('.visorFracture')).display==='none','new flight clears the glass');
    eq(el('coachControl').hidden && !flight.forecast.debris && el('clockWarning').hidden,'random drift restored');
  });
  test('Dodgeball detour, frame snag and soft grab through flight controls',()=>{
    for(const mode of ['Straight-Line','Orbital'])for(const turnBack of [false,true]){
      configure(4,mode,true);advance(12);
      function fire(c){
        choose(c.tool);changePower(c.power);setView(Flight.direction(c.az,c.el));click('throw');
      }
      fire(Flight.command(Flight.transfer(flight.pos,[3,0,3],420,mode),5,flight.mask));
      advance(24);fire({tool:7,az:0,el:-90,power:100});
      eq(flight.forecast.debris.hit?.body.short==='Frame','second piece crosses detour');
      if(turnBack){
        advance(149);
        fire(Flight.command(Flight.transfer(flight.pos,[3,0,3],275,mode),8,flight.mask));
        eq(!flight.forecast.debris.hit && el('clockWarning').hidden,'safe return resets brake');
        setClockStop(3);advance(415);
        eq(flight.done==='capture' && flight.time<450 && flight.throws===3,'three-throw soft grab');
      }else{
        const at=flight.time+flight.forecast.debris.hit.t;
        setClockStop(3);advance(at-flight.time);
        eq(!flight.done&&rate===1 && !el('clockWarning').hidden,'large fast step stops before frame');
        advance(600);
        close(flight.time,at,.005);
        updateLossDebrief(lossDebriefAt);
        eq(flight.done==='collision' && el('endCopy').textContent.startsWith('Pack snagged.'),'actual frame snag');
      }
      eq(el('debrief').open,'appropriate ending');checkDebriefSpacing();click('retry');
      eq(flight.index===4 && flight.mode===mode && flight.soft && flight.mask===Flight.fullRack,'retry restores same challenge');
    }
  });
  test('Dodgeball opening separates both hazards from the station in the forward visor',()=>{
    start(4,'Orbital',true);
    const width=visor.clientWidth,height=visor.clientHeight;
    const camera=Visor.camera(flight.pos.p,yaw,pitch,width,height,false,true);
    function bounds(points){
      const projected=points.map(p=>camera.screen(camera.world(p)));
      return [0,1].map(axis=>{
        const values=projected.map(p=>p[axis]);
        return {min:Math.min(...values),max:Math.max(...values)};
      });
    }
    const station=bounds(Station.parts.flatMap(part=>part.faces.flatMap(face=>face.points)));
    for(const body of Debris.pieces){
      const debris=bounds(body.mesh.faces.flatMap(face=>face.vertices.map(v=>Flight.add(v,body.p))));
      eq(debris.some((span,i)=>span.min>station[i].max+3 || span.max<station[i].min-3),body.short+' separated from station');
      eq(debris.every((span,i)=>span.min>0 && span.max<[width,height][i]),body.short+' in view');
    }
  });
  test('Challenge codes switch scenarios and restore exact flight rules',()=>{
    click('new');set('seed','f1b-5011g7');
    eq(setupRules().index===5 && setupPoseId===16 && el('captureRule').value==='soft','loaded pose, family and grab rule');
    const old=flight;el('seed').value='F1B-5011G8';el('setupForm').requestSubmit();
    eq(el('seed').getAttribute('aria-invalid')==='true' && flight===old,'invalid checksum does not launch');
    set('seed','F1B-5011G7');el('setupForm').requestSubmit();
    eq(flight.index===5 && flight.seed===2560 && Challenge.encode(flight)==='F1B-5011G7','exact canonical code');
  });
  test('Eight Random Dodgeball layouts open, frame both pieces and restore their own replay',()=>{
    for(const [i,layout] of Debris.layouts.entries()){
      const row=i*512,id=Catalog.debrisKey(row),expected=Debris.layoutPieces(id);
      const code=Challenge.encode({index:5,seed:row,mode:'Orbital',soft:false,story:false});
      click('new');set('seed',code.toLowerCase());
      eq(el('pick-5').checked && el('seedPreview').textContent.includes(layout.name),'layout named in setup');
      el('setupForm').requestSubmit();
      eq(flight.seed===row && flight.index===5,'launched selected layout');
      const w=visor.clientWidth,h=visor.clientHeight,cam=Visor.camera(flight.pos.p,yaw,pitch,w,h,false,true,flight.visorLens);
      const view=visor.getBoundingClientRect();
      const panels=Array.from(visor.closest('.deck').querySelectorAll('.metrics,.pitchPod,.aftPod'),p=>p.getBoundingClientRect());
      for(const [j,body] of flight.debrisPieces.entries()){
        eq(JSON.stringify([body.p,body.v])===JSON.stringify([expected[j].p,expected[j].v]),'selected debris state');
        for(const p of body.mesh.faces.flatMap(f=>f.vertices)){
          const [x,y]=cam.screen(cam.world(Flight.add(body.p,p)));
          eq(x>0 && y>0 && x<w && y<h,'both complete pieces are in the visor');
          eq(panels.every(r=>view.left+x<r.left || view.left+x>r.right || view.top+y<r.top || view.top+y>r.bottom),'debris is clear of the cockpit panels');
        }
      }
      const fragment=Replays.fragment(flight);
      start(0,'Straight-Line',false);Replays.openHash(fragment);
      eq(flight.seed===row && flight.debrisPieces[1].v.join()===expected[1].v.join(),'shared Dodgeball opening');
    }
    eq(!Replays.parse('DB2-00FFFFFF') && !Replays.parse('DB1-00000000'),'validation uses the catalog for the supplied version');
  });
  test('New flight offers qualified fixed station attitudes in all 72 configurations',()=>{
    start(0,'Straight-Line',false);click('new');
    eq(!el('randomOrientation').checked,'default orientation is standard');
    el('setup').close();
    for(let index=0;index<6;index++)for(const mode of ['Straight-Line','Orbital'])
      for(const rule of ['none','firm','soft'])for(const story of [false,true]){
        click('new');click('pick-'+index);
        if(index===3)setupSeed=0;
        if(index===5)setupSeed=2560;
        document.querySelector('input[name=model][value="'+mode+'"]').checked=true;
        el('captureRule').value=rule;el('storyMode').checked=story;
        chooseSetupPose();updateSetup();if(!el('randomOrientation').checked)click('randomOrientation');
        el('setupForm').requestSubmit();
        eq(!el('setup').open && flight.pose.id && flight.index===index && flight.mode===mode && flight.story===story,'launch '+[index,mode,rule,story]);
        eq(flight.soft===(rule==='firm'?'firm':rule==='soft'),'grab rule');
        const restored=Replays.parse(Replays.fragment(flight));
        eq(restored.poseId===flight.pose.id && restored.index===index && restored.seed===flight.seed,'replay identifies opening and pose');
        const base=Flight.opening(index,flight.seed,story);eq(base.p.join()===flight.initial.p.join(),'opening position preserved');
      }
    start(0,'Straight-Line',false);
  });
  test('Tilted named flight previews, projects, shares and retries the same catch',()=>{
    start(0,'Straight-Line',true);click('new');click('randomOrientation');el('setupForm').requestSubmit();
    const pose=flight.pose,hash=Replays.fragment(flight);
    el('showPreview').checked=true;const staged=predictThrow();
    eq(staged.pose===pose,'preview uses the selected station');
    // Fly a known coast into the local thin face at 30x.
    const p=pose.world([5,-5.6,3]),v=pose.world([0,.05,0]);
    flight.initial={...flight.initial,p,v};flight.pos={p,v};flight.time=0;reseat();
    setClockStop(3);advance(150);
    eq(flight.done==='capture' && Math.abs(flight.time-80)<1e-6,'continuous oriented grab');
    click('viewLog');eq(el('logPanes').querySelectorAll('.grabEnvelope').length===2 && el('logSummary').textContent.includes(pose.label),'both log projections');
    el('flightLog').close();click('openShareCard');
    eq(el('cardArt').textContent.includes(pose.label) && el('cardArt').querySelector('.grabEnvelope'),'share card identifies the pose');
    el('shareCard').close();click('retry');eq(flight.pose===pose && flight.time===0,'retry holds pose');
    start(3,'Orbital',false,0);Replays.openHash(hash);
    eq(flight.index===0 && flight.pose===pose,'named replay opens directly');
    click('new');click('pick-3');el('seed').value=Challenge.encode({index:3,seed:0,mode:'Orbital',soft:false,story:false});click('loadSeed');
    eq(!el('randomOrientation').checked,'bare seed restores standard station');
    el('setup').close();beginLesson(0);eq(!flight.pose.id,'authored first rescue');
    start(0,'Straight-Line',false);
  });
  test('Near frame crossing reverses the hazard order and permits a manual Orbital soft grab',()=>{
    const code=2560;
    const mask=Catalog.mask(5,code),tilt=Flight.poses.findLast(p=>p.id && (mask&(1<<(p.id-1))));
    for(const pose of [Flight.poses[0],tilt]){
      start(5,'Orbital',true,code,false,null,{preview:true,coach:true},pose.id);click('pause');advance(12);
      const fire=c=>{choose(c.tool);changePower(c.power);setView(Flight.direction(c.az,c.el));click('throw');};
      fire(Flight.command(Flight.transfer(flight.pos,[3,0,3],420,'Orbital'),5,flight.mask));
      eq(flight.forecast.debris.hit?.body.short==='Frame','frame crosses the first pitch');
      click('showPreview');click('dodgeCoach');
      advance(24);fire({tool:7,az:165,el:38,power:100});
      eq(flight.forecast.debris.hit?.body.short==='Cover','cover crosses the detour');
      advance(144);fire({tool:8,az:-21,el:-36,power:100});advance(420);
      eq(flight.done==='capture' && flight.throws===3,'captured with three manual throws');
      click('openShareCard');eq(el('cardArt').textContent.includes(Challenge.encode(flight)),'new code on flight card');el('shareCard').close();
      click('retry');eq(flight.seed===code && flight.time===0 && flight.pose===pose,'retry restores opening and tilt');
      eq(el('showPreview').checked && el('dodgeCoach').checked,'retry restores the two starting aids');
    }
  });
  test('Unqualified poses are rejected by every import path',()=>{
    const code='F1B-000ZG7'; // Valid check digit, unqualified tilt for Dodgeball row zero.
    eq(!Replays.parse(code) && !Replays.parse('#seed='+code),'invalid pose even with valid checksum');
  });
  test('Seeded manual route, coach, log, card and retry use the selected debris',()=>{
    for(const mode of ['Straight-Line','Orbital']){
      const code=0;
      start(5,mode,true,code,false);click('pause');advance(12);
      const fire=c=>{choose(c.tool);changePower(c.power);setView(Flight.direction(c.az,c.el));click('throw');};
      fire(Flight.command(Flight.transfer(flight.pos,[3,0,3],420,mode),5,flight.mask));
      eq(flight.forecast.debris.hit?.body===flight.debrisPieces[0],'forecast uses seeded cover');
      el('dodgeCoach').checked=true;el('dodgeCoach').onchange();
      const aim=coachCache.aim;
      eq(aim && !Debris.forecast(Flight.release(flight.pos,aim.tool,100,aim.dir,flight.mask),flight.time,600-flight.time,mode,flight.debrisPieces).hit,'coach clears the two seeded objects');
      advance(24);fire({tool:7,az:0,el:-90,power:100});
      eq(flight.forecast.debris.hit?.body===flight.debrisPieces[1],'seeded frame crosses detour');paintVisors();
      advance(144);fire(mode==='Orbital'?{tool:8,az:17,el:83,power:91}:{tool:8,az:111,el:83,power:100});
      advance(415);eq(flight.done==='capture','soft capture on the catalog route');
      click('viewLog');eq(el('logSummary').textContent.includes(Challenge.encode(flight)) && el('logPanes').querySelectorAll('.debrisTrack').length===4,'seed and tracks in flight log');el('flightLog').close();
      click('openShareCard');eq(el('cardArt').textContent.includes(Challenge.encode(flight)) && el('cardArt').querySelectorAll('.debrisTrack').length===4,'seed and tracks on both projections');el('shareCard').close();
      const cover=flight.debrisPieces[0].p.join();
      click('retry');eq(flight.index===5 && flight.seed===code && flight.debrisPieces[0].p.join()===cover,'retry restores incident');
      el('dodgeCoach').checked=false;
    }
  });

  test('Sight-only controls, camera overlays and Story inventory',()=>{
    click('new');click('pick-5');click('setupManualNav');
    el('storyMode').checked=true;updateSetup();
    eq(el('setupBrief').textContent===separationBrief(5) && !el('seedPreview').textContent,'setup withholds opening telemetry');
    el('setupForm').requestSubmit();
    eq(flight.sightOnly && flight.story && !running && canPitch(),'Story lineup remains available');
    const visible=node=>node.getClientRects().length>0;
    eq(!visible(el('coast')) && !visible(el('range')) && !visible(el('speedGauge')) &&
      !visible(el('velX')) && !visible(el('visorHeading')) && !visible(el('assists')) &&
      !visible(el('impulseInfo')) && !el('budget').textContent.includes('m/s'),'navigation hidden');
    eq(el('showPreview').disabled && el('dodgeCoach').disabled && visible(el('manualNav')) &&
      visible(el('oxygen')) && visible(visor) && visible(aft),'both cameras, oxygen and checkbox available');
    const labels=[],original=CanvasRenderingContext2D.prototype.fillText;
    try{
      CanvasRenderingContext2D.prototype.fillText=function(text,...args){labels.push(text);return original.call(this,text,...args);};
      paintVisors();
    }finally{CanvasRenderingContext2D.prototype.fillText=original;}
    eq(!labels.some(t=>/DRIFT|COAST|CONTACT|NEAREST|AIM THROW|AFTER THROW|STN| HIT/.test(t)),'neither camera draws nav captions');
    setClockStop(2);click('throw');
    eq(running && rate===20 && flight.mask===Flight.fullRack && flight.throws===1,'Story throw reloads at the chosen speed');
    click('pause');click('manualNav');click('manualNav');
    eq(!running && canPitch() && !flight.manualThroughout,'guidance seen while paused clears credit');
    finish('capture');click('openShareCard');
    eq(!el('cardArt').textContent.includes('Manual throughout'),'mixed flight card');
    el('shareCard').close();click('retry');
    eq(flight.sightOnly && flight.manualThroughout && flight.story,'retry restores the starting choice');
    enterLesson('storyEntry');
    eq(flight.lesson===0 && !flight.sightOnly && !visible(el('manualNav')) && visible(el('assists')),'First rescue stays guided');
  });
  test('Sight-only approach speed, physical outcomes and challenge links',()=>{
    const aids={manual:true,preview:false,coach:false};
    start(4,'Straight-Line',true,0,false,null,aids);
    const shared=Replays.fragment(flight);eq(shared.startsWith('#seed=F2C'),'manual challenge prefix');
    click('pause');advance(12);setView(flight.pos.p);setClockStop(3);click('throw');
    const impact=flight.forecast.debris.hit;
    eq(impact && !el('message').textContent.includes('coast') && rate===30,'throw keeps selected speed');
    advance(impact.t-Debris.warningLead+1);set('clockRate',2);
    eq(rate===20 && el('clockWarning').hidden && !el('clockRate').closest('label').classList.contains('debrisBrake'),'no warning or clock lock');
    advance(impact.t-flight.age+1);
    eq(flight.done==='collision' && FlightLog.card(flight).includes('Manual throughout'),'real debris contact and full-run credit');
    eq(Replays.openHash(shared) && flight.sightOnly && !started,'manual link stages whole attempt');
    eq(Replays.openHash('#seed=F1B-5011G7') && !flight.sightOnly && flight.pose.id===16,'legacy link restores guided cockpit');
    fixture('Straight-Line','firm',[0,-9,0],[0,.125,0]);
    click('manualNav');setClockStop(3);advance(60);
    eq(rate===30 && flight.misses===1 && !el('message').textContent.includes('Fast entry'),'fast entry is logged silently');
    start(0,'Straight-Line',true,0,false,null,aids);click('pause');advance(12);setView(flight.pos.p);click('throw');advance(585);
    eq(flight.done==='capture' && Readout.aids(flight)==='Manual throughout','sight-only Soft capture');
    click('openShareCard');
    eq(el('cardArt').querySelector('desc').textContent.includes('Manual throughout') &&
      [...el('cardArt').querySelectorAll('text')].some(t=>t.textContent==='Manual throughout'),'credit on both visible and copied card');
    el('shareCard').close();el('debrief').close();
    start(0,'Straight-Line',true,0,false,null,aids);flight.mask=1<<5;click('pause');setView(stationDirection());click('throw');
    eq(!flight.mask && !flight.done && running,'empty rack continues on actual coast');
    advance(600);eq(flight.done==='oxygen','oxygen expiry ends the coast');
  });

  test('The navigation setting at launch determines the shared opening, Retry and Manual credit',()=>{
    start(4,'Straight-Line',false,0,false,null,{});click('showPreview');click('dodgeCoach');
    eq(Replays.parse(Replays.fragment(flight)).startingAids.coach,'staged Coach is shareable');
    click('manualNav');
    const manual=Replays.fragment(flight);
    eq(!started && flight.manualThroughout && manual.startsWith('#seed=F2'),'staged Manual changes the opening');
    eq(!el('showPreview').checked && !el('dodgeCoach').checked && !flight.startingAids.preview && !flight.startingAids.coach,'predictive aids cleared');
    click('manualNav');
    eq(!flight.manualThroughout && Replays.fragment(flight).startsWith('#seed=F1'),'staged return to navigation updates opening');
    click('manualNav');click('pause');
    eq(Readout.aids(flight)==='Manual throughout' && Replays.fragment(flight)===manual,'launched in Manual');
    finish('capture');click('retry');
    eq(flight.sightOnly && flight.manualThroughout && Replays.fragment(flight)===manual,'Retry restores F2');
    click('pause');
    click('manualNav');click('manualNav');
    eq(!flight.manualThroughout && Replays.fragment(flight)===manual,'restoring navigation after launch forfeits credit but retains F2');
    start(0,'Straight-Line',false,0,false,null,{});click('pause');click('manualNav');
    eq(!flight.manualThroughout && Replays.fragment(flight).startsWith('#seed=F1'),'switching online launch to Manual preserves F1');
    click('new');el('seed').value='#seed=E-12345678&level=Orbital';click('loadSeed');
    eq(el('setup').open && el('seedPreview').textContent.includes('earlier version'),'retired opening explained');
  });
  test('Restoring relative navigation settles only the remaining empty-rack coast',()=>{
    for(const [speed,elapsed,result] of [[.15,12,'overspeed'],[.15,100,'stranded'],[.06,12,'capture']]){
      start(0,'Straight-Line',true,0,false,null,{manual:true});
      flight.pos={p:[0,-10,0],v:[0,speed,0]};flight.mask=0;selected=-1;reseat();
      click('pause');advance(elapsed);click('manualNav');
      if(result==='capture'){eq(!flight.done,'safe future entry continues');advance(200);}
      eq(flight.done===result,'remaining coast ends as '+result);
      if(el('debrief').open)el('debrief').close();
    }
    start(4,'Straight-Line',true,0,false,null,{manual:true});
    click('pause');advance(12);setView(flight.pos.p);flight.mask=1<<5;click('throw');
    eq(!flight.mask && flight.forecast.debris.hit,'empty rack on a collision course');
    click('manualNav');eq(!flight.done && el('advice').textContent.includes('Brace for contact'),'coast to real impact');
    const impactTime=flight.time+flight.forecast.debris.hit.t-flight.age;
    set('clockRate',3);eq(rate===30,'empty rack can select fast-forward under a debris warning');
    advance(2);eq(rate===30 && !flight.done,'empty rack keeps fast-forward during the approach');
    advance(600);eq(flight.done==='collision','debris contact ends the attempt');close(flight.time,impactTime);
  });
  test('Drift and velocity stay docked while coast advice, clearance and preview change',()=>{
    const frame=window.frameElement,original=frame.style.cssText;
    const seed=Challenge.decode('F1B-6PGSG6'),telemetry=el('velocityDetails').parentElement;
    const sidebar=telemetry.closest('.metrics'),stage=sidebar.closest('.hudStage');
    const bounds=node=>node.getBoundingClientRect();
    try{
      for(const [w,h] of [[1920,1023],[1536,818],[1024,650],[390,844],[320,568],[667,375]]){
        frame.style.width=w+'px';frame.style.height=h+'px';scrollTo(0,0);
        start(seed.index,seed.mode,seed.soft,seed.seed,false,null,{},seed.poseId);
        el('velocityDetails').open=true;
        const dock=bounds(telemetry);
        el('coast').textContent='Miss by 1.1 m';
        el('advice').textContent='Nearest pass above the orbital plane in 2:33. Aim up in the forward visor. Trim ≈ 0.007 m/s recoil. Save braking power.';
        el('debrisClearance').hidden=false;el('debrisClearance').textContent='Frame clears by 0.6 m in 0:10.';
        el('previewResult').hidden=false;el('previewResult').textContent='Throw preview · Nearest pass in 2:40. The frame clears the suit.';
        fitGuidance();
        close(bounds(telemetry).top,dock.top,1);close(bounds(telemetry).bottom,bounds(stage).bottom,1);
        close(bounds(telemetry).right,bounds(stage).right,1);
        eq(sidebar.scrollHeight<=sidebar.clientHeight+1 && sidebar.scrollWidth<=sidebar.clientWidth+1,'sidebar fits at '+w);
        const cells=[...telemetry.querySelectorAll('dl>div')];
        for(const cell of cells)eq(bounds(cell.lastElementChild).left>=bounds(cell.firstElementChild).right-1,'axis and value fit at '+w);
        eq(bounds(el('velZ')).right<bounds(cells[3].firstElementChild).left,'mass and Z are separate at '+w);
        if(w>=1536)eq(el('moreGuidance').hidden,'full desktop advice fits at '+w);
        if(!el('moreGuidance').hidden){
          const trigger=bounds(el('moreGuidance'));
          eq(trigger.bottom<=dock.top && el('moreGuidance').contains(document.elementFromPoint(trigger.x+4,trigger.y+4)),'full guidance reachable at '+w);
          click('moreGuidance');
          eq(fullGuidance.matches(':popover-open') && fullGuidance.contains(el('previewResult')),'expanded live preview');
          eq(bounds(el('previewResult')).bottom<=h && bounds(el('coast')).top>=0,'expanded guidance fits');
          fullGuidance.hidePopover();eq(hintViewport.contains(el('advice')),'inline guidance restored');
        }
        for(const node of [el('previewResult'),el('debrisClearance')])node.hidden=true;
        el('advice').textContent='Save braking power.';fitGuidance();
        close(bounds(telemetry).top,dock.top,1);
      }
    }finally{fullGuidance.hidePopover();frame.style.cssText=original;}
  });
  test('Short landscape keeps coast advice inside the instrument panel for both Dodgeball openings',()=>{
    if(innerWidth<600 || innerHeight>500)return;
    for(const index of [0,4,5]){
      configure(index,'Straight-Line');instruments();
      const panel=el('advice').closest('.metrics').getBoundingClientRect();
      for(const id of ['coast','advice']){
        const node=el(id),r=node.getBoundingClientRect();
        eq(r.top>=panel.top && r.bottom<=panel.bottom && node.contains(document.elementFromPoint(r.x+2,r.bottom-1)),id+' clipped in scenario '+index);
      }
    }
  });
  test('All six New flight configurations fit without scrolling',()=>{
    const frame=window.frameElement,original=frame.style.cssText;
    try{
      // The outer runner supplies desktop and phone viewports. Also exercise the two compact limits.
      for(const [w,h] of [[innerWidth,innerHeight],[320,568],[568,320]]){
        frame.style.width=w+'px';frame.style.height=h+'px';openSetup();
        const body=el('setupBody');
        for(const index of [0,1,3,2,4,5]){
          const rows=index===5?Debris.layouts.map((_,i)=>i*512):[0];
          for(const seed of rows){
            const mask=Catalog.mask(index,seed);
            const poseId=Flight.poses.findLast(p=>p.id && (mask&(1<<(p.id-1)))).id;
            for(const manual of [false,true]){
              applySetup({index,seed,poseId,mode:'Orbital',soft:'firm',story:true,startingAids:{manual}});
              eq(body.scrollHeight<=body.clientHeight+1 && body.scrollWidth<=body.clientWidth+1,
                'setup overflow at '+w+' × '+h+' scenario '+index+' row '+seed);
            }
          }
        }
        el('setup').close();
      }
    }finally{frame.style.cssText=original;}
  });

  test('All manual openings keep the switches and release in reach',()=>{
    const frame=window.frameElement,original=frame.style.cssText;
    const aids={manual:true,preview:false,coach:false};
    try{
      for(const index of [0,1,2,3,4,5]){
        start(index,'Orbital','firm',0,false,null,aids);
        eq(flight.sightOnly && el('coachControl').hidden===(index<4),'scenario '+index);
      }
      for(const [w,h] of [[320,568],[390,844],[667,375],[844,390],[1366,768]]){
        frame.style.width=w+'px';frame.style.height=h+'px';scrollTo(0,0);
        start(5,'Orbital',true,0,false,null,{preview:true,coach:true});
        for(const manual of [false,true]){
          if(manual)click('manualNav');
          const side=el('manualNav').closest('.metrics'),label=el('manualNavControl').getBoundingClientRect();
          const panel=side.getBoundingClientRect(),button=el('throw').getBoundingClientRect();
          eq(label.bottom<=Math.min(panel.bottom,h)+1 && label.top>=panel.top-1,'switch fits at '+w+' / '+manual);
          eq(button.bottom<=h+1,'Throw fits at '+w);
          if(manual)eq(side.scrollHeight<=side.clientHeight+1,'sight-only sidebar fits at '+w);
        }
      }
    }finally{frame.style.cssText=original;}
  });
  const out=document.createElement('pre');out.id='qa-result';out.textContent=JSON.stringify({passed,errors,rects,viewport:[innerWidth,innerHeight]});document.body.append(out);
})();
