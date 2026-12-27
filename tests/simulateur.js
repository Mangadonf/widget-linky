const fs=require('fs'),vm=require('vm');
const SRC=fs.readFileSync(require('path').join(__dirname,'..','Linky.js'),'utf8');
const strict=(o,n)=>new Proxy(o,{get(t,k){if(k in t||typeof k==='symbol'||k==='then'||k==='toJSON')return t[k];throw Error(`API inconnue ${n}.${String(k)}`)}});
const PRM='12345678901234';
const jwt=(p)=>'aaa.'+Buffer.from(JSON.stringify(p)).toString('base64url')+'.sig_-x';
const TOKEN=jwt({sub:[PRM],exp:Date.parse('2029-12-01')/1000});
class Color{constructor(h,a=1){this.h=h;this.a=a}css(){const n=parseInt(this.h.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${this.a})`}}
const Font=new Proxy({},{get:(_,k)=>{const m=/^(regular|medium|semibold|bold)?(Rounded)?[sS]ystemFont$/.exec(k);if(!m)throw Error('Font '+k);return s=>({s,w:{medium:500,semibold:600,bold:700}[m[1]]||400})}});
class Txt{constructor(t){if(typeof t!=='string')throw Error('text');if(/NaN|undefined|null|Infinity/.test(t))throw Error('texte '+t);this.t=t}}
class Stack{constructor(){this.c=[];this.v=false}
 addText(t){const x=new Txt(t);this.c.push(x);return x} addSpacer(n){this.c.push({sp:n??null})} addStack(){const s=new Stack;this.c.push(s);return s}
 addImage(i){const x={img:i,applyFittingContentMode(){}};this.c.push(x);return x} layoutVertically(){this.v=true} bottomAlignContent(){this.b=true}
 setPadding(...p){this.p=p}}
class ListWidget extends Stack{constructor(){super();this.v=true} async presentSmall(){} async presentMedium(){} async presentLarge(){}}
class DrawContext{constructor(){this.o=[]}setFillColor(c){this.f=c}fillRect(r){this.o.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${this.f.css()}"/>`);chk(r)}
 setFont(f){this.fo=f}setTextColor(c){this.tc=c}setTextAlignedLeft(){this.al='start'}setTextAlignedRight(){this.al='end'}setTextAlignedCenter(){this.al='middle'}
 addPath(p){this.p=p}fillPath(){const [r,a]=this.p.r;chk(r);this.o.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${a}" fill="${this.f.css()}"/>`)}
 drawTextInRect(t,r){const x=this.al==='start'?r.x:this.al==='end'?r.x+r.w:r.x+r.w/2;this.o.push(`<text x="${x}" y="${r.y+11}" font-size="${this.fo.s}" fill="${this.tc.css()}" text-anchor="${this.al}">${t}</text>`)}
 getImage(){return{w:this.size.w,h:this.size.h,svg:this.o.join('')}}}
const chk=r=>{for(const k of 'xywh')if(!Number.isFinite(r[k])||r[k]<-0.01)throw Error('rect '+JSON.stringify(r))};
async function run(o){ // o: files,keys,now,net(url)->{status,body}|throw, family, alerts[]
 const st={files:o.files||{},keys:o.keys||{},calls:[],cat:[],alerts:[],tables:[],logs:[],widget:null,clip:'x'};
 const RD=Date; const base=o.now?RD.parse(o.now):RD.now();
 class D extends RD{constructor(...a){a.length?super(...a):super(base)}static now(){return base}}
 class Request{constructor(u){this.url=u;this.response=undefined;this.onRedirect=r=>r}
  async loadString(){const cat=this.url.startsWith('https://raw.githubusercontent.com/');(cat?st.cat:st.calls).push({url:this.url,headers:this.headers,redir:this.onRedirect({}),insecure:this.allowInsecureRequest});const r=cat?(o.cat||(()=>{throw Error('offline')}))(this.url):o.net(this.url);this.response={statusCode:r.status};return typeof r.body==='string'?r.body:JSON.stringify(r.body)}}
 let ai=0,ti=0;
 class UITableRow{addText(t,d){if(typeof t!=='string'||(d!==undefined&&typeof d!=='string'))throw Error('ligne');this.t=[t,d];return{}}}
 class UITable{constructor(){this.r=[]}addRow(x){this.r.push(x)}async present(){const l=this.r.filter(x=>!x.isHeader);st.tables.push(l.map(x=>x.t));const v=(o.choix||[])[ti++];const x=typeof v==='string'?l.find(y=>y.t[0]===v):l[v];if(x)x.onSelect()}}
 class Alert{constructor(){this.actions=[];this.f=[]}addAction(t){this.actions.push(t)}addDestructiveAction(t){this.actions.push(t)}addCancelAction(){}
  addTextField(p,t){this.f.push(['plain',t])}addSecureTextField(){this.f.push(['secure'])}
  async presentAlert(){st.alerts.push({title:this.title,message:this.message,f:this.f});const a=(o.alerts||[])[ai++];if(a===undefined){return this.actions.length===1?0:-1}this.val=a.v||[];return a.i}
  presentSheet(){return this.presentAlert()} textFieldValue(i){return this.val[i]}}
 const g={LinearGradient:class{},Point:class{constructor(x,y){this.x=x;this.y=y}},UITable,UITableRow,Color,Font,ListWidget,DrawContext,Alert,Request,Date:D,Intl,console:{log:x=>st.logs.push(x)},
  Size:class{constructor(w,h){this.w=w;this.h=h}},Rect:class{constructor(x,y,w,h){Object.assign(this,{x,y,w,h})}},Path:class{addRoundedRect(r,a){this.r=[r,a]}},
  Data:strict({fromBase64String:s=>({toRawString:()=>Buffer.from(s,'base64').toString()})},'Data'),
  Device:strict({screenSize:()=>({width:390,height:o.ecran||844})},'Device'),
  Pasteboard:strict({copyString:s=>{st.clip=s}},'Pasteboard'),
  DateFormatter:class{string(d){return new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).format(d)}},
  Keychain:strict({contains:k=>k in st.keys,get:k=>{if(o.locked)throw Error('locked');if(!(k in st.keys))throw Error('no');return st.keys[k]},set:(k,v)=>{st.keys[k]=v},remove:k=>{delete st.keys[k]}},'Keychain'),
  FileManager:strict({local:()=>strict({libraryDirectory:()=>'/lib',joinPath:(a,b)=>a+'/'+b,fileExists:p=>p in st.files,readString:p=>st.files[p],writeString:(p,s)=>{st.files[p]=s},remove:p=>{delete st.files[p]}},'fm')},'FileManager'),
  config:{runsInWidget:!o.app,widgetFamily:o.family||'medium'},Script:strict({setWidget:w=>{st.widget=w},complete(){st.done=true}},'Script')};
 await vm.runInNewContext(`(async()=>{${SRC}\n})()`,g);
 return st}
const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
function html(n){ if(n instanceof Txt)return`<div class=t style="font:${n.font.w} ${n.font.s}px -apple-system,Inter,'Liberation Sans',sans-serif;line-height:1.2;color:${n.textColor.css()};${n.lineLimit>1?'':'white-space:nowrap'}">${esc(n.t)}</div>`;
 if('sp' in n)return n.sp===null?'<div style="flex:1 1 0"></div>':`<div style="flex:0 0 ${n.sp}px"></div>`;
 if(n.img)return`<div style="flex:0 1 auto;min-height:0;min-width:0"><svg viewBox="0 0 ${n.img.w} ${n.img.h}" style="display:block;width:100%" font-family="Inter,Liberation Sans">${n.img.svg}</svg></div>`;
 const im=n.c.some(function f(x){return x.img||x.c?.some(f)});
 return`<div style="display:flex;flex-direction:${n.v?'column':'row'};${n.b?'align-items:flex-end;':''}${n.size?.w?`flex:0 0 ${n.size.w}px;width:${n.size.w}px;`:(im?'flex:1 1 0;min-width:0;':'')}">${n.c.map(html).join('')}</div>`}
const page=(w,W,H)=>`<div class=w style="width:${W}px;height:${H}px;padding:14px;background:linear-gradient(160deg,${w.backgroundGradient.colors.map(c=>c.css()).join(',')});display:flex;flex-direction:column;box-sizing:border-box;border-radius:22px;overflow:hidden;margin:10px">${w.c.map(html).join('')}</div>`;
module.exports={run,page,TOKEN,PRM,jwt,texts:w=>{const r=[];(function f(n){if(n instanceof Txt)r.push(n.t);if(n.img)r.push('[IMG]'+(n.img.svg.match(/<text/g)||[]).length);n.c?.forEach(f)})(w);return r.join(' | ')}};
