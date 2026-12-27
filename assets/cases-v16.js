/* Proposal 16: the build example in the hero switches to the next case after every 9 second loop.
   Picking a case with the buttons keeps that case. Only text changes, so the CSS animation stays in sync. */
(function(){
  var stage=document.querySelector('.stage'); if(!stage||!window.HC_CASES)return;
  var q=function(s){return stage.querySelector(s);}, all=function(s){return [].slice.call(stage.querySelectorAll(s));};
  var req=q('.req p'), who=q('.req .who').lastChild, tabs=all('.tabs .tab'), lines=all('pre .ln'),
      tests=all('.tests li').map(function(li){return li.lastChild;}), repo=q('.deploy dd'), buttons=all('.cases button');
  var cases=[{req:req.textContent,who:who.nodeValue,tabs:tabs.map(function(t){return t.textContent;}),repo:repo.textContent,
    code:lines.map(function(l){return l.innerHTML;}),tests:tests.map(function(t){return t.nodeValue;})}].concat(window.HC_CASES);
  var now=0, picked=false;
  function show(n){
    var c=cases[n]; now=n;
    req.textContent=c.req; who.nodeValue=c.who; repo.textContent=c.repo;
    tabs.forEach(function(t,i){t.textContent=c.tabs[i];});
    lines.forEach(function(l,i){l.innerHTML=c.code[i];});
    tests.forEach(function(t,i){t.nodeValue=c.tests[i];});
    buttons.forEach(function(b,i){b.setAttribute('aria-pressed',i===n);});
  }
  q('.req').addEventListener('animationiteration',function(){if(!picked)show((now+1)%cases.length);});
  buttons.forEach(function(b,n){b.addEventListener('click',function(){
    picked=true; show(n);
    /* back to the start of the current loop, for all parts at once */
    stage.getAnimations({subtree:true}).forEach(function(a){
      var d=a.effect.getComputedTiming().duration; if(d===9000)a.currentTime=Math.floor(a.currentTime/d)*d;
    });
  });});
})();
