// Exercise the first hand-off from a recorded match to a fan's own game.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const files=['board.js','ground.js'].map(name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8'));

function atGround(saved,hash=''){
  const nodes=new Map();
  function el(id){
    if(!nodes.has(id))nodes.set(id,{
      setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},
      focus(){},scrollIntoView(){},showModal(){},close(){}
    });
    return nodes.get(id);
  }
  let replaced;
  const ctx=vm.createContext({
    location:{protocol:'http:',pathname:'/ground.html',search:'?test',hash},navigator:{},
    history:{replaceState:(state,title,url)=>{replaced=url}},
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},
    window:{matchMedia:()=>({matches:true}),innerWidth:355},
    document:{querySelector:q=>el(q.slice(1)),getElementById:el}
  });
  for(const source of files)vm.runInContext(source,ctx);
  function click(dataset){
    const b=Object.assign(el(Object.keys(dataset)[0]),{dataset,isConnected:true});
    el('groundCoach').onclick({target:{closest:()=>b}});
  }
  return {el,click,replaced,panel:()=>el('groundCoach').innerHTML};
}

test('the replay link starts a fresh observation, keeps previous notes and clears the fragment',()=>{
  const storage=new Map();
  const first=atGround(storage);
  first.click({focus:'2'});
  first.click({answer:'1'});
  const link=atGround(storage,'#follow-the-passer');
  assert.equal(link.replaced,'/ground.html?test');
  assert.equal(link.el('total').textContent,1);
  assert.match(link.panel(),/Where did the passer go/);
  const cue=link.el('clue').textContent;
  link.click({again:''});
  assert.match(link.el('clue').textContent,/shirt number/);
  link.click({again:''});
  assert.equal(link.el('clue').textContent,cue);
  link.click({answer:'0'});
  link.click({answer:'0'});
  const reload=atGround(storage);
  assert.match(reload.panel(),/Through the gap/);
  assert.equal(reload.el('total').textContent,2);
  reload.el('openNotes').onclick();
  assert.match(reload.el('list').innerHTML,/Escape the press/);
  assert.match(reload.el('list').innerHTML,/Follow the passer/);
});

test('repeat counts use one pattern in the current match and respect corrections',()=>{
  const a=atGround(new Map());
  for(const i of ['1','0','0']){
    a.click({focus:i});
    a.click({answer:'0'});
  }
  assert.match(a.panel(),/2 out of 2/);
  a.click({edit:''});
  a.click({answer:'2'});
  assert.match(a.panel(),/1 out of 2/);
  assert.equal(a.el('total').textContent,3);
  a.el('newGame').onclick();
  a.click({focus:'0'});
  a.click({answer:'2'});
  assert.doesNotMatch(a.panel(),/out of/);
  assert.equal(a.el('total').textContent,4);
});
