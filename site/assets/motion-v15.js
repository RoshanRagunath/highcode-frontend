/* Scroll motion for proposal 15. Needs GSAP and ScrollTrigger.
   Everything sits inside gsap.matchMedia: with reduced motion the page stays as static as proposal 12. */
(function(){
  if(!window.gsap||!window.ScrollTrigger)return;
  gsap.registerPlugin(ScrollTrigger);
  var mm=gsap.matchMedia(), OK='(prefers-reduced-motion:no-preference)';
  var early=['#2dd4bf','#a3e635','#14b8a6','#94a3b8'], late=['#2f5bff','#8b5cf6','#d7f542','#14b8a6','#64748b'];

  /* 1. Low-code blocks turn into lines of code, column by column, while you scroll. */
  function codeLines(row,col,cols,r){
    var pal=col/(cols-1)<.35?early:late, box=document.createElement('span');
    box.className='cb-code';
    for(var n=0;n<2;n++){
      var line=document.createElement('span'), left=100, indent=Math.floor(r()*3)*9, html='';
      line.style.paddingLeft=indent+'%'; left-=indent;
      for(var k=0,c=1+Math.floor(r()*3);k<c&&left>14;k++){
        var w=Math.round(Math.min(left-4,18+r()*36)); left-=w+4;
        html+='<i style="width:'+w+'%;background:'+pal[Math.floor(r()*pal.length)]+'"></i>';
      }
      line.innerHTML=html; box.appendChild(line);
    }
    row.appendChild(box); return box;
  }
  function morph(el,trigger){
    var cols=gsap.utils.toArray(el.querySelectorAll('.cb-col')); if(!cols.length)return;
    var seed=11, r=function(){seed=(seed*16807)%2147483647;return seed/2147483647;};
    el.querySelectorAll('.cb-code').forEach(function(n){n.remove();});
    var tl=gsap.timeline({defaults:{ease:'none'},scrollTrigger:trigger});
    cols.forEach(function(col,i){
      tl.to(col,{opacity:1,duration:.3},i*.1);
      col.querySelectorAll('.cb-row.b').forEach(function(row,j){
        var at=i*.1+j*.035, code=codeLines(row,i,cols.length,r);
        tl.to(row.querySelectorAll('.cb-block'),{opacity:0,scaleX:.7,transformOrigin:'0 50%',duration:.16},at)
          .fromTo(code.children,{opacity:0,scaleX:0},{opacity:1,scaleX:1,transformOrigin:'0 50%',duration:.2,stagger:.05},at+.06);
      });
    });
  }
  mm.add(OK,function(ctx){
    var hero=document.querySelector('.hero>.codebars'), cta=document.querySelector('.cta .codebars'), live=null;
    function setup(){
      if(live)live.revert();
      live=gsap.context(function(){
        if(hero)morph(hero,{trigger:'.hero',start:'top top',end:function(){return '+='+Math.max(260,hero.offsetHeight*.8);},scrub:.5,invalidateOnRefresh:true});
        if(cta)morph(cta,{trigger:'.cta',start:'top 65%',end:'bottom bottom',scrub:.5});
      });
    }
    setup();
    document.addEventListener('codebars',setup); /* the bars are rebuilt when the width changes */
    return function(){document.removeEventListener('codebars',setup);if(live)live.revert();};
  });

  mm.add(OK,function(){
    /* 2. Speed and ownership meters fill when the cards come into view. */
    gsap.set('.meter .fill',{xPercent:-101}); /* set first: a staggered from() loses its start state on refresh */
    gsap.to('.meter .fill',{xPercent:0,duration:1.3,ease:'power3.out',stagger:.12,
      scrollTrigger:{trigger:'.versus',start:'top 75%',once:true}});
  });

  /* 3. The line draws itself from step 01 to 04. On narrow screens there is no line, so nothing moves. */
  mm.add(OK+' and (min-width:1021px)',function(){
    var tl=gsap.timeline({defaults:{ease:'none'},scrollTrigger:{trigger:'.steps',start:'top 88%',end:'top 50%',scrub:.5}});
    tl.fromTo('.steps',{'--p':0},{'--p':1,duration:4},0);
    gsap.utils.toArray('.steps li').forEach(function(li,i){
      var dot=li.querySelector('.dot');
      tl.from(dot,{scale:.6,duration:.45},i*.98)
        .from(li.querySelectorAll('h3,p,.out'),{opacity:0,y:12,duration:.6},i*.98+.05);
      if(i===3)tl.from(dot,{backgroundColor:'#ffffff',borderColor:'#d3dae0',duration:.45},i*.98);
    });
  });

  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){ScrollTrigger.refresh();});
})();
