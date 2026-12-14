'use client';

import { useEffect, useRef } from 'react';

// Render the illustration once per size. The short entrance animation is CSS-only.
export default function OrbitField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    function draw() {
      if (!canvas) return;
      const {width:w,height:h} = canvas.getBoundingClientRect();
      if (!w || !h) return;
      const density = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas.width = Math.round(w*density);
      canvas.height = Math.round(h*density);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(density,density);
      let seed = 78122;
      const random = () => ((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
      const cx=w*(w<680?.88:.79), cy=h*(w<680?.24:.48);
      const radius=Math.min(w*.40,h*.49);
      const tilt=-.32, cos=Math.cos(tilt), sin=Math.sin(tilt);
      function particle(x:number,y:number,size:number,color:string,alpha:number) {
        ctx!.fillStyle=color;ctx!.globalAlpha=alpha;ctx!.fillRect(cx+x*cos-y*sin,cy+x*sin+y*cos,size,size);
      }
      // Orbiting dust forms an oblique annulus. The sphere occludes its back half.
      function ring(back:boolean) {
        for(let i=0;i<15500;i++){
          const a=random()*2*Math.PI, depth=Math.sin(a);
          if ((depth<0)!==back) continue;
          const lane=random(), scatter=(random()+random()+random()-1.5)*.030;
          const r=radius*(1.43+.22*Math.sin(lane*15)+lane*.47+scatter);
          particle(r*Math.cos(a),r*depth*.24+scatter*radius,.5+random()*1.15,'#ffd33f',.18+.64*random());
        }
      }
      ring(true);
      ctx.globalAlpha=1;ctx.fillStyle='#10110e';ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fill();
      for(let i=0;i<41000;i++){
        const longitude=random()*Math.PI*2, latitude=Math.asin(random()*2-1);
        const z=Math.cos(latitude)*Math.cos(longitude);
        if(z<0) continue;
        const x=Math.cos(latitude)*Math.sin(longitude), y=Math.sin(latitude);
        const light=Math.max(0,-x*.5-y*.84+z*.10);
        const contour=.38+.62*Math.pow((1+Math.sin(latitude*83+4*Math.sin(longitude*5)+2*Math.sin(latitude*15)))/2,2);
        particle(x*radius,y*radius,.55+random()*.85,'#f9d447',.055+light*contour*.93);
      }
      ring(false);ctx.globalAlpha=1;
    }
    const observer=new ResizeObserver(draw);
    draw();observer.observe(canvas);return ()=>observer.disconnect();
  },[]);
  return <canvas className="orbit-art" ref={ref} aria-hidden="true"/>;
}
