// Exercise the real pitch drawing code, including its narrow-screen labels.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const practice = require('../web/practice.js');
const read = name => fs.readFileSync(path.join(__dirname,'..','web',name+'.js'),'utf8');
const input = {window:{}};
vm.runInNewContext(read('drills'), input);
const {cards} = input.window.practicePack;

function screen(width) {
  const elements = new Map();
  const options = ['yes','no'].map(answer=>({dataset:{answer},isConnected:true}));
  function get(id) {
    if(!elements.has(id))elements.set(id,{focus(){},querySelectorAll(){return options}});
    return elements.get(id);
  }
  let saved;
  const ctx = vm.createContext({
    document:{getElementById:get,querySelector:get},
    window:{matchMedia:()=>({matches:true}),innerWidth:width},
    navigator:{},module:{},localStorage:{
      getItem:()=>JSON.stringify(saved),
      setItem:(k,v)=>{saved=JSON.parse(v)}
    }
  });
  for(const file of ['board','analysis','practice'])vm.runInContext(read(file),ctx);
  const install=(card,initial={})=>{
    saved={current:card.id,...initial};
    ctx.module.exports.install({cards:[card],signature:'example'});
  };
  return {get,install,answer:()=>options[0].onclick()};
}

test('Practice labels the first pass and reveals the recipient only after a decision',()=>{
  for(const width of [320,1210]){
    const s=screen(width);
    for(const card of cards){
      const [a,b,c]=card.via;
      s.install(card);
      const face=()=>s.get('surface').innerHTML;
      assert.ok(face().includes(a+' passed to '+b+'.'));
      assert.ok(face().includes('>'+a+'</text>'));
      assert.ok(face().includes('>'+b+'</text>'));
      assert.ok(!face().includes(b+' passed to '+c+'.'));
      assert.doesNotMatch(face(),/NaN|undefined/);
      s.answer();
      assert.ok(face().includes(b+' passed to '+c+'.'));
      assert.ok(face().includes('>'+c+'</text>'));
      assert.match(s.get('drillPanel').innerHTML,/Next move/);
      assert.doesNotMatch(face(),/NaN|undefined/);
    }
  }
});

test('a corrupted stored score cannot unlock an unanswered card',()=>{
  const s=screen(390), card=cards[0];
  s.install(card,{choice:true,history:[
    {id:'other-fixture',choice:true,back:true},
    {id:card.id,choice:true,back:!card.back}
  ]});
  assert.equal(s.get('score').textContent,'0 / 0');
  assert.match(s.get('drillPanel').innerHTML,/Who gets the next pass/);
});

test('the first drill uses a clear pass and a receiver near the endpoint',()=>{
  for(const random of [0,.1,.5,.9,.999]){
    const card=practice.nextCard(cards,[],()=>random);
    assert.ok(card.dots.length>=8);
    assert.ok(Math.hypot(card.start[0]-card.received[0],card.start[1]-card.received[1])>=18);
    assert.ok(Math.hypot(card.ball[0]-card.received[0],card.ball[1]-card.received[1])<=2);
  }
});

test('a forward first pass cannot disguise a backward second pass',()=>{
  const card={back:false,start:[20,40],ball:[65,40],end:[45,40],via:['A','B','C']};
  assert.doesNotMatch(practice.coaching(card,{choice:false}).outcome,/passed forward/);
});
