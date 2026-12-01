const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const {WebSocketServer}=require("ws");
const DATA=process.env.DATA_FILE||path.join(__dirname,"data.json");
let db={users:{},tokens:{},msgs:{}};
try{db=Object.assign(db,JSON.parse(fs.readFileSync(DATA,"utf8")))}catch(e){}
let dirty=false;const save=()=>{dirty=true};
setInterval(()=>{if(dirty){dirty=false;fs.writeFileSync(DATA,JSON.stringify(db))}},1500);
process.on("SIGTERM",()=>{fs.writeFileSync(DATA,JSON.stringify(db));process.exit(0)});
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString("hex");
const cid=(a,b)=>[a,b].sort().join("|");
const online=new Map(); // user -> Set(ws)
const MIME={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css"};
const ROOT=fs.existsSync(path.join(__dirname,"public","index.html"))?path.join(__dirname,"public"):__dirname;
console.log("Dosyalar buradan sunuluyor:",ROOT);
const server=http.createServer((req,res)=>{
  const f=req.url.split("?")[0]==="/"?"/index.html":req.url.split("?")[0];
  const p=path.join(ROOT,path.normalize(f));
  if(!p.startsWith(ROOT)||f.endsWith("server.js")||f.endsWith("data.json")){res.writeHead(403,{"Content-Type":"text/plain; charset=utf-8"});return res.end("Yasak")}
  fs.readFile(p,(e,d)=>{if(e){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"});return res.end("Bulunamadı: "+f+" (index.html sunucuyla aynı klasörde veya public/ içinde olmalı)")}
    res.writeHead(200,{"Content-Type":MIME[path.extname(p)]||"application/octet-stream"});res.end(d)})});
const wss=new WebSocketServer({server,maxPayload:8192});
const send=(ws,o)=>ws.readyState===1&&ws.send(JSON.stringify(o));
const isOn=u=>online.has(u)&&online.get(u).size>0;
function contacts(u){return (db.users[u].friends||[]).map(f=>({u:f,online:isOn(f)}))}
function pushContacts(u){(online.get(u)||[]).forEach(w=>send(w,{t:"contacts",list:contacts(u)}))}
function announce(u){(db.users[u].friends||[]).forEach(pushContacts)}
function login(ws,u,token){
  ws.user=u;if(!online.has(u))online.set(u,new Set());online.get(u).add(ws);
  send(ws,{t:"auth",ok:true,user:u,token});pushContacts(u);announce(u)}

// ---- Mayın tarlası (sunucu hakemli, iki kişi aynı tahtada oynar) ----
const games=new Map();
const newGame=()=>({R:9,C:9,M:10,mine:null,rev:Array(81).fill(0),flag:Array(81).fill(0),over:false,won:false,by:null,hit:-1});
function nbrs(g,i){const r=Math.floor(i/g.C),c=i%g.C,o=[];for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;const y=r+a,x=c+b;if(y>=0&&y<g.R&&x>=0&&x<g.C)o.push(y*g.C+x)}return o}
function place(g,safe){const bad=new Set([safe,...nbrs(g,safe)]);g.mine=Array(g.R*g.C).fill(0);let n=0;
  while(n<g.M){const i=Math.floor(Math.random()*g.R*g.C);if(!g.mine[i]&&!bad.has(i)){g.mine[i]=1;n++}}}
const num=(g,i)=>nbrs(g,i).filter(j=>g.mine[j]).length;
function reveal(g,i){const st=[i];while(st.length){const k=st.pop();if(g.rev[k]||g.flag[k])continue;g.rev[k]=1;if(num(g,k)===0)nbrs(g,k).forEach(j=>{if(!g.rev[j])st.push(j)})}}
function gview(g){const cells=[];for(let i=0;i<g.R*g.C;i++){
  if(g.over&&g.mine&&g.mine[i])cells.push(i===g.hit?"x":(g.won?"F":"*"));
  else if(g.rev[i])cells.push(String(num(g,i)));else if(g.flag[i])cells.push("F");else cells.push("")}
  return {R:g.R,C:g.C,M:g.M,cells,over:g.over,won:g.won,by:g.by,flags:g.flag.reduce((a,b)=>a+b,0)}}
function gsend(a,b,g){const st=gview(g);[a,b].forEach(u=>(online.get(u)||[]).forEach(w=>send(w,{t:"game",from:a,to:b,state:st,by:null})))}
const rate=new Map(),nudges=new Map();
wss.on("connection",ws=>{
  ws.on("close",()=>{if(ws.user){const s=online.get(ws.user);s.delete(ws);if(!s.size){online.delete(ws.user);announce(ws.user)}}});
  ws.on("message",raw=>{
    let m;try{m=JSON.parse(raw)}catch(e){return}
    const now=Date.now(),r=(rate.get(ws)||[]).filter(x=>now-x<5000);r.push(now);rate.set(ws,r);if(r.length>20)return;
    if(m.t==="register"||m.t==="login"){
      const u=String(m.u||"").trim().toLowerCase(),p=String(m.p||"");
      if(m.t==="register"){
        if(!/^[a-z0-9_]{3,20}$/.test(u))return send(ws,{t:"auth",ok:false,err:"Kullanıcı adı 3-20 karakter olmalı (a-z, 0-9, _)."});
        if(p.length<6)return send(ws,{t:"auth",ok:false,err:"Şifre en az 6 karakter olmalı."});
        if(db.users[u])return send(ws,{t:"auth",ok:false,err:"Bu kullanıcı adı alınmış."});
        const salt=crypto.randomBytes(16).toString("hex");db.users[u]={salt,hash:hash(p,salt),friends:[]};
      }else{
        const x=db.users[u];
        if(!x||hash(p,x.salt)!==x.hash)return send(ws,{t:"auth",ok:false,err:"Kullanıcı adı veya şifre hatalı."});
      }
      const token=crypto.randomBytes(24).toString("hex");db.tokens[token]=u;save();return login(ws,u,token)}
    if(m.t==="token"){const u=db.tokens[m.token];if(!u||!db.users[u])return send(ws,{t:"auth",ok:false,err:""});return login(ws,u,m.token)}
    if(!ws.user)return;const me=ws.user;
    if(m.t==="add"){
      const f=String(m.u||"").trim().toLowerCase();
      if(f===me)return send(ws,{t:"err",m:"Kendini ekleyemezsin."});
      if(!db.users[f])return send(ws,{t:"err",m:"Böyle bir kullanıcı yok. Arkadaşın önce üye olmalı."});
      for(const [a,b] of [[me,f],[f,me]])if(!db.users[a].friends.includes(b))db.users[a].friends.push(b);
      save();pushContacts(me);pushContacts(f);return send(ws,{t:"added",u:f})}
    if(m.t==="open"){
      const f=String(m.with||"");if(!db.users[me].friends.includes(f))return;
      send(ws,{t:"history",with:f,msgs:(db.msgs[cid(me,f)]||[]).slice(-200)});const g=games.get(cid(me,f));if(g)send(ws,{t:"game",from:f,to:me,state:gview(g)});return}
    if(m.t==="nudge"){
      const f=String(m.to||"");if(!db.users[me].friends.includes(f))return;
      const k=me+">"+f,now2=Date.now();if(now2-(nudges.get(k)||0)<10000)return send(ws,{t:"err",m:"Çok sık dürtüyorsun, biraz bekle."});
      nudges.set(k,now2);
      if(!isOn(f))return send(ws,{t:"err",m:f+" şu an çevrimdışı."});
      online.get(f).forEach(w=>send(w,{t:"nudge",from:me,ts:now2}));return send(ws,{t:"nudged",to:f,ts:now2})}
    if(m.t==="game"){
      const f=String(m.to||"");if(!db.users[me].friends.includes(f))return;const k=cid(me,f);
      if(m.a==="start"){games.set(k,newGame());return gsend(me,f,games.get(k))}
      const g=games.get(k);if(!g||g.over)return;const i=m.i|0;if(i<0||i>=g.R*g.C)return;
      if(m.a==="flag"){if(!g.rev[i]){g.flag[i]^=1}return gsend(me,f,g)}
      if(m.a==="open"){
        if(g.flag[i]||g.rev[i])return;if(!g.mine)place(g,i);
        if(g.mine[i]){g.over=true;g.by=me;g.hit=i;g.rev[i]=1}
        else{reveal(g,i);if(g.rev.reduce((a,b)=>a+b,0)===g.R*g.C-g.M){g.over=true;g.won=true}}
        return gsend(me,f,g)}return}
    if(m.t==="msg"){
      const f=String(m.to||""),text=String(m.text||"").trim().slice(0,500);
      if(!text||!db.users[me].friends.includes(f))return;
      const o={from:me,to:f,text,ts:Date.now()},k=cid(me,f);
      (db.msgs[k]=db.msgs[k]||[]).push(o);if(db.msgs[k].length>1000)db.msgs[k].shift();save();
      [me,f].forEach(u=>(online.get(u)||[]).forEach(w=>send(w,Object.assign({t:"msg"},o))))}
  })});
server.listen(process.env.PORT||3000,()=>console.log("Mesajcı hazır: http://localhost:"+(process.env.PORT||3000)));
