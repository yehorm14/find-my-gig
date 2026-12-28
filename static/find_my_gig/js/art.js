/**
 * The drawing of each instrument, by filter value: vb is the viewBox, svg the shapes.
 * All share one scale, about 3 px to a centimetre, and stand on y = 0. Colours are var(--c-...) names.
 */
const instrumentArt = (function () {
const strings=(xs,y1,y2)=>`<path d="${xs.map(x=>`M${x} ${y1}V${y2}`).join('')}" fill="none" stroke="var(--c-line)" stroke-width=".9"/>`;
const frets=(w,y1,y2,n)=>{let d='';const L=y1-y2;for(let i=1;i<=n;i++){const y=y2+L*1.36*(1-Math.pow(2,-i/12));if(y>y1-4)break;d+=`M${-w} ${y.toFixed(1)}H${w}`}return `<path d="${d}" stroke="var(--c-line)" stroke-width="1" fill="none"/>`};
const stand=(y)=>`<path d="M0 ${y}V-34M0 -40L-46 -3M0 -40L46 -3M-20 -30H20" fill="none" stroke="var(--c-ink)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
const guitar=`${stand(-150)}<g transform="translate(0 -30)">
<path fill="var(--c-a)" d="M0 0C32 2 57-10 57-38C57-59 42-66 42-81C42-94 52-103 51-118C50-131 37-131 31-119C27-109 21-100 12-97L-12-97C-20-99-27-108-30-121C-34-139-51-145-55-130C-58-114-43-97-43-81C-43-65-58-59-58-37C-58-10-32 2 0 0Z"/>
<path fill="var(--c-ink)" d="M12-97C18-99 24-105 28-112C36-100 33-92 32-82C31-66 46-60 43-42C41-28 28-26 21-34C14-42 0-36-14-38C-32-40-34-54-29-66C-25-78-30-92-32-102C-26-96-19-96-12-97Z"/>
<path fill="var(--c-ink)" d="M-6.5-86L-5-284H5L6.5-86Z"/>${frets(5.2,-90,-284,21)}
<path fill="var(--c-a)" d="M-5-283C-6-290-13-294-13-303C-13-311-10-318-10-326C-10-338 6-341 9-331C11-323 3-316 4-306C5-297 5-291 5-283Z"/>
<g fill="var(--c-w)"><rect x="-13" y="-80" width="26" height="8" rx="4"/><rect x="-13" y="-62" width="26" height="8" rx="4"/><rect x="-13" y="-46" width="26" height="8" rx="4"/><circle cx="25" cy="-52" r="4"/><circle cx="33" cy="-42" r="4"/></g><g fill="var(--c-ink)"><circle cx="-14" cy="-295" r="2.6"/><circle cx="-15" cy="-302" r="2.6"/><circle cx="-15" cy="-309" r="2.6"/><circle cx="-14" cy="-316" r="2.6"/><circle cx="-13" cy="-323" r="2.6"/><circle cx="-12" cy="-330" r="2.6"/>
<rect x="-14" y="-31" width="28" height="9" rx="1.5"/></g>${strings([-4.2,-2.5,-.8,.8,2.5,4.2],-30,-284)}</g>`;
const bass=`${stand(-160)}<g transform="translate(0 -30)">
<path fill="var(--c-w)" d="M4 0C36 0 58-14 57-42C56-62 43-70 43-86C43-99 54-108 54-122C53-136 39-137 32-124C27-113 21-104 11-101L-11-101C-22-103-29-116-32-132C-35-153-54-160-58-142C-61-122-45-104-45-86C-45-70-60-60-59-36C-57-8-32 0 4 0Z"/>
<path fill="var(--c-ink)" d="M11-101C18-103 24-109 28-116C35-104 32-96 32-86C33-68 40-58 36-44C32-32 22-36 16-44C10-52-6-50-22-52C-32-54-32-66-28-76C-24-86-30-96-34-108C-26-100-18-100-11-101Z"/>
<path fill="var(--c-a)" d="M-7-90L-5-336H5L7-90Z"/>${frets(5.2,-94,-336,20)}
<path fill="var(--c-w)" d="M-5-335C-6-344-15-348-15-358C-15-368-11-376-11-386C-11-400 8-403 11-391C13-381 4-373 5-361C6-351 5-344 5-335Z"/>
<g fill="var(--c-ink)"><circle cx="-18" cy="-352" r="4.2"/><circle cx="-19" cy="-363" r="4.2"/><circle cx="-17" cy="-374" r="4.2"/><circle cx="-15" cy="-385" r="4.2"/><rect x="-16" y="-24" width="32" height="12" rx="2"/></g>
<g fill="var(--c-w)"><rect x="-14" y="-74" width="14" height="10" rx="2"/><rect x="0" y="-67" width="14" height="10" rx="2"/></g>
${strings([-3.6,-1.2,1.2,3.6],-20,-336)}</g>`;
const mic=`<g fill="none" stroke="var(--c-ink)" stroke-linecap="round"><path d="M0-8V-262" stroke-width="7"/><path d="M0-262V-440" stroke-width="4.5"/><path d="M9-446C44-420 22-330 14-240S24-60 30-30C36-6 62-3 118-3" stroke-width="3.5"/></g>
<path fill="var(--c-ink)" d="M-42 0C-42-8-22-12 0-12S42-8 42 0Z"/><rect x="-6" y="-272" width="12" height="22" rx="2" fill="var(--c-ink)"/>
<g transform="translate(0 -446) rotate(-52)"><path fill="var(--c-ink)" d="M-34-6.5L24-10V10L-34 6.5Z"/><rect x="22" y="-14" width="7" height="28" rx="2" fill="var(--c-a)"/><path fill="var(--c-w)" d="M29-15C50-19 61-10 61 0S50 19 29 15Z"/><path d="M36-16V16M44-16V16M52-13V13M29-8H59M29 0H61M29 8H59" stroke="var(--c-line)" stroke-width="1.2"/></g>`;
const lugs=(x1,x2,y,h)=>[.2,.5,.8].map(t=>`<rect x="${(x1+(x2-x1)*t-2.5).toFixed(1)}" y="${y}" width="5" height="${h}" rx="2" fill="var(--c-ink)"/>`).join('');
const drum=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--c-a)"/><rect x="${x-3}" y="${y-5}" width="${w+6}" height="9" rx="3" fill="var(--c-w)"/><rect x="${x-3}" y="${y+h-5}" width="${w+6}" height="9" rx="3" fill="var(--c-w)"/>${lugs(x,x+w,y+h*.28,h*.42)}`;
const tripod=(x,top,s=26)=>`<path d="M${x} ${top}V-26M${x}-44L${x-s}-3M${x}-44L${x+s}-3" fill="none" stroke="var(--c-ink)" stroke-width="4.5" stroke-linecap="round"/>`;
const cym=(x,y,r,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><path fill="var(--c-c)" d="M${-r} 0C${-r*.6}-6-16-7-13-9C-9-15 9-15 13-9C16-7 ${r*.6}-6 ${r} 0C${r*.5} 4 ${-r*.5} 4 ${-r} 0Z"/><circle cy="-15" r="3.5" fill="var(--c-ink)"/></g>`;
const drums=`${tripod(-206,-236)}${tripod(-150,-330)}${tripod(196,-318)}
${cym(-206,-236,42,0)}${cym(-206,-227,42,180)}${cym(-138,-330,62,-9)}${cym(182,-312,70,10)}
<path d="M-138-108V-20M-138-30L-168-3M-138-30L-108-3" fill="none" stroke="var(--c-ink)" stroke-width="4.5" stroke-linecap="round"/>${drum(-182,-152,88,40)}
<path d="M104-60V-4M190-60V-4M147-60V-4" stroke="var(--c-ink)" stroke-width="5" stroke-linecap="round"/>${drum(100,-142,94,104)}
<path d="M0-170V-214M-22-200H22" stroke="var(--c-ink)" stroke-width="8" stroke-linecap="round"/>
<g transform="rotate(5 -48 -226)">${drum(-88,-262,76,60)}</g><g transform="rotate(-5 48 -226)">${drum(10,-264,82,64)}</g>
<path d="M-70-34L-104-3M70-34L104-3" stroke="var(--c-ink)" stroke-width="6" stroke-linecap="round"/>
<circle cy="-89" r="89" fill="var(--c-a)"/><circle cy="-89" r="78" fill="var(--c-w)"/><circle cx="34" cy="-60" r="15" fill="var(--c-ink)"/>
<g fill="var(--c-ink)">${[...Array(8)].map((_,i)=>{const a=i*45+22.5;return `<rect x="-4" y="-93" width="8" height="15" rx="2" transform="translate(0 -89) rotate(${a})"/>`}).join('')}</g>`;
let keysBlack='',keysLines='';for(let i=0;i<36;i++){const x=-176+i*352/36;if(i)keysLines+=`M${x.toFixed(1)}-252V-212`;if([0,1,3,4,5].includes(i%7))keysBlack+=`<rect x="${(x+352/36-3).toFixed(1)}" y="-252" width="6" height="25" fill="var(--c-ink)"/>`}
const keys=`<g fill="none" stroke="var(--c-ink)" stroke-width="9" stroke-linecap="round"><path d="M-104-196L104-5M104-196L-104-5M-130-5H-78M78-5H130"/></g><circle cy="-101" r="9" fill="var(--c-a)"/>
<path fill="var(--c-ink)" d="M-188-204V-292C-188-299-184-302-178-302H178C184-302 188-299 188-292V-204Z"/>
<path fill="var(--c-a)" d="M-200-200V-292C-200-302-194-306-186-306V-200ZM200-200V-292C200-302 194-306 186-306V-200Z"/>
<rect x="-176" y="-252" width="352" height="40" fill="var(--c-w)"/><path d="${keysLines}" stroke="var(--c-line)" stroke-width="1.2"/>${keysBlack}
<rect x="-40" y="-292" width="80" height="26" rx="2" fill="var(--c-c)"/><g fill="var(--c-w)">${[-164,-142,-120,-98,-76,62,84,106,128,150].map(x=>`<circle cx="${x+4}" cy="-279" r="6"/>`).join('')}</g>`;
return {
 'Keys/Synth':{vb:[-202,-310,404,312],svg:keys},Bass:{vb:[-64,-434,128,436],svg:bass},Vocals:{vb:[-46,-500,166,502],svg:mic},Drums:{vb:[-252,-352,508,354],svg:drums},Guitar:{vb:[-62,-372,124,374],svg:guitar}};
})();
