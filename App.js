// MARATONAS - organizador de filmes, series e animes (TMDB + AniList)
// Expo Snack: cole este App.js. Dependencias: @react-native-async-storage/async-storage, expo-linear-gradient, expo-image-picker, @expo-google-fonts/bebas-neue, expo-font, react-native-svg
import React,{useState,useEffect,useRef} from 'react';
import {View,Text,Image,FlatList,ScrollView,TextInput,TouchableOpacity as T,Modal,StyleSheet,ActivityIndicator,Share,Linking,StatusBar,Dimensions,Animated,PanResponder,KeyboardAvoidingView,Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {LinearGradient} from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import {useFonts,BebasNeue_400Regular} from '@expo-google-fonts/bebas-neue';
import Svg,{Path,Circle,Defs,LinearGradient as SG,Stop} from 'react-native-svg';
import * as WebBrowser from 'expo-web-browser';
import * as Linking2 from 'expo-linking';
import {useVideoPlayer,VideoView} from 'expo-video';

// ===== CONFIG: chave publica (v3) ou token de leitura (v4) do TMDB. NUNCA use chaves privadas aqui.
const TMDB_KEY=process.env.EXPO_PUBLIC_TMDB_KEY||'24df3e81035d2642af2a0f776b9767c5';

const R='#E62429',BG='#080808',C1='#141414',C2='#1e1e1e',MU='#9a9a9a',W=Dimensions.get('window').width;
const BB='BebasNeue_400Regular';
const ST={want:'Quero assistir',watching:'Assistindo',done:'Assistido',drop:'Abandonado',pause:'Pausado'};
const STC={want:'#4aa3ff',watching:'#ffb020',done:'#2ecc71',drop:'#888',pause:'#a974ff'};
const GW=(W-32-20)/3;

// ===== APIs =====
// Cache persistente (offline): guarda as ultimas respostas; usa o cache antigo se a rede falhar
const cache=new Map();let persT=null;
function persist(){clearTimeout(persT);persT=setTimeout(()=>{const a=Array.from(cache.entries()).filter(e=>JSON.stringify(e[1].j).length<60000).slice(-40);AsyncStorage.setItem('maratonas_cache',JSON.stringify(a)).catch(()=>{});},1500);}
async function cget(k,fn){const h=cache.get(k);if(h&&Date.now()-h.t<43200000)return h.j;
  try{const j=await fn();cache.delete(k);cache.set(k,{t:Date.now(),j});persist();return j;}catch(e){if(h)return h.j;throw e;}}
async function tmdb(path,p={}){
  if(TMDB_KEY.indexOf('COLE')===0)throw new Error('Configure sua chave do TMDB no topo do App.js');
  const q=new URLSearchParams({language:'pt-BR',...p});const bearer=TMDB_KEY.indexOf('eyJ')===0;
  if(!bearer)q.set('api_key',TMDB_KEY);
  const url='https://api.themoviedb.org/3'+path+'?'+q.toString();
  return cget(url,async()=>{const r=await fetch(url,bearer?{headers:{Authorization:'Bearer '+TMDB_KEY}}:undefined);if(!r.ok)throw new Error('TMDB erro '+r.status);return r.json();});
}
const AQ='query($page:Int,$search:String,$sort:[MediaSort],$format:[MediaFormat],$id:Int,$year:Int,$min:Int){Page(page:$page,perPage:20){media(type:ANIME,id:$id,search:$search,sort:$sort,format_in:$format,seasonYear:$year,averageScore_greater:$min,isAdult:false){id title{romaji english native} coverImage{extraLarge large} bannerImage description(asHtml:false) episodes duration averageScore genres seasonYear status studios(isMain:true){nodes{name}} trailer{id site}}}}';
async function anilist(v){
  return cget('A'+JSON.stringify(v),async()=>{
    const r=await fetch('https://graphql.anilist.co',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({query:AQ,variables:v})});
    if(!r.ok)throw new Error('AniList erro '+r.status);
    const j=await r.json();if(j.errors)throw new Error('AniList: '+j.errors[0].message);return j.data;});
}
// ===== Supabase (opcional): so a chave ANON publica, protegida por RLS (veja supabase.sql) =====
const SB_URL=process.env.EXPO_PUBLIC_SUPABASE_URL||'https://ghsnkwizjskqsurujkhf.supabase.co',SB_KEY=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY||'sb_publishable_V2S-pGvr2nhyxiHV_y3IAA_86kmKFNR';
async function sb(path,o){
  o=o||{};const r=await fetch(SB_URL+path,{method:o.method||'GET',headers:{apikey:SB_KEY,'Content-Type':'application/json',...(o.token?{Authorization:'Bearer '+o.token}:{}),...(o.headers||{})},body:o.body?JSON.stringify(o.body):undefined});
  const tx=await r.text();let j=null;try{j=tx?JSON.parse(tx):null;}catch(e){}
  if(!r.ok)throw new Error((j&&(j.msg||j.error_description||j.message))||'Erro '+r.status);return j;
}
async function pickImg(aspect){
  const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:ImagePicker.MediaType?['images']:ImagePicker.MediaTypeOptions.Images,allowsEditing:true,aspect,quality:0.4,base64:true});
  return r.canceled||!r.assets||!r.assets[0].base64?null:'data:image/jpeg;base64,'+r.assets[0].base64;
}
const img=(p,sz)=>p?'https://image.tmdb.org/t/p/'+(sz||'w342')+p:null;
const fromT=(r,t)=>({id:'t-'+(t||r.media_type)+'-'+r.id,src:'tmdb',rid:r.id,type:t||r.media_type,title:r.title||r.name,orig:r.original_title||r.original_name,year:(r.release_date||r.first_air_date||'').slice(0,4),poster:img(r.poster_path),back:img(r.backdrop_path,'w780'),score:r.vote_average||null,overview:r.overview,gids:r.genre_ids||[]});
const fromA=m=>({id:'a-'+m.id,src:'ani',rid:m.id,type:'anime',title:m.title.english||m.title.romaji,orig:m.title.native||m.title.romaji,year:m.seasonYear?String(m.seasonYear):'',poster:m.coverImage.extraLarge||m.coverImage.large,back:m.bannerImage,score:m.averageScore?m.averageScore/10:null,overview:(m.description||'').replace(/<[^>]+>/g,''),tot:m.episodes,rt:m.duration,genres:m.genres,studio:m.studios&&m.studios.nodes[0]?m.studios.nodes[0].name:null,rel:m.status,trailer:m.trailer&&m.trailer.site==='youtube'?'https://youtu.be/'+m.trailer.id:null});
const dedup=a=>{const seen=new Set();return a.filter(x=>{const n=(x.title||'').toLowerCase().replace(/[\s\W_]+/g,'')+x.year;const k2=n.length>6?n:x.id;if(seen.has(x.id)||seen.has(k2))return false;seen.add(x.id);seen.add(k2);return true;});};

const CATS=[
{n:'Marvel',t:'movie',p:{with_companies:'420'}},{n:'DC',t:'movie',p:{with_companies:'9993|128064|429'}},
{n:'X-Men',t:'movie',q:'X-Men'},{n:'Quarteto Fantástico',t:'movie',q:'Quarteto Fantástico'},{n:'Homem-Aranha',t:'movie',q:'Homem-Aranha'},{n:'Deadpool',t:'movie',q:'Deadpool'},
{n:'Séries Marvel',t:'tv',p:{with_companies:'420'}},{n:'Batman',t:'movie',q:'Batman'},{n:'Superman',t:'movie',q:'Superman'},{n:'Coringa',t:'movie',q:'Coringa'},
{n:'Mulher-Maravilha',t:'movie',q:'Mulher-Maravilha'},{n:'Liga da Justiça',t:'movie',q:'Liga da Justiça'},{n:'Séries DC',t:'tv',p:{with_companies:'9993|429'}},
{n:'Star Wars',t:'movie',q:'Star Wars'},{n:'Harry Potter',t:'movie',q:'Harry Potter'},{n:'Senhor dos Anéis',t:'movie',q:'O Senhor dos Anéis'},
{n:'Velozes e Furiosos',t:'movie',q:'Velozes e Furiosos'},{n:'Jurassic Park',t:'movie',q:'Jurassic'},{n:'Transformers',t:'movie',q:'Transformers'},
{n:'Terror',t:'movie',p:{with_genres:'27'}},{n:'Ação',t:'movie',p:{with_genres:'28'}},{n:'Ficção científica',t:'movie',p:{with_genres:'878'}},
{n:'Animação',t:'movie',p:{with_genres:'16'}},{n:'Comédia',t:'movie',p:{with_genres:'35'}},{n:'Drama',t:'movie',p:{with_genres:'18'}},
{n:'Suspense',t:'movie',p:{with_genres:'53'}},{n:'Séries',t:'tv',p:{}},{n:'Documentários',t:'movie',p:{with_genres:'99'}},
{n:'Animes',t:'anime'},{n:'Filmes de anime',t:'anime',fmt:'MOVIE'},{n:'Desenhos animados',t:'tv',p:{with_genres:'16',with_original_language:'en'}}];
const AS={pop:'POPULARITY_DESC',rate:'SCORE_DESC',new:'START_DATE_DESC'};
const TS={pop:'popularity.desc',rate:'vote_average.desc',new:'primary_release_date.desc'};

async function fetchPage(o,pg){
  const c=o.cat,ty=c?c.t:o.type,q=o.q,jobs=[];
  for(const t of(ty==='all'?['movie','tv','anime']:[ty])){
    const sq=q||(c&&c.q);
    if(t==='anime'){
      jobs.push(anilist({page:pg,search:sq||undefined,sort:[sq?'SEARCH_MATCH':AS[o.sort]],format:c&&c.fmt?[c.fmt]:undefined,year:o.year?+o.year:undefined,min:o.min?o.min*10:undefined}).then(r=>r.Page.media.map(fromA)));
    }else{
      const yk=sq?(t==='movie'?'year':'first_air_date_year'):(t==='movie'?'primary_release_year':'first_air_date_year');
      const b=sq?{query:sq,page:pg}:{page:pg,sort_by:t==='tv'?TS[o.sort].replace('primary_release_date','first_air_date'):TS[o.sort],...(o.sort==='rate'?{'vote_count.gte':300}:{}),...(c&&c.p)};
      if(o.year)b[yk]=o.year;if(o.min&&!sq)b['vote_average.gte']=o.min;
      jobs.push(tmdb((sq?'/search/':'/discover/')+t,b).then(r=>r.results.map(x=>fromT(x,t)).filter(x=>!(o.min&&sq)||x.score>=o.min)));
    }
  }
  return (await Promise.all(jobs)).reduce((a,l)=>a.concat(l),[]);
}
async function loadDetail(it){
  if(it.src==='ani'){const r=await anilist({id:it.rid});return fromA(r.Page.media[0]);}
  const t=it.type,x=await tmdb('/'+t+'/'+it.rid,{append_to_response:'credits,videos,recommendations',include_video_language:'pt,en,null'});
  const v=((x.videos||{}).results||[]).find(v=>v.site==='YouTube'&&v.type==='Trailer'),cr=x.credits||{};
  return {...fromT(x,t),gids:(x.genres||[]).map(g=>g.id),genres:(x.genres||[]).map(g=>g.name),
    rt:t==='movie'?x.runtime:(x.episode_run_time&&x.episode_run_time[0])||42,tot:t==='movie'?1:x.number_of_episodes,
    seasons:(x.seasons||[]).filter(s=>s.season_number>0),cast:(cr.cast||[]).slice(0,8).map(c=>c.name),
    dir:t==='movie'?(cr.crew||[]).filter(c=>c.job==='Director').map(c=>c.name).join(', '):(x.created_by||[]).map(c=>c.name).join(', '),
    studio:(x.production_companies||[])[0]?x.production_companies[0].name:null,rel:x.status,trailer:v?'https://youtu.be/'+v.key:null,
    sim:((x.recommendations||{}).results||[]).slice(0,10).map(r=>fromT(r,t)),overview:x.overview||it.overview,
    orig:x.original_title||x.original_name,back:img(x.backdrop_path,'w780'),poster:img(x.poster_path)||it.poster};
}

// ===== utilidades =====
const epsOf=i=>i.type==='movie'?0:i.type==='anime'?(i.ep||0):Object.keys(i.w||{}).length;
const prog=i=>i.type==='movie'?(i.st==='done'?1:0):i.tot?Math.min(1,epsOf(i)/i.tot):(i.st==='done'?1:0);
function calc(items,tl){
  const all=Object.values(items),L=all.filter(i=>i.st),D=L.filter(i=>i.st==='done');
  const mv=D.filter(i=>i.type==='movie'),tv=D.filter(i=>i.type==='tv'),an=D.filter(i=>i.type==='anime');
  const eps=L.reduce((a,i)=>a+epsOf(i),0);
  const mins=L.reduce((a,i)=>a+(i.type==='movie'?(i.st==='done'?(i.rt||100):0):epsOf(i)*(i.rt||(i.type==='tv'?42:24))),0);
  const gen={};D.forEach(i=>(i.genres||[]).forEach(g=>{gen[g]=(gen[g]||0)+1;}));
  const tl2=tl||{},cn=k=>D.filter(i=>(tl2[k]||[]).indexOf(i.id)>=0).length;
  return {mcu:cn('mcu'),dc:cn('dc'),L,D,mv,tv,an,eps,hours:Math.round(mins/60),fav:all.filter(i=>i.fav).length,drop:L.filter(i=>i.st==='drop').length,
    genres:Object.keys(gen).map(k=>({l:k,v:gen[k]})).sort((a,b)=>b.v-a.v).slice(0,5),
    overall:L.length?L.reduce((a,i)=>a+prog(i),0)/L.length:0};
}
const ACH=[
{n:'Pipoca',i:'🥤',d:'5 filmes assistidos',v:s=>s.mv.length,g:5},
{n:'Sessão dupla',i:'🎟️',d:'25 filmes assistidos',v:s=>s.mv.length,g:25},
{n:'Viciado em séries',i:'🛋️',d:'25 séries concluídas',v:s=>s.tv.length,g:25},
{n:'Sensei',i:'🥋',d:'50 animes concluídos',v:s=>s.an.length,g:50},
{n:'Cem episódios',i:'💯',d:'100 episódios assistidos',v:s=>s.eps,g:100},
{n:'Um dia inteiro',i:'⏰',d:'24 horas de tela',v:s=>s.hours,g:24},
{n:'Uma semana de tela',i:'🗓️',d:'168 horas de tela',v:s=>s.hours,g:168},
{n:'Coração cheio',i:'❤️',d:'10 favoritos',v:s=>s.fav,g:10},
{n:'Fila infinita',i:'📚',d:'25 títulos na lista',v:s=>s.L.length,g:25},
{n:'Gosto variado',i:'🎭',d:'8 gêneros diferentes',v:s=>s.genres.length,g:8},
{n:'Primeiro filme',i:'🎬',d:'Assista 1 filme',v:s=>s.mv.length,g:1},{n:'Cinéfilo',i:'🍿',d:'10 filmes assistidos',v:s=>s.mv.length,g:10},
{n:'Crítico',i:'🎞️',d:'50 filmes assistidos',v:s=>s.mv.length,g:50},{n:'Lenda do cinema',i:'🏆',d:'100 filmes assistidos',v:s=>s.mv.length,g:100},
{n:'Primeira série',i:'📺',d:'Conclua 1 série',v:s=>s.tv.length,g:1},{n:'Maratonista',i:'🔥',d:'10 séries concluídas',v:s=>s.tv.length,g:10},
{n:'Primeiro anime',i:'🌸',d:'Conclua 1 anime',v:s=>s.an.length,g:1},{n:'Otaku',i:'⛩️',d:'20 animes concluídos',v:s=>s.an.length,g:20},
{n:'500 episódios',i:'⚡',d:'500 episódios assistidos',v:s=>s.eps,g:500},{n:'1.000 episódios',i:'🚀',d:'1.000 episódios assistidos',v:s=>s.eps,g:1000},
{n:'Fã da Marvel',i:'🦸',d:'10 títulos do MCU assistidos',v:s=>s.mcu,g:10},{n:'Fã da DC',i:'🦇',d:'5 títulos da DC assistidos',v:s=>s.dc,g:5}];

function useLoad(fn,deps){
  const [d,setD]=useState(null),[e,setE]=useState(null);
  useEffect(()=>{let ok=true;setD(null);setE(null);fn().then(x=>ok&&setD(x)).catch(x=>ok&&setE(x.message||'Falha de conexão'));return()=>{ok=false;};},deps);
  return [d,e];
}

// ===== componentes =====
// ===== Animacoes estilo Netflix =====
const SH=new Animated.Value(0.45);
function Fade({children,delay,style}){
  const a=useRef(new Animated.Value(0)).current;
  useEffect(()=>{Animated.timing(a,{toValue:1,duration:380,delay:delay||0,useNativeDriver:true}).start();},[]);
  return <Animated.View style={[{flex:style?undefined:1,opacity:a,transform:[{translateY:a.interpolate({inputRange:[0,1],outputRange:[14,0]})}]},style]}>{children}</Animated.View>;
}
function MLogo({size,color}){
  return (<Svg width={size} height={size*1.2} viewBox="0 0 100 120"><Defs><SG id="mg" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ff3b40"/><Stop offset="1" stopColor="#9c0e12"/></SG></Defs>
    <Path fill={color||'url(#mg)'} d="M10 0H32L50 44L68 0H90V120H72V34L55 78H45L28 34V120H10Z"/></Svg>);
}
// Icones em imagem (Icons8, PNG preto com transparencia) pintados com tintColor
function Ico({n,c,z}){
  const [bad,setBad]=useState(false);
  if(bad)return <View style={{width:z,height:z,borderRadius:z/2,borderWidth:2,borderColor:c}}/>;
  return <Image source={{uri:'https://img.icons8.com/ios-filled/96/'+n+'.png'}} onError={()=>setBad(true)} style={{width:z,height:z,tintColor:c}} resizeMode="contain"/>;
}
function TopBar({title,S,bg}){
  return (<View pointerEvents="box-none" style={{position:bg?'absolute':'relative',top:0,left:0,right:0,zIndex:5,paddingTop:(StatusBar.currentHeight||36)+6,paddingBottom:10,paddingHorizontal:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
    {bg?<Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:BG,opacity:bg}]}/>:<View style={[StyleSheet.absoluteFill,{backgroundColor:BG}]}/>}
    <View style={{flexDirection:'row',alignItems:'center'}}><MLogo size={20} color={R}/><Text style={[s.logoT,{marginLeft:10}]}>{title}</Text></View>
    <View style={{flexDirection:'row'}}><T onPress={S.goSearch} style={s.ib}><Ico n="search" c="#fff" z={22}/></T><T onPress={S.goBell} style={s.ib}><Ico n="trophy" c="#fff" z={22}/></T></View></View>);
}
function Splash({onEnd}){
  const a=useRef(new Animated.Value(0)).current,o=useRef(new Animated.Value(1)).current;
  useEffect(()=>{
    Animated.loop(Animated.sequence([Animated.timing(SH,{toValue:1,duration:900,useNativeDriver:true}),Animated.timing(SH,{toValue:0.45,duration:900,useNativeDriver:true})])).start();
    Animated.sequence([Animated.spring(a,{toValue:1,friction:5,tension:40,useNativeDriver:true}),Animated.delay(900),Animated.timing(o,{toValue:0,duration:450,useNativeDriver:true})]).start(()=>onEnd());
  },[]);
  return (<Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:BG,alignItems:'center',justifyContent:'center',opacity:o,zIndex:200,elevation:60}]}>
    <Animated.View style={{opacity:a,transform:[{scale:a.interpolate({inputRange:[0,1],outputRange:[0.5,1]})}],alignItems:'center'}}><MLogo size={84}/>
      <Text style={{color:'#fff',fontFamily:BB,fontSize:38,letterSpacing:7,marginTop:14}}>MARATONAS</Text></Animated.View></Animated.View>);
}
function NavBtn({n,on,f}){
  const a=useRef(new Animated.Value(on?1:0)).current;
  useEffect(()=>{Animated.spring(a,{toValue:on?1:0,friction:6,useNativeDriver:true}).start();},[on]);
  const c=on?R:'#777';
  return (<T onPress={f} activeOpacity={1} style={{alignItems:'center',flex:1,paddingVertical:4}}>
    <Animated.View style={{transform:[{scale:a.interpolate({inputRange:[0,1],outputRange:[1,1.15]})},{translateY:a.interpolate({inputRange:[0,1],outputRange:[0,-2]})}]}}><Ico n={n[1]} c={c} z={24}/></Animated.View>
    <Text style={{color:c,fontSize:11,marginTop:3,fontWeight:on?'700':'400'}}>{n[0]}</Text></T>);
}
function Poster({it,w,S,onLong}){
  const [bad,setBad]=useState(false),u=S.items[it.id],p=u?prog(u):0,sc=useRef(new Animated.Value(1)).current,op=useRef(new Animated.Value(0)).current;
  const to=v=>Animated.spring(sc,{toValue:v,friction:6,useNativeDriver:true}).start();
  return (<T onPress={()=>S.open(it)} onLongPress={onLong} onPressIn={()=>to(0.93)} onPressOut={()=>to(1)} activeOpacity={1} style={{width:w,marginRight:10,marginBottom:8}}>
    <Animated.View style={{transform:[{scale:sc}]}}>
      <View style={{width:w,height:w*1.5,borderRadius:10,overflow:'hidden',backgroundColor:C2}}>
        <Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:'#2a2a2a',opacity:SH}]}/>
        {it.poster&&!bad?<Animated.Image source={{uri:it.poster}} onLoad={()=>Animated.timing(op,{toValue:1,duration:350,useNativeDriver:true}).start()} onError={()=>setBad(true)} style={[StyleSheet.absoluteFill,{opacity:op}]} resizeMode="cover"/>
          :<LinearGradient colors={['#2b1416','#0b0b0b']} style={s.ph}><View style={s.tagR}><Text style={s.tagRT}>{it.type==='movie'?'FILME':it.type==='tv'?'SÉRIE':'ANIME'}</Text></View><Text style={[s.phT,{fontSize:Math.max(14,w*0.15)}]} numberOfLines={5}>{it.title}</Text></LinearGradient>}
        <T onPress={()=>S.setSt(it,u&&u.st==='done'?null:'done')} style={[s.ck,u&&u.st==='done'&&s.ckOn]}>{u&&u.st==='done'?<Text style={{color:'#fff',fontSize:14,fontWeight:'900'}}>✓</Text>:null}</T>
        {u&&u.fav?<Text style={s.heart}>♥</Text>:null}
        {p>0?<View style={s.pb}><View style={{width:(p*100)+'%',height:3,backgroundColor:R}}/></View>:null}
      </View>
      <Text style={s.pt} numberOfLines={1}>{it.title}</Text>
      <Text style={s.ps}>{it.year||''}{it.score?' · ★ '+it.score.toFixed(1):''}</Text>
    </Animated.View>
  </T>);
}
function Wide({it,S}){
  const u=S.items[it.id]||it,p=prog(u),uri=it.back||it.poster;
  return (<T onPress={()=>S.open(it)} activeOpacity={0.85} style={{width:230,marginRight:10,marginBottom:8}}>
    <View style={{width:230,height:130,borderRadius:10,overflow:'hidden',backgroundColor:C2}}>
      {uri?<Image source={{uri}} style={StyleSheet.absoluteFill} resizeMode="cover"/>:null}
      <LinearGradient colors={['transparent','#000000dd']} style={StyleSheet.absoluteFill}/>
      <Text style={s.wt} numberOfLines={2}>▶ {it.title}</Text>
      <View style={s.pb}><View style={{width:(p*100)+'%',height:3,backgroundColor:R}}/></View></View></T>);
}
const H2=({children,pad})=><View style={{flexDirection:'row',alignItems:'center',marginTop:24,marginBottom:12,paddingLeft:pad?16:0}}><View style={{width:4,height:20,backgroundColor:R,borderRadius:2,marginRight:10}}/><Text style={s.h2}>{children}</Text></View>;
const Sec=({t,pad})=><H2 pad={pad}>{t}</H2>;
function Row({title,items,S,rank,wide}){
  if(!items||!items.length)return null;
  return (<Fade style={{}}><Sec t={title} pad/><FlatList horizontal data={items} keyExtractor={x=>x.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:16}} initialNumToRender={4} windowSize={5}
    renderItem={({item,index})=>wide?<Wide it={item} S={S}/>:rank?<View style={{flexDirection:'row',alignItems:'flex-end',marginRight:4}}><Text style={s.rank}>{index+1}</Text><Poster it={item} w={104} S={S}/></View>:<Poster it={item} w={112} S={S}/>}/></Fade>);
}
function Feed({title,fn,deps,S,rank}){
  const [d,e]=useLoad(fn,deps||[]);
  if(e)return <View><Sec t={title} pad/><Text style={s.err}>{e}</Text></View>;
  if(!d)return <View><Sec t={title} pad/><View style={{flexDirection:'row',paddingHorizontal:16}}>{[0,1,2,3].map(i=><Animated.View key={i} style={{width:112,height:168,borderRadius:10,marginRight:10,backgroundColor:'#2a2a2a',opacity:SH}}/>)}</View></View>;
  return <Row title={title} items={d} S={S} rank={rank}/>;
}
function HeroImg({uri,Wd,H}){
  const op=useRef(new Animated.Value(0)).current;
  return <Animated.Image source={{uri}} onLoad={()=>Animated.timing(op,{toValue:1,duration:700,useNativeDriver:true}).start()} resizeMode="cover" style={{position:'absolute',top:0,left:0,width:Wd,height:H,opacity:op}}/>;
}
const Chip=({t,on,f})=><T onPress={f} style={[s.chip,on&&{backgroundColor:'#fff',borderColor:'#fff'}]}><Text style={{color:on?'#000':'#ccc',fontSize:13,fontWeight:on?'700':'400'}}>{t}</Text></T>;
const Bars=({d})=>{const mx=Math.max(1,...d.map(x=>x.v));return (<View style={{flexDirection:'row',alignItems:'flex-end',height:110,marginVertical:8}}>{d.map(x=>(<View key={x.l} style={{flex:1,alignItems:'center'}}><Text style={s.ps}>{x.v}</Text><View style={{width:18,height:4+x.v/mx*66,backgroundColor:R,borderRadius:4}}/><Text style={s.ps}>{x.l}</Text></View>))}</View>);};
const PBar=({p,h})=><View style={{height:h||6,borderRadius:6,backgroundColor:'#ffffff22',overflow:'hidden'}}><View style={{height:'100%',width:(Math.min(1,p)*100)+'%',backgroundColor:R}}/></View>;

// ===== Inicio =====
function Home({S}){
  const [tr]=useLoad(()=>tmdb('/trending/all/week').then(r=>r.results.filter(x=>x.media_type!=='person').map(x=>fromT(x))),[]);
  const y=useRef(new Animated.Value(0)).current,[ix,setIx]=useState(0),its=Object.values(S.items),hs=tr?tr.slice(0,5):[],st=calc(S.items,S.tl);
  const nR=useRef(0);nR.current=hs.length;
  const pan=useRef(PanResponder.create({onMoveShouldSetPanResponder:(e,g)=>Math.abs(g.dx)>12&&Math.abs(g.dx)>Math.abs(g.dy)*1.5,onPanResponderTerminationRequest:()=>false,onPanResponderRelease:(e,g)=>{const n=nR.current;if(n<2)return;if(g.dx<-40)setIx(i=>(i+1)%n);else if(g.dx>40)setIx(i=>(i-1+n)%n);}})).current;
  useEffect(()=>{if(hs.length<2)return;const tm=setInterval(()=>setIx(i=>(i+1)%hs.length),6500);return()=>clearInterval(tm);},[hs.length]);
  const h=hs[ix],HW=W-32,HH=Math.round(HW*1.2),pc=Math.round(st.overall*100),seeds=its.filter(i=>i.src==='tmdb'&&(i.fav||i.st==='done')).slice(-3),hu=h?S.items[h.id]||{}:{};
  return (<View style={{flex:1}}>
    <Animated.ScrollView onScroll={Animated.event([{nativeEvent:{contentOffset:{y}}}],{useNativeDriver:true})} scrollEventThrottle={16} contentContainerStyle={{paddingBottom:120}}>
      <LinearGradient colors={['#4a1013','#1b0a0b','#080808']} start={{x:1,y:0}} end={{x:0.15,y:1}} style={{paddingTop:(StatusBar.currentHeight||36)+66,paddingHorizontal:16,paddingBottom:22}}>
        <Fade style={{}}>
          <View style={s.logoTag}><Text style={s.logoTagT}>MARATONAS</Text></View>
          <Text style={s.heroT}>{'MINHAS\nMARATONAS'}</Text>
          <Text style={{color:'#cfcfcf',marginTop:8,marginBottom:18}}>Filmes, séries e animes. Tudo num só lugar.</Text>
          <View style={{flexDirection:'row',alignItems:'baseline'}}><Text style={s.pct}>{pc}</Text><Text style={s.pctS}>%</Text></View>
          <View style={s.bar}><LinearGradient colors={['#9e0f13',R]} start={{x:0,y:0}} end={{x:1,y:0}} style={{height:'100%',width:pc+'%',borderRadius:8}}/></View>
          <Text style={s.ps}>{st.D.length} de {st.L.length} títulos concluídos</Text>
          <View style={{flexDirection:'row',marginTop:14}}>{[['Filmes',st.mv.length],['Séries',st.tv.length],['Animes',st.an.length]].map((a,i)=><View key={a[0]} style={[s.stat3,i===2&&{marginRight:0}]}><Text style={s.statN}>{a[1]}</Text><Text style={s.ps}>{a[0]}</Text></View>)}</View>
        </Fade></LinearGradient>
      {h?(<View {...pan.panHandlers} style={{marginHorizontal:16,height:HH,borderRadius:18,overflow:'hidden',backgroundColor:C1,borderWidth:1,borderColor:'#222'}}>
        <HeroImg key={h.id} uri={(h.poster||h.back||'').replace('/w342/','/w780/')} Wd={HW} H={HH}/>
        <LinearGradient colors={['transparent','#080808cc','#080808']} style={{position:'absolute',bottom:0,left:0,right:0,height:HH*0.62}}/>
        <Fade key={'t'+h.id} style={{position:'absolute',left:16,right:16,bottom:18}}>
          <Text style={s.logo}>EM ALTA</Text>
          <Text style={[s.big,{fontSize:40,lineHeight:40}]} numberOfLines={2}>{h.title}</Text>
          <Text style={{color:'#46d369',fontWeight:'700',marginTop:4}}>{h.score?Math.round(h.score*10)+'% relevante':''}<Text style={{color:MU,fontWeight:'400'}}>  {h.year} · {h.type==='tv'?'Série':'Filme'}</Text></Text>
          <Text style={{color:'#ddd',marginVertical:8,lineHeight:19}} numberOfLines={2}>{h.overview}</Text>
          <View style={{flexDirection:'row',alignItems:'center'}}>
            <T style={s.btnW} onPress={()=>{S.setSt(h,'watching');S.open(h);}}><Text style={s.btnWT}>▶ Assistir</Text></T>
            <T style={[s.btn,{backgroundColor:'#ffffff2e'}]} onPress={()=>S.upd(h,{st:hu.st?null:'want'})}><Text style={s.btnT}>{hu.st?'✓ Na lista':'＋ Minha lista'}</Text></T>
            <T style={[s.btn,{backgroundColor:'#ffffff2e',marginRight:0}]} onPress={()=>S.open(h)}><Text style={s.btnT}>Detalhes</Text></T></View>
          <View style={{flexDirection:'row',marginTop:12}}>{hs.map((x,i)=><View key={x.id} style={{height:4,width:i===ix?22:6,borderRadius:2,marginRight:5,backgroundColor:i===ix?R:'#555'}}/>)}</View>
        </Fade></View>):<View style={{height:HH,marginHorizontal:16,borderRadius:18,backgroundColor:'#2a2a2a'}}/>}
      <Row title="Continue de onde parei" items={its.filter(i=>i.st==='watching')} S={S} wide/>
      <Feed title="Top 10 da semana" S={S} rank fn={()=>tmdb('/trending/all/week').then(r=>r.results.filter(x=>x.media_type!=='person').slice(0,10).map(x=>fromT(x)))}/>
      <Row title="Minha próxima maratona" items={its.filter(i=>i.st==='want').slice(0,15)} S={S}/>
      <Feed title="Filmes populares" S={S} fn={()=>tmdb('/movie/popular').then(r=>r.results.map(x=>fromT(x,'movie')))}/>
      <Feed title="Séries populares" S={S} fn={()=>tmdb('/tv/popular').then(r=>r.results.map(x=>fromT(x,'tv')))}/>
      <Feed title="Animes populares" S={S} fn={()=>anilist({page:1,sort:['POPULARITY_DESC']}).then(r=>r.Page.media.map(fromA))}/>
      <Feed title="Lançamentos" S={S} fn={()=>tmdb('/movie/now_playing').then(r=>r.results.map(x=>fromT(x,'movie')))}/>
      <Feed title="Mais bem avaliados" S={S} fn={()=>tmdb('/movie/top_rated').then(r=>r.results.map(x=>fromT(x,'movie')))}/>
      <Feed title="Você provavelmente vai gostar" S={S} deps={[seeds.length]} fn={()=>seeds.length
        ?Promise.all(seeds.map(x=>tmdb('/'+x.type+'/'+x.rid+'/recommendations'))).then(rs=>dedup(rs.reduce((a,r,i)=>a.concat(r.results.map(z=>fromT(z,seeds[i].type))),[])).filter(x=>!S.items[x.id]))
        :tmdb('/discover/movie',{sort_by:'vote_average.desc','vote_count.gte':2000}).then(r=>r.results.map(x=>fromT(x,'movie')))}/>
      <Text style={s.attr}>Este produto usa a API do TMDB, mas não é endossado ou certificado pelo TMDB. Dados de animes: AniList.</Text>
    </Animated.ScrollView>
    <TopBar title="Início" S={S} bg={y.interpolate({inputRange:[40,200],outputRange:[0,0.97],extrapolate:'clamp'})}/>
  </View>);
}

// ===== Explorar =====
function Explore({S}){
  const [o,setO]=useState({type:'all',q:'',cat:null,sort:'pop',min:0,year:''}),[dq,setDq]=useState('');
  const [list,setList]=useState([]),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[more,setMore]=useState(true),[err,setErr]=useState(null),gen=useRef(0);
  useEffect(()=>{const t=setTimeout(()=>setDq(o.q.trim()),500);return()=>clearTimeout(t);},[o.q]);
  const load=async pg=>{
    const g=++gen.current;setBusy(true);setErr(null);
    try{const r=await fetchPage({...o,q:dq},pg);if(g!==gen.current)return;setList(l=>dedup(pg===1?r:l.concat(r)));setMore(r.length>0);setPage(pg);}
    catch(e){if(g===gen.current)setErr(e.message||'Falha de conexão');}
    if(g===gen.current)setBusy(false);
  };
  const key=JSON.stringify({...o,q:dq});
  useEffect(()=>{setList([]);setMore(true);load(1);},[key]);
  const set=p=>setO({...o,...p});
  const head=(<View style={{paddingBottom:6}}>
    <TextInput style={s.input} placeholder="Buscar filmes, séries, animes..." placeholderTextColor={MU} value={o.q} onChangeText={q=>set({q})}/>
    <View style={{flexDirection:'row'}}><Chip t="🕒 Cronologia MCU" on f={()=>S.tlOpen('mcu')}/><Chip t="🕒 Cronologia DC" on f={()=>S.tlOpen('dc')}/></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {[['all','Tudo'],['movie','Filmes'],['tv','Séries'],['anime','Animes']].map(a=><Chip key={a[0]} t={a[1]} on={!o.cat&&o.type===a[0]} f={()=>set({type:a[0],cat:null})}/>)}</ScrollView>
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>{CATS.map(c=><Chip key={c.n} t={c.n} on={o.cat===c} f={()=>set({cat:o.cat===c?null:c})}/>)}</ScrollView>
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {[['pop','Popularidade'],['rate','Nota'],['new','Recentes']].map(a=><Chip key={a[0]} t={a[1]} on={o.sort===a[0]} f={()=>set({sort:a[0]})}/>)}
      {[0,6,7,8].map(n=><Chip key={n} t={n?'Nota ≥ '+n:'Qualquer nota'} on={o.min===n} f={()=>set({min:n})}/>)}
      <TextInput style={[s.chip,{width:80,color:'#fff'}]} placeholder="Ano" placeholderTextColor={MU} keyboardType="numeric" maxLength={4} value={o.year} onChangeText={y=>set({year:y.length===4||!y?y:o.year===''&&y?y:y})}/>
    </ScrollView>
    {err?<Text style={s.err}>{err}</Text>:null}
  </View>);
  return (<FlatList data={list} numColumns={3} keyExtractor={x=>x.id} ListHeaderComponent={head} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{paddingHorizontal:16,paddingBottom:110}} onEndReachedThreshold={0.6} onEndReached={()=>{if(!busy&&more&&list.length)load(page+1);}}
    renderItem={({item})=><Poster it={item} w={GW} S={S}/>} initialNumToRender={12} windowSize={7}
    ListFooterComponent={busy?<ActivityIndicator color={R} style={{margin:20}}/>:(!list.length&&!err?<Text style={s.err}>Nada encontrado.</Text>:null)}/>);
}

// ===== Minha lista =====
function MyListMe({S,seg}){
  const [f,setF]=useState('all');
  const its=Object.values(S.items).filter(i=>i.st||i.fav).filter(i=>f==='all'||(f==='fav'?i.fav:i.st===f)).sort((a,b)=>(b.added||0)-(a.added||0));
  const head=(<View>{seg}<Sec t="Meus títulos" pad/>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,marginBottom:8}} contentContainerStyle={{paddingHorizontal:16}}>
      <Chip t="Todos" on={f==='all'} f={()=>setF('all')}/>{Object.keys(ST).map(k=><Chip key={k} t={ST[k]} on={f===k} f={()=>setF(k)}/>)}<Chip t="♥ Favoritos" on={f==='fav'} f={()=>setF('fav')}/></ScrollView></View>);
  return <FlatList data={its} numColumns={3} keyExtractor={x=>x.id} ListHeaderComponent={head} contentContainerStyle={{paddingBottom:120}} columnWrapperStyle={{paddingHorizontal:16}}
    renderItem={({item})=><Poster it={item} w={GW} S={S}/>} ListEmptyComponent={<Text style={s.err}>Nenhum título aqui ainda. Explore e adicione!</Text>}/>;
}

// ===== Listas Marvel e DC (ordem de lancamento) =====
// Formato: @ANO muda o ano; "Titulo|s|busca" (s=serie, padrao=filme); "Titulo ~N" = temporada N
const RAW_M=`
@2002
Homem-Aranha|f|Spider-Man
@2004
Homem-Aranha 2|f|Spider-Man 2
@2007
Homem-Aranha 3|f|Spider-Man 3
@2008
Homem de Ferro
O Incrível Hulk
O Justiceiro: Zona de Guerra|f|Punisher: War Zone
@2009
X-Men Origens: Wolverine
@2010
Homem de Ferro 2
@2011
Thor
X-Men: Primeira Classe
Capitão América: O Primeiro Vingador
@2012
Os Vingadores
Motoqueiro Fantasma: Espírito de Vingança
O Espetacular Homem-Aranha
@2013
Homem de Ferro 3
Wolverine: Imortal
Thor: O Mundo Sombrio
Agents of S.H.I.E.L.D. ~1|s
@2014
Capitão América: O Soldado Invernal
O Espetacular Homem-Aranha 2: A Ameaça de Electro|f|The Amazing Spider-Man 2
X-Men: Dias de um Futuro Esquecido
Guardiões da Galáxia
@2015
Vingadores: Era de Ultron
Agent Carter ~1|s|Marvel's Agent Carter
Demolidor ~1|s|Marvel's Daredevil
Quarteto Fantástico
Homem-Formiga
Jessica Jones ~1|s|Marvel's Jessica Jones
Agents of S.H.I.E.L.D. ~2|s
@2016
Deadpool
Capitão América: Guerra Civil
X-Men: Apocalipse
Demolidor ~2|s|Marvel's Daredevil
Doutor Estranho
Luke Cage ~1|s|Marvel's Luke Cage
Agent Carter ~2|s|Marvel's Agent Carter
Agents of S.H.I.E.L.D. ~3|s
Agents of S.H.I.E.L.D. ~4|s
@2017
Logan
Legião ~1|s|Legion
Guardiões da Galáxia Vol. 2
Homem-Aranha: De Volta ao Lar
Punho de Ferro ~1|s|Marvel's Iron Fist
Os Defensores ~1|s|Marvel's The Defenders|m
O Justiceiro ~1|s|Marvel's The Punisher
Inumanos ~1|s|Marvel's Inhumans|m
The Gifted ~1|s
Fugitivos ~1|s|Marvel's Runaways
Thor: Ragnarok
@2018
Pantera Negra
Vingadores: Guerra Infinita
Homem-Formiga e a Vespa
Venom
Deadpool 2
Homem-Aranha: No Aranhaverso|f|Spider-Man: Into the Spider-Verse
Demolidor ~3|s|Marvel's Daredevil
Jessica Jones ~2|s|Marvel's Jessica Jones
Luke Cage ~2|s|Marvel's Luke Cage
Punho de Ferro ~2|s|Marvel's Iron Fist
Manto e Adaga ~1|s|Marvel's Cloak & Dagger
Fugitivos ~2|s|Marvel's Runaways
Legião ~2|s|Legion
The Gifted ~2|s
Agents of S.H.I.E.L.D. ~5|s
@2019
Capitã Marvel
Vingadores: Ultimato
X-Men: Fênix Negra
Homem-Aranha: Longe de Casa
O Justiceiro ~2|s|Marvel's The Punisher
Manto e Adaga ~2|s|Marvel's Cloak & Dagger
Fugitivos ~3|s|Marvel's Runaways
Jessica Jones ~3|s|Marvel's Jessica Jones
Legião ~3|s|Legion
Agents of S.H.I.E.L.D. ~6|s
@2020
Os Novos Mutantes
Helstrom ~1|s|Marvel's Helstrom|m
Agents of S.H.I.E.L.D. ~7|s
@2021
WandaVision ~1|s||m
Falcão e o Soldado Invernal ~1|s|The Falcon and the Winter Soldier|m
Loki ~1|s
Viúva Negra
What If...? ~1|s
Shang-Chi e a Lenda dos Dez Anéis
Venom: Tempo de Carnificina
Eternos
Gavião Arqueiro ~1|s|Hawkeye|m
Homem-Aranha: Sem Volta Para Casa
M.O.D.O.K. ~1|s|M.O.D.O.K.|m
Hit-Monkey ~1|s|Marvel's Hit-Monkey
@2022
Morbius
Cavaleiro da Lua ~1|s|Moon Knight|m
Doutor Estranho no Multiverso da Loucura
Ms. Marvel ~1|s||m
Thor: Amor e Trovão
Eu Sou Groot ~1|s|I Am Groot
Mulher-Hulk: Defensora de Heróis ~1|s|She-Hulk: Attorney at Law|m
Lobisomem na Noite|f|Werewolf by Night
Pantera Negra: Wakanda Para Sempre
Guardiões da Galáxia: Especial de Festas|f|The Guardians of the Galaxy Holiday Special
@2023
Homem-Formiga e a Vespa: Quantumania
Guardiões da Galáxia Vol. 3
Invasão Secreta ~1|s|Secret Invasion|m
Eu Sou Groot ~2|s|I Am Groot
Loki ~2|s
As Marvels
What If...? ~2|s
Homem-Aranha: Através do Aranhaverso
@2024
Echo ~1|s||m
X-Men '97 ~1|s
Deadpool & Wolverine
Agatha Desde Sempre ~1|s|Agatha All Along|m
What If...? ~3|s
Madame Teia
Venom: A Última Rodada
Kraven: O Caçador
@2025
Capitão América: Admirável Mundo Novo
Demolidor: Renascido ~1|s|Daredevil: Born Again
Thunderbolts*
Coração de Ferro ~1|s|Ironheart|m
Quarteto Fantástico: Primeiros Passos|f|The Fantastic Four: First Steps
Olhos de Wakanda ~1|s|Eyes of Wakanda|m
Marvel Zombies ~1|s||m
Seu Amigão da Vizinhança: Homem-Aranha ~1|s|Your Friendly Neighborhood Spider-Man
@2026
Wonder Man ~1|s||m
Demolidor: Renascido ~2|s|Daredevil: Born Again
O Justiceiro: Uma Última Morte|f|The Punisher: One Last Kill
Homem-Aranha: Um Novo Dia|f|Spider-Man: Brand New Day
VisionQuest ~1|s||m
X-Men '97 ~2|s
Vingadores: Doutor Destino|f|Avengers: Doomsday
@2027
Seu Amigão da Vizinhança: Homem-Aranha ~2|s|Your Friendly Neighborhood Spider-Man
Demolidor: Renascido ~3|s|Daredevil: Born Again
Homem-Aranha: Além do Aranhaverso|f|Spider-Man: Beyond the Spider-Verse
Vingadores: Guerras Secretas|f|Avengers: Secret Wars
@2028
Pantera Negra 3
`;
const RAW_D=`
@2013
O Homem de Aço|f|Man of Steel
@2016
Batman vs Superman: A Origem da Justiça|f|Batman v Superman: Dawn of Justice
Esquadrão Suicida|f|Suicide Squad
@2017
Mulher-Maravilha|f|Wonder Woman
Liga da Justiça|f|Justice League
@2018
Aquaman
@2019
Shazam!
@2020
Aves de Rapina: Arlequina e Sua Emancipação Fantabulosa|f|Birds of Prey (and the Fantabulous Emancipation of One Harley Quinn)
Mulher-Maravilha 1984|f|Wonder Woman 1984
@2021
Liga da Justiça de Zack Snyder|f|Zack Snyder's Justice League
O Esquadrão Suicida|f|The Suicide Squad
@2022
Pacificador ~1|s|Peacemaker
Adão Negro|f|Black Adam
@2023
Shazam! Fúria dos Deuses|f|Shazam! Fury of the Gods
The Flash
Besouro Azul|f|Blue Beetle
Aquaman 2: O Reino Perdido|f|Aquaman and the Lost Kingdom
@2024
Comando das Criaturas ~1|s|Creature Commandos
@2025
Superman
Pacificador ~2|s|Peacemaker
@2026
Supergirl
Lanternas ~1|s|Lanterns
Clayface
@2027
Man of Tomorrow|f|Superman: Man of Tomorrow
Comando das Criaturas ~2|s|Creature Commandos
`;
function parseL(px,raw){
  let y=0;const out=[];
  raw.trim().split('\n').forEach(l=>{
    l=l.trim();if(!l)return;
    if(l[0]==='@'){y=+l.slice(1);return;}
    const a=l.split('|'),m=a[0].match(/^(.*) ~(.+)$/),t0=m?m[1]:a[0],tp=a[1]==='s'?'tv':'movie';
    const title=m?t0+' — Temporada'+(/[,e]/.test(m[2])?'s ':' ')+m[2]:t0;
    out.push({key:px+'|'+title+'|'+y+'|'+tp,title,t0,year:y,type:tp,q:a[2]||t0,mirror:!m||a[3]==='m',soon:y>new Date().getFullYear(),show:m?t0:null,sn:m?m[2]:null});
  });
  return out;
}
const LISTS={marvel:{t:'Maratona Marvel',items:parseL('m',RAW_M)},dc:{t:'Maratona DC',items:parseL('d',RAW_D)}};
async function resolveEntry(e){
  if(e.pre)return e.pre;
  const yo=x=>+((x.release_date||x.first_air_date||'').slice(0,4))||0;
  for(const ty of(e.type==='movie'?['movie','tv']:['tv','movie'])){
    const r=await tmdb('/search/'+ty,{query:e.q});
    const c=r.results.filter(x=>ty==='movie'||e.mirror?Math.abs(yo(x)-e.year)<=1:(yo(x)>0&&yo(x)<=e.year&&e.year-yo(x)<=12)).sort((a,b)=>b.popularity-a.popularity);
    if(c[0])return fromT(c[0],ty);
  }
  return null;
}
// ===== Atualizacao automatica das listas Marvel/DC: busca lancamentos novos no TMDB e junta com a lista manual =====
const AUTO={marvel:{m:{with_companies:'420|7505'},t:{with_companies:'420|7505'}},dc:{m:{with_companies:'9993|128064|429'},t:{with_companies:'9993|429'}}};
const nrm=s=>(s||'').toLowerCase().replace(/[\W_]+/g,'');
async function autoList(k,rid){
  const cfg=AUTO[k],known=new Set(),ids=new Set(Object.keys(rid||{}).map(x=>rid[x])),out=[],today=new Date().toISOString().slice(0,10);
  LISTS[k].items.forEach(e=>{known.add(nrm(e.q));known.add(nrm(e.t0));});
  const mk=(r,ty)=>{
    const x=fromT(r,ty),d=r.release_date||r.first_air_date||'';
    if(!d||d<'2025-01-01'||(!r.poster_path&&!r.overview)||ids.has(x.id)||known.has(nrm(x.orig))||known.has(nrm(x.title)))return;
    known.add(nrm(x.orig));known.add(nrm(x.title));
    out.push({key:k[0]+'a|'+x.id,title:x.title,t0:x.title,year:+d.slice(0,4),type:ty,q:x.title,mirror:true,soon:d>today,pre:x,date:d});
  };
  const jobs=[1,2].map(pg=>tmdb('/discover/movie',{...cfg.m,page:pg,'primary_release_date.gte':'2025-01-01',without_genres:'99',sort_by:'primary_release_date.asc'}).then(r=>r.results.forEach(x=>mk(x,'movie'))))
    .concat([1,2].map(pg=>tmdb('/discover/tv',{...cfg.t,page:pg,'first_air_date.gte':'2025-01-01',without_genres:'99,10767,10764',sort_by:'first_air_date.asc'}).then(r=>r.results.forEach(x=>mk(x,'tv')))));
  await Promise.all(jobs);
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
const itemsOf=(k,S)=>LISTS[k].items.concat((S&&S.auto&&S.auto[k])||[]).map((e,i)=>({e,i})).sort((a,b)=>a.e.year-b.e.year||a.i-b.i).map(x=>x.e);
function Hub({S,go}){
  const cnt=k=>{const rel=itemsOf(k,S).filter(e=>!e.soon),ck=S.ck||{},rid=S.rid||{};return [rel.filter(e=>!!ck[e.key]||!!(e.mirror&&(S.items[rid[e.key]]||{}).st==='done')).length,rel.length];};
  const cards=[{id:'marvel',n:'MARVEL',c:['#6b1015','#1b0a0b']},{id:'dc',n:'DC',c:['#10306b','#0a0f1b']}];
  return (<View>
    <Sec t="Listas" pad/>
    <View style={{flexDirection:'row',paddingHorizontal:16}}>{cards.map((c,i)=>{const d=cnt(c.id);return (
      <T key={c.id} onPress={()=>go(c.id)} activeOpacity={0.85} style={{flex:1,marginRight:i===0?10:0}}>
        <LinearGradient colors={c.c} start={{x:0,y:0}} end={{x:1,y:1}} style={s.lcard}>
          <Text style={s.lcN}>{c.n}</Text><Text style={s.ps}>Ordem de lançamento</Text><View style={{flex:1}}/>
          <PBar p={d[1]?d[0]/d[1]:0}/><Text style={[s.ps,{marginTop:6}]}>{d[0]} de {d[1]} assistidos</Text></LinearGradient></T>);})}</View>
    {S.folders.map(f=>{const it=f.ids.map(i=>S.items[i]).filter(Boolean),pr=it.length?it.reduce((a,i)=>a+prog(i),0)/it.length:0;return (
      <T key={f.id} onPress={()=>go(f.id)} activeOpacity={0.85} style={[s.crow,{marginTop:10,marginBottom:0}]}>
        <View style={{flex:1}}><Text style={s.pt}>{f.priv?'🔒 ':''}{f.name}</Text><Text style={[s.ps,{marginBottom:6}]}>{f.ids.length} títulos · {Math.round(pr*100)}%</Text><PBar p={pr}/></View><Text style={{color:MU,fontSize:22,marginLeft:10}}>›</Text></T>);})}
    <T onPress={()=>S.ask({title:'Nome da lista',init:'',onOk:v=>S.addF(v)})} activeOpacity={0.8} style={s.newL}><Text style={{color:'#fff',fontWeight:'700'}}>＋ Criar lista</Text></T>
  </View>);
}
function MyList({S}){
  const [v,setV]=useState('hub');
  const back=<T onPress={()=>setV('hub')} style={{paddingHorizontal:16,paddingTop:8}}><Text style={{color:R,fontSize:15}}>‹ Listas</Text></T>;
  if(v==='marvel'||v==='dc')return <Checklist k={v} S={S} seg={back}/>;
  if(S.folders.find(f=>f.id===v))return <Folders S={S} init={v} onBack={()=>setV('hub')}/>;
  return <MyListMe S={S} seg={<Hub S={S} go={setV}/>}/>;
}
function CRow({e,S,nxt,info}){
  const [it]=useLoad(()=>resolveEntry(e),[e.key]);
  const ck=S.ck||{},on=!!ck[e.key]||!!(e.mirror&&it&&(S.items[it.id]||{}).st==='done');
  useEffect(()=>{if(!it)return;S.saveRid(e.key,it.id);if(e.mirror&&ck[e.key]&&(S.items[it.id]||{}).st!=='done')S.setSt(it,'done');},[it&&it.id]);
  return (<T onPress={()=>it&&S.open(e.show?{...it,only:+e.sn||null,lkey:e.key}:it)} activeOpacity={0.85} style={[s.crow2,nxt&&s.crowNx]}>
    <View style={[s.cpost,on&&{opacity:0.45}]}>{it&&it.poster?<Image source={{uri:it.poster}} style={StyleSheet.absoluteFill} resizeMode="cover"/>:<Text style={s.crowN}>{e.t0[0]}</Text>}</View>
    <View style={{flex:1,marginLeft:14,marginRight:10}}>
      <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',marginBottom:6}}>
        {nxt?<View style={s.tagNx}><Text style={s.tagNxT}>PRÓXIMO</Text></View>:null}
        <View style={s.tagG}><Text style={s.tagGT}>{e.type==='movie'?'FILME':'SÉRIE'}</Text></View>
        {e.soon?<View style={[s.tagG,{borderColor:R}]}><Text style={[s.tagGT,{color:'#ff7276'}]}>EM BREVE</Text></View>:null}</View>
      <Text style={[s.ctitle,on&&{color:MU}]} numberOfLines={3}>{e.title}</Text>
      <Text style={[s.ps,{marginTop:4,fontSize:13}]}>{e.year}{it&&it.score?' · ★ '+it.score.toFixed(1):''}{info?' · '+info:''}</Text>
      {it&&it.overview?<Text style={s.cov} numberOfLines={2}>{it.overview}</Text>:null}</View>
    {e.soon?null:<T onPress={()=>S.tickList(e.key,!on,e.mirror?it:null)} style={[s.ck,{position:'relative',top:0,right:0,width:42,height:42,borderRadius:21},on&&s.ckOn]}>{on?<Text style={{color:'#fff',fontSize:20,fontWeight:'900'}}>✓</Text>:null}</T>}</T>);
}
function Checklist({k,S,seg}){
  const [f,setF]=useState('all'),[allS,setAllS]=useState(false),L=LISTS[k],ck=S.ck||{},rid=S.rid||{};
  const isOn=e=>!!ck[e.key]||!!(e.mirror&&(S.items[rid[e.key]]||{}).st==='done');
  const all=itemsOf(k,S),rel=all.filter(e=>!e.soon),done=rel.filter(isOn).length,pc=rel.length?done/rel.length:0;
  // series com varias temporadas: mostra so a temporada da vez (a primeira nao assistida; se todas vistas, a ultima)
  const grp={};all.forEach(e=>{if(e.show){const g=grp[e.show]||(grp[e.show]={tot:0,dn:0,cur:null,last:null});g.tot++;if(isOn(e))g.dn++;else if(!g.cur)g.cur=e.key;g.last=e.key;}});
  const keep=e=>!e.show||allS||e.key===(grp[e.show].cur||grp[e.show].last);
  const vis=all.filter(keep),nx=vis.find(e=>!e.soon&&!isOn(e));
  const base=f==='done'?all.filter(isOn):vis.filter(e=>f==='all'||(f==='movie'?e.type==='movie':f==='tv'?e.type==='tv':!e.soon&&!isOn(e)));
  const rows=[];let ly=null;base.forEach(e=>{if(e.year!==ly){ly=e.year;rows.push({hdr:1,key:'y'+k+e.year,year:e.year});}rows.push(e);});
  const head=(<View>{seg}<View style={s.hcard}>
    <Text style={s.big}>{L.t}</Text>
    <View style={{flexDirection:'row',alignItems:'baseline',marginTop:4}}><Text style={[s.pct,{fontSize:52}]}>{Math.round(pc*100)}</Text><Text style={s.pctS}>%</Text><Text style={[s.ps,{marginLeft:12,fontSize:14}]}>{done} de {rel.length} assistidos</Text></View>
    <PBar p={pc} h={10}/>
    {nx?<Text style={s.hnx}>▶ Próximo: {nx.title}</Text>:<Text style={[s.hnx,{color:'#2ecc71'}]}>Tudo assistido por enquanto 🎉</Text>}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0}} contentContainerStyle={{paddingHorizontal:16,paddingTop:12}}>
      {[['all','Tudo'],['movie','Filmes'],['tv','Séries'],['left','Faltam'],['done','Assistidos ('+done+')']].map(a=><Chip key={a[0]} t={a[1]} on={f===a[0]} f={()=>setF(a[0])}/>)}
      <Chip t={allS?'✓ Todas as temporadas':'Todas as temporadas'} on={allS} f={()=>setAllS(!allS)}/></ScrollView></View>);
  return <FlatList data={rows} keyExtractor={e=>e.key} ListHeaderComponent={head} contentContainerStyle={{paddingBottom:130}} initialNumToRender={8} windowSize={7}
    renderItem={({item})=>item.hdr?(<View style={s.yh}><Text style={s.yhT}>{item.year}</Text><View style={s.yhL}/></View>)
      :<CRow e={item} S={S} nxt={!!nx&&item.key===nx.key} info={item.show?(grp[item.show].dn+' de '+grp[item.show].tot+' temporadas vistas'):''}/>}
    ListEmptyComponent={<Text style={s.err}>{f==='done'?'Você ainda não marcou nada como assistido.':'Nada por aqui. Bom trabalho!'}</Text>}/>;
}

// ===== Favoritos =====
function Favs({S}){
  const [f,setF]=useState('all');
  const its=Object.values(S.items).filter(i=>i.fav&&(f==='all'||i.type===f)).sort((a,b)=>(b.added||0)-(a.added||0));
  const head=(<View style={{paddingHorizontal:16,paddingTop:8,paddingBottom:6}}>
    <Text style={s.big}>FAVORITOS</Text><Text style={s.ps}>{its.length} {its.length===1?'título':'títulos'}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginTop:8}}>{[['all','Tudo'],['movie','Filmes'],['tv','Séries'],['anime','Animes']].map(a=><Chip key={a[0]} t={a[1]} on={f===a[0]} f={()=>setF(a[0])}/>)}</ScrollView></View>);
  return <FlatList data={its} numColumns={3} keyExtractor={x=>x.id} ListHeaderComponent={head} contentContainerStyle={{paddingBottom:120}} columnWrapperStyle={{paddingHorizontal:16}}
    renderItem={({item})=><Poster it={item} w={GW} S={S}/>} ListEmptyComponent={<Text style={s.err}>Nenhum favorito ainda. Abra um título e toque em ♡ Favoritar.</Text>}/>;
}

// ===== Pastas =====
function Folders({S,init,onBack}){
  const [open,setOpen]=useState(init||null),[priv,setPriv]=useState(false);
  const fo=S.folders.find(f=>f.id===open);
  const pf=f=>{const it=f.ids.map(i=>S.items[i]).filter(Boolean);return it.length?it.reduce((a,i)=>a+prog(i),0)/it.length:0;};
  if(fo){
    const its=fo.ids.map(i=>S.items[i]).filter(Boolean);
    return (<ScrollView contentContainerStyle={{padding:16,paddingBottom:110}}>
      <T onPress={()=>{setOpen(null);if(onBack)onBack();}}><Text style={{color:R}}>{onBack?'‹ Listas':'‹ Pastas'}</Text></T>
      <Text style={s.big}>{fo.priv?'🔒 ':''}{fo.name}</Text><PBar p={pf(fo)}/><Text style={s.ps}>{Math.round(pf(fo)*100)}% concluído · {its.length} títulos · segure um pôster para mover · ◀ ▶ para ordenar</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',marginVertical:10}}>
        <Chip t="Renomear" f={()=>S.ask({title:'Renomear pasta',init:fo.name,onOk:v=>S.setF(fo.id,{name:v})})}/>
        <Chip t="Capa (galeria)" f={()=>pickImg([2,3]).then(v=>v&&S.setF(fo.id,{cover:v}))}/><Chip t="Capa (URL)" f={()=>S.ask({title:'URL da capa',init:fo.cover&&fo.cover.indexOf('data:')===0?'':(fo.cover||''),onOk:v=>S.setF(fo.id,{cover:v})})}/>
        <Chip t={fo.priv?'Tornar pública':'Tornar privada'} f={()=>S.setF(fo.id,{priv:!fo.priv})}/>
        <Chip t="Ordenar por ano" f={()=>S.sortF(fo.id)}/><Chip t="Excluir" f={()=>{S.delF(fo.id);setOpen(null);if(onBack)onBack();}}/></View>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>{its.map(i=>(<View key={i.id}><Poster it={i} w={GW} S={S} onLong={()=>S.pick(t=>S.moveF(fo.id,t,i))}/>
        <View style={{flexDirection:'row',justifyContent:'space-between',width:GW-6}}><T onPress={()=>S.ordF(fo.id,i.id,-1)}><Text style={s.ps}>◀</Text></T><T onPress={()=>S.inF(fo.id,i,false)}><Text style={[s.ps,{color:R}]}>Remover</Text></T><T onPress={()=>S.ordF(fo.id,i.id,1)}><Text style={s.ps}>▶</Text></T></View></View>))}</View>
      {!its.length?<Text style={s.err}>Pasta vazia. Adicione títulos pela tela de detalhes.</Text>:null}
    </ScrollView>);
  }
  return (<ScrollView contentContainerStyle={{padding:16,paddingBottom:110}}>
    <Text style={s.big}>PASTAS</Text>
    <View style={{flexDirection:'row'}}><Chip t="+ Nova pasta" on f={()=>S.ask({title:'Nome da lista',init:'',onOk:v=>S.addF(v)})}/><Chip t={priv?'🔒 Privadas visíveis':'🔒 Mostrar privadas'} on={priv} f={()=>setPriv(!priv)}/></View>
    {S.folders.filter(f=>!f.priv||priv).map(f=>{
      const first=f.ids.map(i=>S.items[i]).find(i=>i&&i.poster),cv=f.cover||(first&&first.poster);
      return (<T key={f.id} style={s.card} onPress={()=>setOpen(f.id)}>
        <View style={{width:56,height:84,borderRadius:8,backgroundColor:C2,overflow:'hidden'}}>{cv?<Image source={{uri:cv}} style={StyleSheet.absoluteFill}/>:null}</View>
        <View style={{flex:1,marginLeft:12}}><Text style={s.pt}>{f.priv?'🔒 ':''}{f.name}</Text><Text style={s.ps}>{f.ids.length} títulos · {Math.round(pf(f)*100)}%</Text><PBar p={pf(f)}/></View></T>);})}
  </ScrollView>);
}

// ===== Detalhes =====
function Season({m,S,se,ini}){
  const [ex,setEx]=useState(!!ini),[fl,setFl]=useState(false);
  const [d,e]=useLoad(()=>ex?tmdb('/tv/'+m.rid+'/season/'+se.season_number):Promise.resolve(null),[ex]);
  const w=(S.items[m.id]||{}).w||{},n=se.season_number,cnt=Object.keys(w).filter(k=>k.split('-')[0]==String(n)).length,all=cnt>=se.episode_count,pc=se.episode_count?cnt/se.episode_count:0;
  const markAll=()=>{const nw={...w};for(let e2=1;e2<=se.episode_count;e2++){const k=n+'-'+e2;if(all)delete nw[k];else nw[k]=1;}S.setW(m,nw);};
  const tog=k=>{const nw={...w};if(nw[k])delete nw[k];else nw[k]=1;S.setW(m,nw);};
  const eps=d?d.episodes:[],nk=(eps.find(ep=>!w[n+'-'+ep.episode_number])||{}).episode_number;
  return (<View style={s.scard}>
    <T onPress={()=>setEx(!ex)} activeOpacity={0.8}>
      <View style={{flexDirection:'row',alignItems:'center'}}>
        <View style={{flex:1}}><Text style={s.stT}>Temporada {n}</Text><Text style={[s.ps,{fontSize:13,marginTop:2}]}>{cnt}/{se.episode_count} episódios{all?' · completa ✓':' · faltam '+(se.episode_count-cnt)}</Text></View>
        <T onPress={markAll} style={[s.sBtn,all&&{backgroundColor:'#2ecc71',borderColor:'#2ecc71'}]}><Text style={s.sBtnT}>{all?'✓ Completa':'Marcar toda'}</Text></T>
        <Text style={s.chev}>{ex?'▴':'▾'}</Text></View>
      <View style={{marginTop:10}}><PBar p={pc} h={8}/></View></T>
    {ex&&!d&&!e?<ActivityIndicator color={R} style={{marginTop:14}}/>:null}{e?<Text style={s.err}>{e}</Text>:null}
    {ex&&d?<View style={{marginTop:12}}>
      <View style={{flexDirection:'row'}}><Chip t={fl?'✓ Só os que faltam':'Só os que faltam'} on={fl} f={()=>setFl(!fl)}/></View>
      {fl&&all?<Text style={s.err}>Todos os episódios assistidos ✓</Text>:null}
      {eps.filter(ep=>!fl||!w[n+'-'+ep.episode_number]).map(ep=>{
        const k=n+'-'+ep.episode_number,on=!!w[k],nx=ep.episode_number===nk;
        return (<T key={k} onPress={()=>tog(k)} activeOpacity={0.85} style={[s.erow,nx&&s.erowNx]}>
          <View style={[s.ethumb,on&&{opacity:0.45}]}>{ep.still_path?<Image source={{uri:img(ep.still_path,'w300')}} style={StyleSheet.absoluteFill} resizeMode="cover"/>:null}<View style={s.enum}><Text style={s.enumT}>{ep.episode_number}</Text></View></View>
          <View style={{flex:1,marginLeft:12,marginRight:8}}>
            {nx?<View style={[s.tagNx,{alignSelf:'flex-start',marginBottom:4}]}><Text style={s.tagNxT}>PRÓXIMO</Text></View>:null}
            <Text style={[s.etitle,on&&{color:MU}]} numberOfLines={2}>{ep.name}</Text>
            <Text style={[s.ps,{marginTop:2}]}>{ep.runtime?ep.runtime+' min':''}{ep.runtime&&ep.air_date?' · ':''}{ep.air_date?ep.air_date.split('-').reverse().join('/'):''}</Text>
            {ep.overview?<Text style={s.cov} numberOfLines={2}>{ep.overview}</Text>:null}</View>
          <View style={[s.ecb,on&&s.ckOn]}>{on?<Text style={{color:'#fff',fontSize:18,fontWeight:'900'}}>✓</Text>:null}</View></T>);})}
    </View>:null}
  </View>);
}
function Detail({it,S,onClose}){
  const [d,e]=useLoad(()=>loadDetail(it),[it.id]),[showAll,setShowAll]=useState(false);
  const m=d?{...it,...d}:it,u=S.items[m.id]||{};
  const star=n=>S.upd(m,{rating:u.rating===n?0:n});
  const all0=m.seasons||[],pick=all0.filter(se=>se.season_number===m.only),only=!!m.only&&!showAll&&pick.length>0,sea=only?pick:all0;
  const tt=sea.reduce((a,se)=>a+se.episode_count,0),ww=u.w||{},inSea=k=>sea.some(se=>String(se.season_number)===k.split('-')[0]);
  const we=Object.keys(ww).filter(inSea).length,seDone=only&&!!m.lkey&&tt>0&&we>=tt;
  useEffect(()=>{if(seDone&&!(S.ck||{})[m.lkey])S.tickList(m.lkey,true,null);},[seDone]);
  const markAllS=()=>{if(!only){S.setSt(m,'done');return;}const nw={...ww};sea.forEach(se=>{for(let i=1;i<=se.episode_count;i++)nw[se.season_number+'-'+i]=1;});S.setW(m,nw);};
  const clearS=()=>{if(!only){S.upd(m,{w:{},st:(u.st==='done'||u.st==='watching')?'want':u.st});return;}const nw={};Object.keys(ww).forEach(k=>{if(!inSea(k))nw[k]=ww[k];});S.setW(m,nw);};
  let nx=null;for(const se of sea){for(let i=1;i<=se.episode_count&&!nx;i++){if(!ww[se.season_number+'-'+i])nx=[se.season_number,i];}if(nx)break;}
  return (<Modal visible animationType="slide" onRequestClose={onClose}><View style={{flex:1,backgroundColor:BG}}>
    <ScrollView contentContainerStyle={{paddingBottom:60}}>
      <View style={{height:240}}><Image source={{uri:m.back||m.poster}} style={StyleSheet.absoluteFill}/><LinearGradient colors={['#08080855','#080808']} style={StyleSheet.absoluteFill}/>
        <T onPress={onClose} style={s.back}><Text style={{color:'#fff',fontSize:18}}>‹ Voltar</Text></T></View>
      <View style={{padding:16,marginTop:-70}}>
        <View style={{flexDirection:'row'}}>
          {m.poster?<Image source={{uri:m.poster}} style={{width:110,height:165,borderRadius:12,backgroundColor:C2}}/>:null}
          <View style={{flex:1,marginLeft:12,justifyContent:'flex-end'}}><Text style={s.big} numberOfLines={3}>{m.title}</Text>
            {m.orig&&m.orig!==m.title?<Text style={s.ps}>{m.orig}</Text>:null}
            <Text style={s.ps}>{m.year}{m.rt?' · '+m.rt+' min':''}{m.score?' · ★ '+m.score.toFixed(1):''}{m.rel?' · '+m.rel:''}</Text></View></View>
        <View style={{flexDirection:'row',marginTop:14}}>
          <T style={s.btnW} onPress={()=>S.setSt(m,u.st==='watching'?'done':'watching')}><Text style={s.btnWT}>{u.st==='done'?'✓ Assistido':u.st==='watching'?'✓ Concluir':'▶ Assistir'}</Text></T>
          <T style={[s.btn,{backgroundColor:'#ffffff22',flex:1,alignItems:'center',marginRight:0}]} onPress={()=>S.upd(m,{st:u.st?null:'want'})}><Text style={s.btnT}>{u.st?'✓ Na lista':'＋ Minha lista'}</Text></T></View>
        {e?<Text style={s.err}>{e}</Text>:!d?<ActivityIndicator color={R} style={{margin:10}}/>:null}
        <Text style={s.ps}>{(m.genres||[]).join(' · ')}</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',marginTop:10}}>
          {Object.keys(ST).map(k=><Chip key={k} t={ST[k]} on={u.st===k} f={()=>S.setSt(m,u.st===k?null:k)}/>)}
          <Chip t={u.fav?'♥ Favorito':'♡ Favoritar'} on={!!u.fav} f={()=>S.upd(m,{fav:!u.fav})}/>
          <Chip t="＋ Lista" f={()=>S.pick(fid=>S.inF(fid,m,true))}/>
          {m.trailer?<Chip t="▶ Trailer" f={()=>Linking.openURL(m.trailer)}/>:null}</View>
        {m.type==='anime'||(m.type==='tv'&&!m.seasons)?null:null}
        <H2>Sinopse</H2><Text style={{color:'#ccc',lineHeight:20}}>{m.overview||'Sem sinopse disponível.'}</Text>
        {m.type==='tv'&&m.seasons?<View><H2>{only?'Temporada '+sea[0].season_number+': ':'Progresso: '}{Math.round((tt?we/tt:0)*100)}%</H2>
          <Text style={s.ps}>{we} de {tt} episódios assistidos · faltam {Math.max(0,tt-we)}</Text>
          {nx?<Text style={[s.ps,{color:'#ffb020',marginTop:2}]}>Próximo: T{nx[0]} E{nx[1]}</Text>:<Text style={[s.ps,{color:'#2ecc71',marginTop:2}]}>{only?'Temporada completa ✓':'Série completa ✓'}</Text>}
          <View style={{flexDirection:'row',flexWrap:'wrap',marginTop:8}}><Chip t={only?'Marcar temporada':'Todos'} on f={markAllS}/><Chip t="Limpar" f={clearS}/>{pick.length>0?<Chip t={only?'Ver todas as temporadas':'Só a temporada '+m.only} f={()=>setShowAll(only)}/>:null}</View>
          {sea.map(se=><Season key={se.id} m={m} S={S} se={se} ini={only}/>)}</View>:null}
        {m.type==='anime'&&m.tot?<View><H2>Episódios: {u.ep||0}/{m.tot}</H2><PBar p={(u.ep||0)/m.tot}/>
          <View style={{flexDirection:'row',marginTop:8}}><Chip t="−1" f={()=>S.setEp(m,Math.max(0,(u.ep||0)-1))}/><Chip t="+1" on f={()=>S.setEp(m,Math.min(m.tot,(u.ep||0)+1))}/><Chip t="Todos" f={()=>S.setEp(m,m.tot)}/></View></View>:null}
        <H2>Sua avaliação</H2>
        <View style={{flexDirection:'row'}}>{[1,2,3,4,5].map(n=><T key={n} onPress={()=>star(n)}><Text style={{fontSize:30,color:n<=(u.rating||0)?'#ffb020':'#444',marginRight:6}}>★</Text></T>)}</View>
        <TextInput style={[s.input,{height:80,textAlignVertical:'top',marginTop:10}]} multiline placeholder="Anotação pessoal..." placeholderTextColor={MU} value={u.note||''} onChangeText={t=>S.upd(m,{note:t})}/>
        {d&&m.cast&&m.cast.length?<View><H2>Elenco</H2><Text style={{color:'#ccc'}}>{m.cast.join(', ')}</Text></View>:null}
        {m.dir?<Text style={[s.ps,{marginTop:8}]}>Direção: {m.dir}</Text>:null}{m.studio?<Text style={s.ps}>Estúdio: {m.studio}</Text>:null}
      </View>
      {d&&m.sim&&m.sim.length?<Row title="Relacionados" items={m.sim} S={S}/>:null}
    </ScrollView></View></Modal>);
}

// ===== Cronologias (ordem editorial; os dados de cada titulo vem do TMDB por busca) =====
const TL={
mcu:{t:'Cronologia do MCU',list:[['Spider-Man',2002,'movie',101],['Spider-Man 2',2004,'movie',102],['Spider-Man 3',2007,'movie',103],['Iron Man',2008,'movie',4],['The Incredible Hulk',2008,'movie',6],['Iron Man 2',2010,'movie',5],['Thor',2011,'movie',7],['Captain America: The First Avenger',2011,'movie',1],['The Avengers',2012,'movie',8],['The Amazing Spider-Man',2012,'movie',104],['Iron Man 3',2013,'movie',10],['Thor: The Dark World',2013,'movie',9],['Captain America: The Winter Soldier',2014,'movie',11],['Guardians of the Galaxy',2014,'movie',12],['The Amazing Spider-Man 2',2014,'movie',105],['Agent Carter',2015,'tv',2],['Avengers: Age of Ultron',2015,'movie',14],['Ant-Man',2015,'movie',15],['Captain America: Civil War',2016,'movie',16],['Doctor Strange',2016,'movie',21],['Guardians of the Galaxy Vol. 2',2017,'movie',13],['Spider-Man: Homecoming',2017,'movie',19],['Thor: Ragnarok',2017,'movie',20],['Black Panther',2018,'movie',18],['Avengers: Infinity War',2018,'movie',22],['Ant-Man and the Wasp',2018,'movie',23],['Spider-Man: Into the Spider-Verse',2018,'movie',106],['Venom',2018,'movie',107],['Captain Marvel',2019,'movie',3],['Avengers: Endgame',2019,'movie',24],['Spider-Man: Far From Home',2019,'movie',30],['WandaVision',2021,'tv',25],['The Falcon and the Winter Soldier',2021,'tv',26],['Loki',2021,'tv',27],['Black Widow',2021,'movie',17],['What If...?',2021,'tv',24.5],['Shang-Chi and the Legend of the Ten Rings',2021,'movie',28],['Eternals',2021,'movie',29],['Hawkeye',2021,'tv',33],['Venom: Let There Be Carnage',2021,'movie',108],['Spider-Man: No Way Home',2021,'movie',31],['Moon Knight',2022,'tv',34],['Morbius',2022,'movie',109],['Doctor Strange in the Multiverse of Madness',2022,'movie',32],['Ms. Marvel',2022,'tv',35],['Thor: Love and Thunder',2022,'movie',36],['She-Hulk: Attorney at Law',2022,'tv',37],['Black Panther: Wakanda Forever',2022,'movie',38],['Ant-Man and the Wasp: Quantumania',2023,'movie',39],['Guardians of the Galaxy Vol. 3',2023,'movie',40],['Secret Invasion',2023,'tv',41],['The Marvels',2023,'movie',42],['Spider-Man: Across the Spider-Verse',2023,'movie',110],['Madame Web',2024,'movie',111],['Deadpool & Wolverine',2024,'movie',43],['Venom: The Last Dance',2024,'movie',112],['Kraven the Hunter',2024,'movie',113]]},
dc:{t:'Cronologia DC (DCEU e DCU)',list:[['Man of Steel',2013,'movie',3],['Batman v Superman: Dawn of Justice',2016,'movie',4],['Suicide Squad',2016,'movie',5],['Wonder Woman',2017,'movie',1],['Justice League',2017,'movie',7],['Aquaman',2018,'movie',8],['Shazam!',2019,'movie',9],['Birds of Prey',2020,'movie',6],['Wonder Woman 1984',2020,'movie',2],['The Suicide Squad',2021,'movie',10],['Peacemaker',2022,'tv',11],['Black Adam',2022,'movie',12],['Shazam! Fury of the Gods',2023,'movie',13],['The Flash',2023,'movie',14],['Blue Beetle',2023,'movie',15],['Aquaman and the Lost Kingdom',2023,'movie',16],['Creature Commandos',2024,'tv',17],['Superman',2025,'movie',18]]}};
function Timeline({k,S,onClose}){
  const cfg=TL[k],[mode,setMode]=useState('r'),[kind,setKind]=useState('all');
  const [d]=useLoad(()=>Promise.all(cfg.list.map(x=>tmdb('/search/'+x[2],{query:x[0],[x[2]==='movie'?'year':'first_air_date_year']:x[1]}).then(r=>({x,it:r.results[0]?fromT(r.results[0],x[2]):null})).catch(()=>({x,it:null})))),[k]);
  useEffect(()=>{if(d)S.saveTL(k,d.filter(r=>r.it).map(r=>r.it.id));},[d]);
  const all=d||[],ok=all.filter(r=>r.it),isD=r=>(S.items[r.it.id]||{}).st==='done',done=ok.filter(isD).length;
  const cnt=ty=>{const a=ok.filter(r=>r.x[2]===ty);return a.filter(isD).length+'/'+a.length;};
  const rows=(mode==='c'?all.slice().sort((a,b)=>a.x[3]-b.x[3]):all).filter(r=>kind==='all'||r.x[2]===kind);
  return (<Modal visible animationType="slide" onRequestClose={onClose}><View style={{flex:1,backgroundColor:BG,paddingTop:StatusBar.currentHeight||36}}>
    <ScrollView contentContainerStyle={{padding:16,paddingBottom:60}}>
      <T onPress={onClose}><Text style={{color:R}}>‹ Voltar</Text></T>
      <Text style={s.big}>{cfg.t}</Text><PBar p={ok.length?done/ok.length:0} h={8}/>
      <Text style={s.ps}>{done}/{ok.length} assistidos · Filmes {cnt('movie')} · Séries {cnt('tv')}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',marginTop:6}}>
        <Chip t="Lançamento" on={mode==='r'} f={()=>setMode('r')}/><Chip t="Cronológica" on={mode==='c'} f={()=>setMode('c')}/>
        <Chip t="Tudo" on={kind==='all'} f={()=>setKind('all')}/><Chip t="Filmes" on={kind==='movie'} f={()=>setKind('movie')}/><Chip t="Séries" on={kind==='tv'} f={()=>setKind('tv')}/></View>
      {!d?<ActivityIndicator color={R} style={{margin:20}}/>:!ok.length?<Text style={s.err}>Não foi possível carregar os títulos. Verifique a chave do TMDB e a conexão.</Text>:null}
      {rows.map((r,i)=>{const it=r.it,dn=it&&isD(r);return (<View key={r.x[0]} style={s.card}>
        <Text style={[s.big,{width:38,fontSize:20,color:MU}]}>{i+1}</Text>
        <T disabled={!it} onPress={()=>S.open(it)} style={{flexDirection:'row',flex:1,alignItems:'center'}}>
          <View style={{width:44,height:66,borderRadius:6,backgroundColor:C2,overflow:'hidden'}}>{it&&it.poster?<Image source={{uri:it.poster}} style={StyleSheet.absoluteFill}/>:null}</View>
          <View style={{flex:1,marginLeft:10}}><Text style={s.pt} numberOfLines={2}>{it?it.title:r.x[0]}</Text><Text style={s.ps}>{r.x[1]} · {r.x[2]==='tv'?'Série':'Filme'}</Text></View></T>
        <T disabled={!it} onPress={()=>S.setSt(it,dn?null:'done')} style={[s.chip,dn&&{backgroundColor:'#2ecc71',borderColor:'#2ecc71'}]}><Text style={{color:'#fff'}}>{dn?'✓':'○'}</Text></T></View>);})}
      <Text style={s.attr}>Ordem cronológica baseada na linha do tempo oficial dos estúdios; pode divergir em detalhes.</Text>
    </ScrollView></View></Modal>);
}
const ac=StyleSheet.create({
  card:{backgroundColor:C1,borderRadius:22,padding:22,borderWidth:1,borderColor:'#262626',marginTop:6},
  inp:{backgroundColor:C2,color:'#fff',borderRadius:14,paddingHorizontal:16,paddingVertical:15,fontSize:16,borderWidth:1,borderColor:'#2d2d2d',marginTop:12},
  pri:{backgroundColor:R,borderRadius:14,paddingVertical:16,alignItems:'center',marginTop:16},priT:{color:'#fff',fontSize:16,fontWeight:'800'},
  sec:{borderRadius:14,paddingVertical:15,alignItems:'center',marginTop:10,borderWidth:1,borderColor:'#333'},secT:{color:'#ddd',fontSize:15,fontWeight:'700'},
  goo:{backgroundColor:'#fff',borderRadius:14,paddingVertical:15,flexDirection:'row',alignItems:'center',justifyContent:'center'},
  div:{flexDirection:'row',alignItems:'center',marginVertical:18},divL:{flex:1,height:1,backgroundColor:'#2a2a2a'},divT:{color:MU,marginHorizontal:12,fontSize:12,letterSpacing:1},
  tit:{color:'#fff',fontFamily:BB,fontSize:38,letterSpacing:1,textAlign:'center',marginTop:12},sub:{color:MU,fontSize:14,textAlign:'center',marginTop:6,lineHeight:20,marginBottom:22},
  box:{borderRadius:12,padding:12,marginTop:14,borderWidth:1}
});
const trErr=m=>{m=m||'';
  if(/already registered|already been registered/i.test(m))return 'Esse e-mail já tem conta. Toque em "Entrar".';
  if(/invalid login/i.test(m))return 'E-mail ou senha incorretos.';
  if(/not confirmed/i.test(m))return 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam).';
  if(/rate limit|too many|security purposes/i.test(m))return 'Muitas tentativas ou e-mails enviados. Aguarde alguns minutos e tente de novo. Se continuar, desligue "Confirm email" no painel do Supabase.';
  if(/signups? (not allowed|are disabled)|signup.*disabled/i.test(m))return 'Os cadastros estão desativados no painel do Supabase (Authentication, Sign In / Providers, permitir novos usuários).';
  if(/password/i.test(m)&&/(least|short|weak)/i.test(m))return 'A senha precisa ter pelo menos 6 caracteres.';
  if(/email.*invalid|invalid.*email|unable to validate email/i.test(m))return 'Esse e-mail não parece válido. Use um e-mail real.';
  if(/network|failed to fetch/i.test(m))return 'Sem conexão com a internet.';
  if(/api key|apikey|jwt/i.test(m))return 'Chave do projeto inválida. Confira a URL e a chave no App.js.';
  return 'Não foi possível concluir. Tente de novo.';};
function Account({S}){
  const [mode,setMode]=useState('in'),[em,setEm]=useState(''),[pw,setPw]=useState(''),[sh,setSh]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState(null);
  if(!S.sbOn)return <Text style={s.err}>Nuvem não configurada. Defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY (veja .env.example e supabase.sql). O app segue funcionando offline.</Text>;
  if(S.sess){const mail=S.sess.email||'';return (<View style={ac.card}>
    <View style={{alignItems:'center'}}><View style={[s.avatar,{width:64,height:64,borderRadius:32}]}><Text style={{color:'#fff',fontSize:26}}>{(mail[0]||'?').toUpperCase()}</Text></View>
      <Text style={[s.pt,{fontSize:17,marginTop:10}]}>{mail}</Text>
      <Text style={[s.ps,{marginTop:4,textAlign:'center'}]}>{S.syn||'Sincronização automática ativa.'}</Text></View>
    <T onPress={S.syncNow} style={ac.pri}><Text style={ac.priT}>Sincronizar agora</Text></T>
    <T onPress={S.logout} style={ac.sec}><Text style={ac.secT}>Sair da conta</Text></T></View>);}
  const go=()=>{if(busy)return;const e=em.trim();
    if(!e){setMsg({t:'err',x:'Digite seu e-mail.'});return;}
    if(pw.length<6){setMsg({t:'err',x:'A senha precisa ter pelo menos 6 caracteres.'});return;}
    setBusy(true);setMsg(null);
    S.auth(mode,e,pw).then(r=>{setBusy(false);if(r==='confirm')setMsg({t:'ok',x:'Conta criada! Abra o e-mail que enviamos, confirme e depois toque em Entrar.'});})
      .catch(x=>{setBusy(false);setMsg({t:'err',x:trErr(x.message),raw:x.message});});};
  const err=msg&&msg.t==='err';
  return (<View style={ac.card}>
    <View style={{alignItems:'center'}}><MLogo size={46}/></View>
    <Text style={ac.tit}>{mode==='in'?'BEM-VINDO DE VOLTA':'CRIE SUA CONTA'}</Text>
    <Text style={ac.sub}>{mode==='in'?'Entre para guardar suas maratonas e usar em qualquer aparelho.':'Salve seu progresso na nuvem e continue de onde parou em qualquer aparelho.'}</Text>
    <T onPress={()=>setMsg({t:'ok',x:'O login com Google chega em breve. Por enquanto use e-mail e senha.'})} style={ac.goo} activeOpacity={0.85}><Text style={{fontSize:18,fontWeight:'900',color:'#4285F4',marginRight:10}}>G</Text><Text style={{color:'#111',fontSize:16,fontWeight:'700'}}>Continuar com Google</Text></T>
    <View style={ac.div}><View style={ac.divL}/><Text style={ac.divT}>OU</Text><View style={ac.divL}/></View>
    <TextInput style={ac.inp} placeholder="E-mail" placeholderTextColor={MU} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" value={em} onChangeText={setEm}/>
    <View><TextInput style={[ac.inp,{paddingRight:84}]} placeholder="Senha (mín. 6 caracteres)" placeholderTextColor={MU} secureTextEntry={!sh} autoCapitalize="none" value={pw} onChangeText={setPw} onSubmitEditing={go}/>
      <T onPress={()=>setSh(!sh)} style={{position:'absolute',right:14,top:12,bottom:0,justifyContent:'center'}}><Text style={{color:MU,fontSize:13,fontWeight:'700'}}>{sh?'Ocultar':'Mostrar'}</Text></T></View>
    {msg?(<View style={[ac.box,err?{backgroundColor:'#2a1214',borderColor:'#7a1d22'}:{backgroundColor:'#10241a',borderColor:'#1d6b3d'}]}><Text style={{color:err?'#ff9a9a':'#7be3a4',fontSize:14,lineHeight:20}}>{msg.x}</Text>{msg.raw?<Text style={{color:MU,fontSize:11,marginTop:6}}>Detalhe técnico: {msg.raw}</Text>:null}</View>):null}
    <T onPress={go} disabled={busy} style={[ac.pri,busy&&{opacity:0.6}]}>{busy?<ActivityIndicator color="#fff"/>:<Text style={ac.priT}>{mode==='in'?'Entrar':'Criar conta'}</Text>}</T>
    <T onPress={()=>{setMode(mode==='in'?'up':'in');setMsg(null);}} style={{alignItems:'center',marginTop:18}}><Text style={{color:MU,fontSize:14}}>{mode==='in'?'Não tem conta? ':'Já tem conta? '}<Text style={{color:'#fff',fontWeight:'800'}}>{mode==='in'?'Criar conta':'Entrar'}</Text></Text></T>
  </View>);
}

// ===== Tela de login =====
const Login=(()=>{
const R='#E62429',BB='BebasNeue_400Regular',W=Dimensions.get('window').width,H=Dimensions.get('window').height;
const PW=W-32,PH=Math.min(H*0.43,PW*1.1),K=Math.min(PW,PH)/300;
const L={stroke:'#f2f2f2',strokeWidth:7,fill:'none',strokeLinecap:'round',strokeLinejoin:'round'};
function Clapper(){
  const a=useRef(new Animated.Value(0)).current;
  useEffect(()=>{Animated.sequence([Animated.delay(2400),Animated.timing(a,{toValue:1,duration:600,useNativeDriver:true}),Animated.delay(250),Animated.timing(a,{toValue:2,duration:130,useNativeDriver:true})]).start();},[]);
  const rot=a.interpolate({inputRange:[0,1,2],outputRange:['-6deg','-24deg','0deg']});
  const box={position:'absolute',width:300*K,height:300*K};
  return (<View style={{width:300*K,height:300*K}}>
    <Svg style={box} viewBox="0 0 300 300"><Circle cx="232" cy="72" r="30" fill={R}/>
      <Path {...L} d="M50 134C110 131 190 136 252 132C255 170 249 215 253 250C190 256 112 248 49 253C52 214 47 170 50 134"/>
      <Path {...L} d="M51 164C120 160 190 167 251 162M78 137L66 160M128 136L112 162M178 137L162 164M228 136L212 163"/>
      <Path {...L} strokeWidth={5} d="M72 194C100 190 130 197 164 192M72 222C90 218 104 225 122 220M188 221C204 214 214 228 232 218"/></Svg>
    <Animated.View style={[box,{transformOrigin:[50*K,130*K,0],transform:[{rotate:rot}]}]}>
      <Svg width={300*K} height={300*K} viewBox="0 0 300 300">
        <Path {...L} d="M50 100C115 97 188 103 251 99C253 110 250 120 252 128C185 131 115 126 50 130C48 120 52 110 50 100M92 101L72 127M142 101L120 128M192 102L170 128M240 101L218 127"/></Svg>
    </Animated.View></View>);
}
const trErr=m=>/already registered/i.test(m)?'Esse e-mail já tem conta. Toque em "Entrar".':/invalid login/i.test(m)?'E-mail ou senha incorretos.':/not confirmed/i.test(m)?'Confirme seu e-mail antes de entrar.':/rate limit|too many/i.test(m)?'Muitas tentativas. Aguarde alguns minutos.':/network|fetch/i.test(m)?'Sem conexão com a internet.':'Não foi possível entrar. '+m;
return function Login({auth,google}){
  const [mode,setMode]=useState('in'),[step,setStep]=useState(0),[em,setEm]=useState(''),[pw,setPw]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const run=fn=>{setBusy(true);setMsg('');fn().then(r=>{if(r==='confirm')setMsg('Conta criada! Confirme pelo link no seu e-mail e depois entre.');}).catch(e=>setMsg(trErr(e.message))).finally(()=>setBusy(false));};
  const next=()=>{if(busy)return;
    if(!/^\S+@\S+\.\S+$/.test(em.trim()))return setMsg('Digite um e-mail válido.');
    if(!step){setStep(1);setMsg('');return;}
    if(pw.length<6)return setMsg('A senha precisa de pelo menos 6 caracteres.');
    run(()=>auth(mode,em.trim(),pw));};
  const pill={flexDirection:'row',alignItems:'center',borderWidth:1.5,borderColor:'#3a3a3a',borderRadius:32,paddingLeft:20,padding:6,marginTop:10};
  const field={flex:1,color:'#fff',fontSize:16,paddingVertical:10};
  const arrow=<T onPress={next} accessibilityLabel="Continuar" style={{width:48,height:48,borderRadius:24,backgroundColor:R,alignItems:'center',justifyContent:'center'}}>{busy?<ActivityIndicator color="#fff"/>:<Text style={{color:'#fff',fontSize:22}}>→</Text>}</T>;
  return (<KeyboardAvoidingView behavior="padding" style={{flex:1,backgroundColor:'#0d0d0d'}}>
    <StatusBar barStyle="light-content" translucent backgroundColor="transparent"/>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:16,paddingTop:(StatusBar.currentHeight||40)+10,paddingBottom:(StatusBar.currentHeight||40)+10}}>
      <Text style={{color:'#fff',fontFamily:BB,fontSize:32,letterSpacing:3}}><Text style={{color:R}}>▮ </Text>MARATONAS</Text>
      <View style={{height:PH,backgroundColor:'#1d1d1d',borderRadius:28,marginTop:14,alignItems:'center',justifyContent:'center'}}><Clapper/></View>
      <Text style={{color:'#fff',fontFamily:BB,fontSize:44,lineHeight:46,marginVertical:18}}>Luz, câmera,{'\n'}maratona.</Text>
      <T onPress={()=>!busy&&run(google)} style={{backgroundColor:'#fff',borderRadius:30,padding:17,alignItems:'center'}}><Text style={{color:'#111',fontWeight:'800',fontSize:16}}>Continuar com o Google</Text></T>
      <Text style={{color:'#888',textAlign:'center',marginTop:12}}>ou</Text>
      <View style={pill}><TextInput style={field} placeholder="Digite seu e-mail" placeholderTextColor="#888" autoCapitalize="none" keyboardType="email-address" value={em} onChangeText={setEm} onSubmitEditing={next}/>{step?null:arrow}</View>
      {step?<View style={pill}><TextInput style={field} placeholder="Senha" placeholderTextColor="#888" secureTextEntry autoFocus value={pw} onChangeText={setPw} onSubmitEditing={next}/>{arrow}</View>:null}
      {msg?<Text style={{color:'#ffb4b4',marginTop:12,textAlign:'center'}}>{msg}</Text>:null}
      <T onPress={()=>{setMode(mode==='in'?'up':'in');setMsg('');}} style={{padding:16,alignItems:'center'}}><Text style={{color:'#bbb'}}>{mode==='in'?'Não tem conta? ':'Criando conta. Já tem uma? '}<Text style={{color:'#fff',fontWeight:'800'}}>{mode==='in'?'Criar conta':'Entrar'}</Text></Text></T>
    </ScrollView></KeyboardAvoidingView>);
}
})();
// ===== Perfil na nuvem =====
const {Header,Edit}=(()=>{
const R='#E62429';
const slug=v=>(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'.').replace(/^\.+|\.+$/g,'').slice(0,16);
async function suggest(name,api){
  const b=slug(name);if(b.length<2)return '';
  const n=Math.floor(Math.random()*900)+100;
  const c=[b,b+'.cine',b+'.maratona',b+'_'+n].filter(x=>x.length>=3&&x!==name.trim().toLowerCase());
  const used=await api('/rest/v1/profiles?select=username&username=in.('+c.map(x=>'"'+x+'"').join(',')+')');
  return c.find(x=>!used.some(u=>u.username===x))||b+n;
}
function Video({uri,sound}){
  const p=useVideoPlayer(uri,x=>{x.loop=true;x.muted=!sound;x.play();});
  return <VideoView player={p} style={{width:'100%',height:'100%'}} contentFit={sound?'contain':'cover'} nativeControls={false} surfaceType="textureView"/>;
}
function Header({p,onEdit,full}){
  const [view,setView]=useState(false),video=p.banner_type==='video';
  return (<View><View style={{height:full?(StatusBar.currentHeight||36)+170:160,marginHorizontal:-16,marginTop:full?-16:0,backgroundColor:p.banner_url?BG:'#3a0b0d'}}>
      {p.banner_url&&!view?(video?<Video key={p.banner_url} uri={p.banner_url}/>:<Image source={{uri:p.banner_url}} style={{width:'100%',height:'100%'}}/>):null}
      <LinearGradient pointerEvents="none" colors={['#08080855','#08080800','#080808aa',BG]} locations={[0,0.35,0.75,1]} style={StyleSheet.absoluteFill}/>
      {p.banner_url?<T onPress={()=>setView(true)} accessibilityLabel="Ver banner" style={[StyleSheet.absoluteFill,{zIndex:2,elevation:2}]}/>:null}</View>
    {view?<Modal visible animationType="fade" statusBarTranslucent onRequestClose={()=>setView(false)}><View style={{flex:1,backgroundColor:'#000'}}>
      {video?<Video uri={p.banner_url} sound/>:<Image source={{uri:p.banner_url}} resizeMode="contain" style={{width:'100%',height:'100%'}}/>}
      <T onPress={()=>setView(false)} accessibilityLabel="Fechar" style={{position:'absolute',top:(StatusBar.currentHeight||36)+6,left:10,padding:12}}><Text style={{color:'#fff',fontSize:24}}>✕</Text></T>
      {onEdit?<T onPress={()=>{setView(false);onEdit();}} style={{position:'absolute',bottom:40,left:16,right:16,backgroundColor:R,borderRadius:28,padding:15,alignItems:'center'}}><Text style={{color:'#fff',fontWeight:'800'}}>Alterar</Text></T>:null}
    </View></Modal>:null}
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-end',marginTop:-48,paddingHorizontal:0}}>
      <View style={{width:88,height:88,borderRadius:44,borderWidth:4,borderColor:'#080808',backgroundColor:R,overflow:'hidden',alignItems:'center',justifyContent:'center'}}>{p.avatar_url?<Image source={{uri:p.avatar_url}} style={{width:'100%',height:'100%'}}/>:<Text style={{color:'#fff',fontSize:32}}>{(p.name||'?')[0].toUpperCase()}</Text>}</View>
      {onEdit?<T onPress={onEdit} style={{borderWidth:1,borderColor:'#555',borderRadius:22,paddingHorizontal:16,paddingVertical:9}}><Text style={{color:'#fff',fontWeight:'700'}}>Editar perfil</Text></T>:null}</View>
    <Text style={{color:'#fff',fontSize:24,fontWeight:'800',marginTop:8}}>{p.name}</Text><Text style={{color:'#999'}}>@{p.username}</Text>
    {p.bio?<Text style={{color:'#ddd',marginTop:8,lineHeight:20}}>{p.bio}</Text>:null}</View>);
}
function Edit({p,api,upload,onDone,onCancel}){
  const [f,setF]=useState({name:'',username:'',bio:'',avatar_url:null,banner_url:null,banner_type:null,...p});
  const [tip,setTip]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const set=x=>setF(o=>({...o,...x}));
  useEffect(()=>{let on=true;const t=setTimeout(()=>suggest(f.name,api).then(v=>on&&setTip(v)).catch(()=>{}),500);return()=>{on=false;clearTimeout(t);};},[f.name]);
  const pick=async(kind,video)=>{
    const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:video?['videos']:['images'],allowsEditing:kind==='avatar',aspect:[1,1],quality:0.6});
    if(r.canceled)return;const a=r.assets[0];
    if(video&&(!a.duration||a.duration>(Platform.OS==='web'?20:20000)))return setMsg('O vídeo do banner precisa ter no máximo 20 segundos.');
    if(a.fileSize>50e6)return setMsg('Arquivo maior que 50 MB.');
    setBusy(true);setMsg('');
    try{const url=await upload(a,kind,video);set(kind==='avatar'?{avatar_url:url}:{banner_url:url,banner_type:video?'video':'image'});}catch(e){setMsg(e.message);}
    setBusy(false);};
  const save=async()=>{
    const name=f.name.trim(),username=(f.username||tip).toLowerCase();
    if(!name)return setMsg('Digite seu nome.');
    if(!/^[a-z0-9_.]{3,20}$/.test(username))return setMsg('O @ usa de 3 a 20 letras, números, ponto ou _.');
    if(username===name.toLowerCase())return setMsg('O @ precisa ser diferente do nome.');
    setBusy(true);setMsg('');
    try{await onDone({name,username,bio:f.bio.trim(),avatar_url:f.avatar_url,banner_url:f.banner_url,banner_type:f.banner_type});}
    catch(e){setMsg(/duplicate|unique/i.test(e.message)?'Esse @ já está em uso.':e.message);setBusy(false);}};
  const inp={backgroundColor:'#161616',color:'#fff',borderRadius:14,padding:14,marginTop:10,borderWidth:1,borderColor:'#2a2a2a'};
  const Btn=(t,fn)=><T key={t} onPress={()=>!busy&&fn()} style={{borderWidth:1,borderColor:'#444',borderRadius:20,paddingHorizontal:14,paddingVertical:8,marginRight:8,marginTop:8}}><Text style={{color:'#ddd'}}>{t}</Text></T>;
  return (<ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingTop:p?16:(StatusBar.currentHeight||40)+16,paddingBottom:120}}>
    <Header p={{...f,username:f.username||tip}}/>
    <View style={{flexDirection:'row',flexWrap:'wrap',marginTop:8}}>{Btn('Trocar foto',()=>pick('avatar'))}{Btn('Banner com foto',()=>pick('banner'))}{Btn('Banner animado (20s)',()=>pick('banner',true))}</View>
    <TextInput style={inp} placeholder="Seu nome" placeholderTextColor="#888" maxLength={40} value={f.name} onChangeText={name=>set({name})}/>
    <TextInput style={inp} placeholder="@usuario" placeholderTextColor="#888" autoCapitalize="none" maxLength={20} value={f.username} onChangeText={v=>set({username:v.replace('@','').toLowerCase()})}/>
    {tip&&tip!==f.username?<T onPress={()=>set({username:tip})}><Text style={{color:'#7be3a4',marginTop:8}}>Disponível: @{tip} (toque para usar)</Text></T>:null}
    <TextInput style={[inp,{height:90,textAlignVertical:'top'}]} multiline maxLength={160} placeholder="Bio" placeholderTextColor="#888" value={f.bio} onChangeText={bio=>set({bio})}/>
    {msg?<Text style={{color:'#ffb4b4',marginTop:10}}>{msg}</Text>:null}
    <T onPress={()=>!busy&&save()} style={{backgroundColor:R,borderRadius:28,padding:16,alignItems:'center',marginTop:16}}>{busy?<ActivityIndicator color="#fff"/>:<Text style={{color:'#fff',fontWeight:'800'}}>Salvar perfil</Text>}</T>
    {onCancel?<T onPress={onCancel} style={{padding:14,alignItems:'center'}}><Text style={{color:'#999'}}>Cancelar</Text></T>:null}
  </ScrollView>);
}
return {Header,Edit};
})();

// ===== Social: busca, amigos, grupos e comunidades =====
const Btn=({t,f,on})=><T onPress={f} style={[s.chip,on&&{backgroundColor:R,borderColor:R}]}><Text style={{color:'#fff',fontWeight:'700'}}>{t}</Text></T>;
const UserRow=({p,f,children})=>(<View style={s.card}><T onPress={f} style={{flex:1,flexDirection:'row',alignItems:'center'}}>
  <View style={[s.avatar,{width:44,height:44}]}>{p.avatar_url?<Image source={{uri:p.avatar_url}} style={StyleSheet.absoluteFill}/>:<Text style={{color:'#fff'}}>{(p.name||'?')[0]}</Text>}</View>
  <View style={{marginLeft:12,flex:1}}><Text style={s.pt}>{p.name}</Text><Text style={s.ps}>@{p.username}</Text></View></T>{children}</View>);
const invite=(q,txt)=>Share.share({message:txt+'\n'+Linking2.createURL('invite',{queryParams:q})});
const shelfOf=items=>Object.values(items).filter(i=>i.st||i.fav).slice(-300).map(i=>({id:i.id,src:i.src,rid:i.rid,type:i.type,title:i.title,poster:i.poster,st:i.st,fav:i.fav}));
const TILES=[['Filmes',i=>i.type==='movie'&&i.st==='done'],['Séries',i=>i.type==='tv'&&i.st==='done'],['Animes',i=>i.type==='anime'&&i.st==='done'],['Favoritos',i=>i.fav],['Na lista',i=>i.st&&i.st!=='drop'],['Abandonados',i=>i.st==='drop']];
function Tiles({list,S}){
  return <View style={s.grid}>{TILES.map(([n,fn])=>{const l=list?list.filter(fn):null;return <T key={n} style={s.stat} onPress={()=>S.show({t:'hist',title:n,list:l})}><Text style={s.big}>{l?l.length:'—'}</Text><Text style={s.ps}>{n} ›</Text></T>;})}</View>;
}
function Search({S}){
  const [tab,setTab]=useState('p'),[q,setQ]=useState(''),[res,setRes]=useState([]),[fr,setFr]=useState([]),[name,setName]=useState(''),[msg,setMsg]=useState(''),[n,setN]=useState(0);
  const me=S.me.id,fail=e=>setMsg(e.message);
  useEffect(()=>{S.api('/rest/v1/friendships?select=a,b,status,pa:profiles!friendships_a_fkey(*),pb:profiles!friendships_b_fkey(*)').then(setFr).catch(fail);},[n]);
  useEffect(()=>{let on=true;const t=setTimeout(()=>{const x=encodeURIComponent('*'+q.replace(/[,()*%"\\]/g,'')+'*');
    if(tab==='p'&&q.length<2)return setRes([]);
    const path=tab==='p'?'/rest/v1/profiles?or=(username.ilike.'+x+',name.ilike.'+x+')&id=neq.'+me+'&limit=20':'/rest/v1/groups?kind=eq.'+(tab==='c'?'community':'group')+'&name=ilike.'+x+'&limit=30';
    S.api(path).then(r=>on&&setRes(r)).catch(fail);},350);return()=>{on=false;clearTimeout(t);};},[q,tab,n]);
  const create=()=>{if(!name.trim())return;S.api('/rest/v1/rpc/create_group',{method:'POST',body:{p_name:name.trim(),p_kind:tab==='c'?'community':'group'}}).then(()=>{setName('');setN(n+1);}).catch(fail);};
  const answer=(f,ok)=>S.api('/rest/v1/friendships?a=eq.'+f.a+'&b=eq.'+f.b,ok?{method:'PATCH',body:{status:'accepted'}}:{method:'DELETE'}).then(()=>setN(n+1)).catch(fail);
  const user=p=>S.show({t:'user',p});
  return (<View>
    <TextInput style={s.input} placeholder="Buscar usuários, grupos e comunidades" placeholderTextColor={MU} autoCapitalize="none" value={q} onChangeText={setQ}/>
    <View style={{flexDirection:'row'}}>{[['p','Pessoas'],['c','Comunidades'],['g','Meus grupos']].map(a=><Btn key={a[0]} t={a[1]} on={tab===a[0]} f={()=>{setRes([]);setTab(a[0]);}}/>)}</View>
    {msg?<Text style={s.err}>{msg}</Text>:null}
    {tab==='p'?<View>
      {fr.filter(f=>f.status==='pending'&&f.b===me).map(f=><UserRow key={f.a} p={f.pa} f={()=>user(f.pa)}><Btn t="Aceitar" on f={()=>answer(f,true)}/><Btn t="✕" f={()=>answer(f,false)}/></UserRow>)}
      {res.map(p=><UserRow key={p.id} p={p} f={()=>user(p)}/>)}
      {q.length<2?<View><H2>Amigos</H2>{fr.filter(f=>f.status==='accepted').map(f=>{const p=f.a===me?f.pb:f.pa;return <UserRow key={p.id} p={p} f={()=>user(p)}/>;})}<Btn t="Enviar meu link de amizade" f={()=>invite({u:S.me.username},'Me adiciona no Maratonas: @'+S.me.username)}/></View>:null}
    </View>:<View>
      <View style={{flexDirection:'row',alignItems:'center'}}><TextInput style={[s.input,{flex:1,marginRight:8}]} placeholder={tab==='c'?'Nova comunidade':'Novo grupo de amigos'} placeholderTextColor={MU} maxLength={40} value={name} onChangeText={setName}/><Btn t="Criar" on f={create}/></View>
      {res.map(g=><T key={g.id} style={s.card} onPress={()=>S.show({t:'group',g})}><Text style={{fontSize:24,marginRight:12}}>{g.kind==='community'?'🌐':'👥'}</Text><Text style={s.pt}>{g.name}</Text></T>)}
    </View>}
  </View>);
}
function User({p,S}){
  const [list,setList]=useState(null),[fr,setFr]=useState(undefined),me=S.me.id;
  const q='/rest/v1/friendships?or=(and(a.eq.'+me+',b.eq.'+p.id+'),and(a.eq.'+p.id+',b.eq.'+me+'))';
  const load=()=>S.api(q).then(r=>setFr(r[0]||null)).catch(()=>{});
  useEffect(()=>{load();if(p.show_history)S.api('/rest/v1/shelf?user_id=eq.'+p.id).then(r=>setList(r[0]?r[0].items:[])).catch(()=>{});},[]);
  const act=(path,o)=>S.api(path,o).then(load).catch(()=>{});
  return (<View><Header p={p}/><View style={{flexDirection:'row',marginVertical:8}}>
    {p.id===me||fr===undefined?null:!fr?<Btn t="Pedir amizade" on f={()=>act('/rest/v1/friendships',{method:'POST',body:{a:me,b:p.id}})}/>:fr.status==='pending'&&fr.b===me?<Btn t="Aceitar pedido" on f={()=>act(q,{method:'PATCH',body:{status:'accepted'}})}/>:<Btn t={fr.status==='accepted'?'Desfazer amizade':'Cancelar pedido'} f={()=>act(q,{method:'DELETE'})}/>}</View>
    {!p.show_history?<Text style={s.err}>Histórico indisponível</Text>:<Tiles list={list} S={S}/>}</View>);
}
function Group({g,S}){
  const [m,setM]=useState([]),[msg,setMsg]=useState('');
  const fail=e=>setMsg(e.message);
  const load=()=>S.api('/rest/v1/members?group_id=eq.'+g.id+'&select=profiles(*)').then(r=>setM(r.map(x=>x.profiles))).catch(fail);
  useEffect(()=>{load();},[]);
  const inside=m.some(p=>p.id===S.me.id);
  return (<View><Text style={s.big}>{g.name}</Text><Text style={s.ps}>{g.kind==='community'?'Comunidade aberta':'Grupo de amigos'} · {m.length} membros</Text>
    <View style={{flexDirection:'row'}}>{inside?<Btn t="Sair" f={()=>S.api('/rest/v1/members?group_id=eq.'+g.id+'&user_id=eq.'+S.me.id,{method:'DELETE'}).then(S.back).catch(fail)}/>:<Btn t="Entrar" on f={()=>S.api('/rest/v1/rpc/join_group',{method:'POST',body:{p_id:g.id}}).then(load).catch(fail)}/>}<Btn t="Convidar por link" f={()=>invite({g:g.id},'Entre em "'+g.name+'" no Maratonas')}/></View>
    {msg?<Text style={s.err}>{msg}</Text>:null}{m.map(p=><UserRow key={p.id} p={p} f={()=>S.show({t:'user',p})}/>)}</View>);
}
function Achievements({S}){
  const st=calc(S.items,S.tl);
  return <View><Text style={s.big}>CONQUISTAS</Text>{ACH.map(a=>{const v=a.v(st),ok=v>=a.g;return (<View key={a.n} style={[s.card,{opacity:ok?1:0.55},ok&&{borderColor:'#E6242999'}]}><Text style={{fontSize:28}}>{ok?a.i:'🔒'}</Text>
    <View style={{flex:1,marginLeft:12}}><Text style={s.pt}>{a.n}</Text><Text style={s.ps}>{a.d} · {Math.min(v,a.g)}/{a.g}</Text><PBar p={v/a.g}/></View></View>);})}</View>;
}
function Overlay({v,S}){
  return (<Modal visible animationType="slide" onRequestClose={S.back}><ScrollView style={{backgroundColor:BG}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingTop:(StatusBar.currentHeight||36)+8,paddingBottom:60}}>
    <T onPress={S.back} style={{paddingVertical:10}}><Text style={{color:'#fff',fontSize:17}}>‹ Voltar</Text></T>
    {v.t==='search'?<Search S={S}/>:v.t==='user'?<User key={v.p.id} p={v.p} S={S}/>:v.t==='group'?<Group key={v.g.id} g={v.g} S={S}/>:v.t==='ach'?<Achievements S={S}/>:
      <View><Text style={s.big}>{v.title}</Text>{!v.list?<Text style={s.err}>Histórico indisponível</Text>:<View style={{flexDirection:'row',flexWrap:'wrap'}}>{v.list.map(i=><Poster key={i.id} it={i} w={GW} S={S}/>)}{v.list.length?null:<Text style={s.err}>Nada aqui ainda.</Text>}</View>}</View>}
  </ScrollView></Modal>);
}

// ===== Perfil =====
function Profile({S}){
  const sy=useRef(new Animated.Value(0)).current,[ed,setEd]=useState(false),[tab,setTab]=useState('r'),st=calc(S.items,S.tl),p=S.profile;
  const now=new Date(),months=[];for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);months.push({l:(d.getMonth()+1)+'/'+String(d.getFullYear()).slice(2),y:d.getFullYear(),m:d.getMonth()});}
  const inM=(i,x)=>{const d=new Date(i.doneAt||0);return d.getFullYear()===x.y&&d.getMonth()===x.m;};
  const byYear=arr=>{const y={};arr.forEach(i=>{const k=new Date(i.doneAt||Date.now()).getFullYear();y[k]=(y[k]||0)+1;});return Object.keys(y).map(k=>({l:k,v:y[k]}));};
  let cum=0;const evo=months.map(x=>{cum+=st.D.filter(i=>inM(i,x)).length;return {l:x.l,v:cum};});
  if(ed)return <Edit p={S.me} api={S.api} upload={S.upload} onCancel={()=>setEd(false)} onDone={v=>S.saveMe(v).then(()=>setEd(false))}/>;
  return (<View style={{flex:1}}><Animated.ScrollView scrollEventThrottle={16} onScroll={Animated.event([{nativeEvent:{contentOffset:{y:sy}}}],{useNativeDriver:true})} contentContainerStyle={{padding:16,paddingBottom:110}}>
    {S.me?<Header full p={S.me} onEdit={()=>setEd(true)}/>:null}
    <H2>Progresso geral: {Math.round(st.overall*100)}%</H2><PBar p={st.overall} h={8}/>
    <View style={{flexDirection:'row',marginVertical:8}}><Chip t="Resumo" on={tab==='r'} f={()=>setTab('r')}/><Chip t="Estatísticas" on={tab==='e'} f={()=>setTab('e')}/><Chip t="Configurações" on={tab==='c'} f={()=>setTab('c')}/></View>
    {tab==='r'?(<View>
      <Tiles list={Object.values(S.items)} S={S}/>
      <Btn t="Amigos, grupos e comunidades" on f={S.goSearch}/>
      <Row title="Favoritos" items={Object.values(S.items).filter(i=>i.fav)} S={S}/>
      <Text style={s.attr}>Este produto usa a API do TMDB, mas não é endossado ou certificado pelo TMDB. Animes: AniList.</Text>
      <T onPress={()=>Linking.openURL('https://icons8.com')}><Text style={s.attr}>Ícones por Icons8 (icons8.com)</Text></T></View>):null}
    {tab==='e'?(<View>
      <View style={s.grid}>{[['Episódios',st.eps],['Horas',st.hours],['Filmes',st.mv.length],['Séries concluídas',st.tv.length],['Animes concluídos',st.an.length],['Favoritos',st.fav]].map(a=><View key={a[0]} style={s.stat}><Text style={s.big}>{a[1]}</Text><Text style={s.ps}>{a[0]}</Text></View>)}</View>
      <Sec t="Filmes por mês"/><Bars d={months.map(x=>({l:x.l,v:st.mv.filter(i=>inM(i,x)).length}))}/>
      <Sec t="Séries por ano"/>{st.tv.length?<Bars d={byYear(st.tv)}/>:<Text style={s.ps}>Sem dados ainda.</Text>}
      <Sec t="Animes por ano"/>{st.an.length?<Bars d={byYear(st.an)}/>:<Text style={s.ps}>Sem dados ainda.</Text>}
      <Sec t="Evolução (concluídos)"/><Bars d={evo}/>
      <Sec t="Gêneros mais assistidos"/>{st.genres.length?st.genres.map(g=><View key={g.l} style={{marginBottom:6}}><Text style={s.ps}>{g.l} ({g.v})</Text><PBar p={g.v/st.genres[0].v}/></View>):<Text style={s.ps}>Sem dados ainda.</Text>}
    </View>):null}
    {tab==='c'&&S.me?<View>
      <T style={s.card} onPress={S.toggleHist}><View style={{flex:1}}><Text style={s.pt}>Mostrar meu histórico</Text><Text style={s.ps}>Outras pessoas veem o que você assistiu e favoritou.</Text></View><Text style={{color:S.me.show_history?'#2ecc71':MU,fontWeight:'800'}}>{S.me.show_history?'Ativado':'Desativado'}</Text></T>
      <View style={s.card}><View style={{flex:1}}><Text style={s.pt}>Backup na sua conta</Text><Text style={s.ps}>{S.syn||'Salvo automaticamente.'}</Text></View><Btn t="Salvar agora" f={S.syncNow}/></View>
      <Btn t="Sair da conta" f={S.logout}/></View>:null}
  </Animated.ScrollView><TopBar title="Perfil" S={S} bg={sy.interpolate({inputRange:[60,160],outputRange:[0,1],extrapolate:'clamp'})}/></View>);
}

// ===== App =====
const EMPTY={tl:{},ck:{},rid:{},items:{},folders:[{id:'f1',name:'Minha lista',ids:[]}],profile:{name:'Maratonista',created:Date.now()}};
export default function App(){
  const [tab,setTab]=useState(0),[store,setStore]=useState(EMPTY),[ready,setReady]=useState(false),[stack,setStack]=useState([]);
  const [ask,setAsk]=useState(null),[pk,setPk]=useState(null),[txt,setTxt]=useState('');
  const [fontsOk]=useFonts({BebasNeue_400Regular}),[auto,setAuto]=useState({});
  const [ovs,setOvs]=useState([]),[me,setMe]=useState(undefined),[meErr,setMeErr]=useState(''),[splash,setSplash]=useState(true),[tlk,setTlk]=useState(null),[toast,setToast]=useState(null),[sess,setSess]=useState(null),[syn,setSyn]=useState('');
  const tv=useRef(new Animated.Value(0)).current,fromSync=useRef(false),upAt=useRef(0),skipAuto=useRef(false),sess0=useRef(null),storeRef=useRef(null);
  storeRef.current=store;
  const setSession=x=>{sess0.current=x;setSess(x);if(x)AsyncStorage.setItem('maratonas_sess',JSON.stringify(x)).catch(()=>{});else AsyncStorage.removeItem('maratonas_sess').catch(()=>{});};
  useEffect(()=>{Promise.all(['maratonas_v1','maratonas_cache','maratonas_sess','maratonas_upd'].map(k=>AsyncStorage.getItem(k))).then(r=>{
    fromSync.current=true;
    if(r[0])try{setStore({...EMPTY,...JSON.parse(r[0])});}catch(e){}
    if(r[1])try{JSON.parse(r[1]).forEach(a=>cache.set(a[0],a[1]));}catch(e){}
    if(r[2])try{setSession(JSON.parse(r[2]));}catch(e){}
    upAt.current=+r[3]||0;}).catch(()=>{}).then(()=>setReady(true));},[]);
  useEffect(()=>{if(!ready)return;
    if(fromSync.current)fromSync.current=false;else{upAt.current=Date.now();AsyncStorage.setItem('maratonas_upd',String(upAt.current)).catch(()=>{});}
    const t=setTimeout(()=>AsyncStorage.setItem('maratonas_v1',JSON.stringify(store)).catch(()=>{}),300);return()=>clearTimeout(t);},[store,ready]);
  useEffect(()=>{if(!ready||!sess)return;if(skipAuto.current){skipAuto.current=false;return;}const t=setTimeout(syncNow,8000);return()=>clearTimeout(t);},[store,sess,ready]);
  useEffect(()=>{if(ready&&sess0.current)syncNow();},[ready]);
  useEffect(()=>{if(!ready)return;const st=calc(store.items,store.tl),un=ACH.filter(a=>a.v(st)>=a.g).map(a=>a.n);
    if(store.ach===undefined){setStore(x=>({...x,ach:un}));return;}
    const nw=ACH.filter(a=>un.indexOf(a.n)>=0&&store.ach.indexOf(a.n)<0);
    if(nw.length){setStore(x=>({...x,ach:un}));setToast(nw[0]);tv.setValue(0);
      Animated.sequence([Animated.spring(tv,{toValue:1,useNativeDriver:true}),Animated.delay(2500),Animated.timing(tv,{toValue:0,duration:300,useNativeDriver:true})]).start(()=>setToast(null));}
  },[store.items,store.tl,ready]);
  useEffect(()=>{if(!ready)return;['marvel','dc'].forEach(k=>autoList(k,storeRef.current.rid).then(a=>setAuto(x=>({...x,[k]:a}))).catch(()=>{}));},[ready]);
  const upd=(m,patch)=>setStore(x=>{const meta={};['id','src','rid','type','title','orig','year','poster','back','score','gids','genres','rt','tot'].forEach(k=>{if(m[k]!=null)meta[k]=m[k];});
    const old=x.items[m.id]||{added:Date.now()},n={...old,...meta,...patch};if(patch.st==='done'&&!old.doneAt)n.doneAt=Date.now();
    return {...x,items:{...x.items,[m.id]:n}};});
  const setW=(m,w)=>{const c=Object.keys(w).length,tot=m.seasons?m.seasons.reduce((a,se)=>a+se.episode_count,0):(m.tot||0);upd(m,{w,...(c>0&&tot&&c>=tot?{st:'done'}:c>0?{st:((store.items[m.id]||{}).st==='done'?'watching':(store.items[m.id]||{}).st)||'watching'}:{})});};
  const setEp=(m,ep)=>upd(m,{ep,st:ep>=(m.tot||1e9)?'done':ep>0?'watching':(store.items[m.id]||{}).st});
  const setSt=(m,st)=>{if(st==='done'&&m.type==='tv'&&m.seasons){const w={};m.seasons.forEach(se=>{for(let i=1;i<=se.episode_count;i++)w[se.season_number+'-'+i]=1;});upd(m,{st,w});}
    else if(st==='done'&&m.type==='anime'&&m.tot)upd(m,{st,ep:m.tot});else upd(m,{st});};
  const fl=fn=>setStore(x=>({...x,folders:fn(x.folders)}));
  const auth=async(mode,email,pw)=>{
    if(!SB_URL)throw new Error('Supabase não configurado');
    const j=await sb(mode==='up'?'/auth/v1/signup':'/auth/v1/token?grant_type=password',{method:'POST',body:{email,password:pw}});
    if(!j.access_token)return 'confirm';
    setSession({at:j.access_token,rt:j.refresh_token,uid:j.user.id,email:j.user.email});syncNow();return 'ok';};
  const call=async fn=>{try{return await fn(sess0.current.at);}catch(e){
    if(!/JWT|expired|401/i.test(e.message))throw e;
    const j=await sb('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:sess0.current.rt}});
    setSession({...sess0.current,at:j.access_token,rt:j.refresh_token});return fn(j.access_token);}};
  const syncNow=async()=>{
    if(!sess0.current)return;setSyn('Sincronizando...');
    try{
      const rows=await call(tk=>sb('/rest/v1/user_data?select=data,updated_at',{token:tk}));
      const rm=rows&&rows[0]?Date.parse(rows[0].updated_at):0;
      const uid=sess0.current.uid,owner=await AsyncStorage.getItem('maratonas_owner');
      if(owner!==uid){
        const loc=owner?EMPTY:storeRef.current,d=rows&&rows[0]?rows[0].data:{};
        const fs=new Map(loc.folders.map(f=>[f.id,f]));(d.folders||[]).forEach(f=>fs.set(f.id,{...f,ids:[...new Set([...((fs.get(f.id)||{}).ids||[]),...f.ids])]}));
        const m={...loc,...d,items:{...loc.items,...d.items},ck:{...loc.ck,...d.ck},folders:[...fs.values()]};
        storeRef.current=m;setStore(m);await AsyncStorage.setItem('maratonas_owner',uid);
        if(rows&&rows[0]){upAt.current=rm;skipAuto.current=true;fromSync.current=true;setSyn('Dados baixados da nuvem ✓');return;}
        upAt.current=Date.now();
      }
      if(rm>upAt.current+1000){skipAuto.current=true;fromSync.current=true;upAt.current=rm;setStore({...EMPTY,...rows[0].data});AsyncStorage.setItem('maratonas_upd',String(rm)).catch(()=>{});setSyn('Dados baixados da nuvem ✓');}
      else{const now=Date.now();
        await call(tk=>sb('/rest/v1/user_data?on_conflict=user_id',{method:'POST',token:tk,headers:{Prefer:'resolution=merge-duplicates'},body:{user_id:sess0.current.uid,data:storeRef.current,updated_at:new Date(now).toISOString()}}));
        upAt.current=now;AsyncStorage.setItem('maratonas_upd',String(now)).catch(()=>{});setSyn('Sincronizado ✓ '+new Date().toLocaleTimeString('pt-BR'));}
    }catch(e){setSyn('Sem sincronização agora ('+e.message+'). Seus dados continuam salvos no aparelho.');}};
  const logout=()=>{setOvs([]);setSession(null);setSyn('');setMe(undefined);setTab(0);};
  const api=(path,o)=>call(tk=>sb(path,{...o,token:tk}));
  const loadMe=async()=>{
    const uid=sess0.current.uid,key='maratonas_me_'+uid;setMeErr('');
    const c=await AsyncStorage.getItem(key);if(c)setMe(JSON.parse(c));
    try{const r=await api('/rest/v1/profiles?id=eq.'+uid);setMe(r[0]||null);if(r[0])AsyncStorage.setItem(key,JSON.stringify(r[0]));}
    catch(e){if(!c)setMeErr(e.message);}};
  useEffect(()=>{if(ready&&sess)loadMe();},[ready,sess&&sess.uid]);
  const saveMe=async v=>{
    const r=await api('/rest/v1/profiles?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:{id:sess0.current.uid,...v}});
    setMe(r[0]);AsyncStorage.setItem('maratonas_me_'+r[0].id,JSON.stringify(r[0]));};
  const upload=async(a,kind,video)=>{
    const tk=await call(t=>sb('/auth/v1/user',{token:t}).then(()=>t));
    const type=a.mimeType||(video?'video/mp4':'image/jpeg');
    const path=sess0.current.uid+'/'+kind+'-'+Date.now()+'.'+type.split('/')[1];
    const form=new FormData();form.append('file',a.file||{uri:a.uri,name:'f',type});
    await new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('POST',SB_URL+'/storage/v1/object/media/'+path);x.setRequestHeader('apikey',SB_KEY);x.setRequestHeader('Authorization','Bearer '+tk);
      x.onload=()=>x.status<300?ok():no(new Error('Falha no envio ('+x.status+')'));x.onerror=()=>no(new Error('Sem conexão.'));x.send(form);});
    return SB_URL+'/storage/v1/object/public/media/'+path;};
  const toggleHist=async()=>{try{const r=await api('/rest/v1/profiles?id=eq.'+me.id,{method:'PATCH',headers:{Prefer:'return=representation'},body:{show_history:!me.show_history}});
    setMe(r[0]);AsyncStorage.setItem('maratonas_me_'+r[0].id,JSON.stringify(r[0]));}catch(e){setSyn(e.message);}};
  useEffect(()=>{if(!ready||!sess||!me)return;const t=setTimeout(()=>{(me.show_history
    ?api('/rest/v1/shelf?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{user_id:me.id,items:shelfOf(store.items)}})
    :api('/rest/v1/shelf?user_id=eq.'+me.id,{method:'DELETE'})).catch(()=>{});},2000);return()=>clearTimeout(t);},[store.items,me&&me.show_history]);
  const link=Linking2.useURL();
  useEffect(()=>{if(!link||!me)return;const q=Linking2.parse(link).queryParams||{};
    const path=q.u?'/rest/v1/profiles?username=eq.'+encodeURIComponent(q.u):q.g?'/rest/v1/rpc/group_info?p_id='+encodeURIComponent(q.g):null;
    if(path)api(path).then(r=>r[0]&&setOvs([q.u?{t:'user',p:r[0]}:{t:'group',g:r[0]}])).catch(()=>{});},[link,me&&me.id]);
  const google=async()=>{
    const back=Linking2.createURL('auth');
    const r=await WebBrowser.openAuthSessionAsync(SB_URL+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(back),back);
    if(r.type!=='success')return;
    const q=new URLSearchParams(r.url.split('#')[1]||''),at=q.get('access_token');
    if(!at)throw new Error('O Google não devolveu o login. Confira a configuração no Supabase.');
    const u=await sb('/auth/v1/user',{token:at});
    setSession({at,rt:q.get('refresh_token'),uid:u.id,email:u.email});syncNow();};
  const S={me,api,upload,saveMe,auto,ck:store.ck||{},rid:store.rid||{},
    tickList:(key,on,it)=>{setStore(x=>{const c={...(x.ck||{})};if(on)c[key]=1;else delete c[key];return {...x,ck:c};});if(it)setSt(it,on?'done':null);},
    saveRid:(key,id)=>setStore(x=>(x.rid&&x.rid[key]===id)?x:{...x,rid:{...(x.rid||{}),[key]:id}}),
    goSearch:()=>setOvs([{t:'search'}]),goBell:()=>setOvs([{t:'ach'}]),show:v=>setOvs(o=>o.concat([v])),back:()=>setOvs(o=>o.slice(0,-1)),toggleHist,tl:store.tl,tlOpen:k=>setTlk(k),sess,syn,sbOn:!!SB_URL,auth,syncNow,logout,
    ordF:(fid,id,d)=>fl(f=>f.map(x=>{if(x.id!==fid)return x;const a=x.ids.slice(),i=a.indexOf(id),j=i+d;if(i<0||j<0||j>=a.length)return x;const z=a[i];a[i]=a[j];a[j]=z;return {...x,ids:a};})),
    sortF:fid=>setStore(x=>({...x,folders:x.folders.map(f=>f.id!==fid?f:{...f,ids:f.ids.slice().sort((a,b)=>String((x.items[a]||{}).year||'').localeCompare(String((x.items[b]||{}).year||'')))})})),
    saveTL:(k,ids)=>setStore(x=>(x.tl&&JSON.stringify(x.tl[k])===JSON.stringify(ids))?x:{...x,tl:{...x.tl,[k]:ids}}),
    items:store.items,folders:store.folders,profile:store.profile,upd,setW,setEp,setSt,
    open:it=>setStack(s0=>s0.concat([it])),ask:a=>{setTxt(a.init||'');setAsk(a);},pick:cb=>setPk({cb}),
    addF:name=>name&&fl(f=>f.concat([{id:'f'+Date.now(),name,ids:[]}])),setF:(id,p)=>fl(f=>f.map(x=>x.id===id?{...x,...p}:x)),delF:id=>fl(f=>f.filter(x=>x.id!==id)),
    inF:(fid,m,on)=>{if(on)upd(m,{});fl(f=>f.map(x=>x.id!==fid?x:{...x,ids:on?(x.ids.indexOf(m.id)<0?x.ids.concat([m.id]):x.ids):x.ids.filter(i=>i!==m.id)}));},
    moveF:(from,to,m)=>fl(f=>f.map(x=>x.id===from?{...x,ids:x.ids.filter(i=>i!==m.id)}:x.id===to?{...x,ids:x.ids.indexOf(m.id)<0?x.ids.concat([m.id]):x.ids}:x)),
    setP:p=>setStore(x=>({...x,profile:{...x.profile,...p}})),dump:()=>store,
    load:v=>{try{const j=JSON.parse(v);if(!j.items)throw new Error();setStore({...EMPTY,...j});}catch(e){setAsk({title:'JSON inválido. Verifique o backup.',init:'',onOk:()=>{}});}}};
  const nav=[['Início','home'],['Explorar','search'],['Lista','list'],['Favoritos','like'],['Perfil','user']];
  if(!ready||!fontsOk)return <View style={{flex:1,backgroundColor:BG,justifyContent:'center'}}><ActivityIndicator color={R} size="large"/></View>;
  const open=splash?<Splash onEnd={()=>setSplash(false)}/>:null;
  if(!sess)return <View style={{flex:1}}>{splash?null:<Login auth={auth} google={google}/>}{open}</View>;
  if(!me)return (<View style={{flex:1,backgroundColor:BG}}>{me===null?<Edit api={api} upload={upload} onDone={saveMe}/>:
    <View style={{flex:1,justifyContent:'center',padding:24}}>{meErr?<View><Text style={s.err}>Não foi possível carregar o perfil: {meErr}</Text><Chip t="Tentar de novo" on f={loadMe}/><Chip t="Sair" f={logout}/></View>:<ActivityIndicator color={R}/>}</View>}{open}</View>);
  return (<View style={{flex:1,backgroundColor:BG,paddingTop:0}}>
    <StatusBar barStyle="light-content" translucent backgroundColor="transparent"/>
    {tab===0||tab===4?null:<TopBar title={nav[tab][0]} S={S}/>}
    <Fade key={tab}>{[<Home S={S}/>,<Explore S={S}/>,<MyList S={S}/>,<Favs S={S}/>,<Profile S={S}/>][tab]}</Fade>
    <View style={s.nav}>{nav.map((n,i)=><NavBtn key={n[0]} n={n} on={tab===i} f={()=>setTab(i)}/>)}</View>
    {ovs.length?<Overlay v={ovs[ovs.length-1]} S={S}/>:null}
    {tlk?<Timeline k={tlk} S={S} onClose={()=>setTlk(null)}/>:null}
    {stack.length?<Detail key={stack[stack.length-1].id+stack.length} it={stack[stack.length-1]} S={S} onClose={()=>setStack(s0=>s0.slice(0,-1))}/>:null}
    <Modal visible={!!ask} transparent animationType="fade" onRequestClose={()=>setAsk(null)}><View style={s.ov}><View style={s.dlg}>
      <Text style={s.pt}>{ask&&ask.title}</Text>
      <TextInput style={[s.input,ask&&ask.multi?{height:120,textAlignVertical:'top'}:null]} multiline={!!(ask&&ask.multi)} value={txt} onChangeText={setTxt} autoFocus placeholderTextColor={MU}/>
      <View style={{flexDirection:'row',justifyContent:'flex-end'}}><Chip t="Cancelar" f={()=>setAsk(null)}/><Chip t="OK" on f={()=>{const a=ask;setAsk(null);if(a)a.onOk(txt.trim());}}/></View></View></View></Modal>
    <Modal visible={!!pk} transparent animationType="fade" onRequestClose={()=>setPk(null)}><View style={s.ov}><View style={s.dlg}>
      <Text style={s.pt}>Escolha a lista</Text>
      <ScrollView style={{maxHeight:300}}>{store.folders.map(f=><T key={f.id} style={{paddingVertical:12}} onPress={()=>{const p=pk;setPk(null);p.cb(f.id);}}><Text style={{color:'#fff'}}>{f.priv?'🔒 ':'📁 '}{f.name}</Text></T>)}</ScrollView>
      <View style={{flexDirection:'row',justifyContent:'flex-end'}}><Chip t="Nova lista" f={()=>{const p=pk;setPk(null);S.ask({title:'Nome da lista',init:'',onOk:v=>{if(v){const id='f'+Date.now();fl(f=>f.concat([{id,name:v,ids:[]}]));p.cb(id);}}});}}/><Chip t="Fechar" on f={()=>setPk(null)}/></View></View></View></Modal>
    {splash?<Splash onEnd={()=>setSplash(false)}/>:null}
    {toast?<Animated.View style={[s.toast,{opacity:tv,transform:[{scale:tv.interpolate({inputRange:[0,1],outputRange:[0.6,1]})}]}]}><Text style={{fontSize:34}}>{toast.i}</Text><View style={{marginLeft:12}}><Text style={s.ps}>Conquista desbloqueada!</Text><Text style={s.pt}>{toast.n}</Text></View></Animated.View>:null}
  </View>);
}

const s=StyleSheet.create({
  ph:{...StyleSheet.absoluteFillObject,padding:8,justifyContent:'space-between'},phT:{color:'#fff',fontFamily:BB,letterSpacing:0.5,textShadowColor:'#000',textShadowRadius:6},
  badge:{position:'absolute',top:6,left:6,width:10,height:10,borderRadius:5,borderWidth:1,borderColor:'#000'},heart:{position:'absolute',bottom:8,left:7,color:R,fontSize:16},
  pb:{position:'absolute',bottom:0,left:0,right:0,height:3,backgroundColor:'#ffffff33'},pt:{color:'#fff',fontWeight:'600',marginTop:4},ps:{color:MU,fontSize:12},
  h2:{color:'#fff',fontFamily:BB,fontSize:27,letterSpacing:1},
  big:{color:'#fff',fontFamily:BB,fontSize:34,letterSpacing:1.2},logo:{alignSelf:'flex-start',backgroundColor:R,color:'#fff',fontFamily:BB,letterSpacing:1.5,paddingHorizontal:10,paddingVertical:1,borderRadius:3,fontSize:16,marginBottom:10,overflow:'hidden'},
  btn:{backgroundColor:R,paddingHorizontal:16,paddingVertical:10,borderRadius:10,marginRight:10},btnT:{color:'#fff',fontWeight:'700'},
  chip:{paddingHorizontal:15,paddingVertical:8,borderRadius:30,borderWidth:1,borderColor:'#2a2a2a',backgroundColor:C1,marginRight:8,marginVertical:5},
  input:{backgroundColor:C1,color:'#fff',borderRadius:12,padding:12,borderWidth:1,borderColor:'#262626',marginVertical:6},
  err:{color:'#ff8a8a',margin:16,textAlign:'center'},attr:{color:MU,fontSize:11,textAlign:'center',margin:20},
  card:{flexDirection:'row',alignItems:'center',backgroundColor:C1,borderRadius:14,padding:12,marginTop:10,borderWidth:1,borderColor:'#222'},
  card2:{backgroundColor:C1,borderRadius:12,padding:12,marginBottom:8},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between'},
  stat:{width:'31%',backgroundColor:C1,borderRadius:14,padding:12,marginBottom:10,borderWidth:1,borderColor:'#222'},
  nav:{position:'absolute',bottom:0,left:0,right:0,flexDirection:'row',backgroundColor:'#0a0a0af0',paddingTop:8,paddingBottom:16,paddingHorizontal:10,borderTopWidth:1,borderTopColor:'#1f1f1f'},
  back:{position:'absolute',top:34,left:14,backgroundColor:'#000a',paddingHorizontal:12,paddingVertical:6,borderRadius:16},
  avatar:{width:72,height:72,borderRadius:36,backgroundColor:R,alignItems:'center',justifyContent:'center',overflow:'hidden'},
  tagR:{backgroundColor:R,alignSelf:'flex-start',paddingHorizontal:6,borderRadius:2},tagRT:{color:'#fff',fontFamily:BB,fontSize:11,letterSpacing:1},
  ck:{position:'absolute',top:7,right:7,width:28,height:28,borderRadius:14,backgroundColor:'#000a',borderWidth:1.5,borderColor:'#ffffff80',alignItems:'center',justifyContent:'center',zIndex:3},ckOn:{backgroundColor:R,borderColor:R},
  logoTag:{alignSelf:'flex-start',backgroundColor:R,paddingHorizontal:10,paddingVertical:1,borderRadius:3,marginBottom:12},logoTagT:{color:'#fff',fontFamily:BB,fontSize:16,letterSpacing:1.5},
  heroT:{color:'#fff',fontFamily:BB,fontSize:62,lineHeight:58,letterSpacing:1},pct:{color:'#fff',fontFamily:BB,fontSize:58,lineHeight:60},pctS:{color:R,fontFamily:BB,fontSize:28,marginLeft:2},
  bar:{height:8,borderRadius:8,backgroundColor:'#ffffff1f',overflow:'hidden',marginVertical:8},
  stat3:{flex:1,backgroundColor:C1,borderRadius:14,padding:14,borderWidth:1,borderColor:'#222',marginRight:10},statN:{color:'#fff',fontFamily:BB,fontSize:32,letterSpacing:1},
  ib:{padding:8,marginLeft:4},ai:{width:50,height:50,borderRadius:25,backgroundColor:'#242424',alignItems:'center',justifyContent:'center'},aiOn:{backgroundColor:R},
  lcard:{height:150,borderRadius:16,padding:14,borderWidth:1,borderColor:'#2a2a2a'},lcN:{color:'#fff',fontFamily:BB,fontSize:42,letterSpacing:1.5},
  newL:{marginHorizontal:16,marginTop:12,paddingVertical:14,borderRadius:14,borderWidth:1.5,borderStyle:'dashed',borderColor:'#555',alignItems:'center'},
  crow:{flexDirection:'row',alignItems:'center',backgroundColor:C1,borderRadius:14,padding:10,marginHorizontal:16,marginBottom:10,borderWidth:1,borderColor:'#1f1f1f'},
  crowN:{color:MU,fontFamily:BB,fontSize:26,textAlign:'center',marginTop:20},
  tagG:{borderWidth:1,borderColor:'#444',borderRadius:20,paddingHorizontal:7,paddingVertical:1,marginRight:8},tagGT:{color:'#ccc',fontSize:10,fontWeight:'700',letterSpacing:0.6},
  rank:{fontFamily:BB,fontSize:108,color:BG,textShadowColor:'#bbb',textShadowRadius:4,textShadowOffset:{width:0,height:0},marginRight:-14,marginBottom:-6,zIndex:1},
  wt:{position:'absolute',left:10,right:10,bottom:12,color:'#fff',fontWeight:'700'},
  logoT:{color:'#fff',fontFamily:BB,fontSize:26,letterSpacing:1.5},
  btnW:{backgroundColor:'#fff',paddingHorizontal:22,paddingVertical:10,borderRadius:8,marginRight:10,alignItems:'center'},btnWT:{color:'#000',fontWeight:'800',fontSize:15},
  toast:{position:'absolute',top:60,left:20,right:20,flexDirection:'row',alignItems:'center',backgroundColor:C2,borderColor:R,borderWidth:1,borderRadius:16,padding:14,zIndex:99,elevation:20},
  hcard:{marginHorizontal:16,marginTop:10,backgroundColor:C1,borderRadius:18,padding:16,borderWidth:1,borderColor:'#262626'},hnx:{color:'#ffb020',fontSize:14,fontWeight:'700',marginTop:10},
  crow2:{flexDirection:'row',alignItems:'center',backgroundColor:C1,borderRadius:18,padding:12,marginHorizontal:16,marginBottom:12,borderWidth:1,borderColor:'#222'},crowNx:{borderColor:R,backgroundColor:'#1c1011'},
  cpost:{width:84,height:126,borderRadius:10,backgroundColor:C2,overflow:'hidden'},ctitle:{color:'#fff',fontSize:17,fontWeight:'700',lineHeight:22},cov:{color:'#8a8a8a',fontSize:12,lineHeight:17,marginTop:6},
  tagNx:{backgroundColor:R,borderRadius:20,paddingHorizontal:9,paddingVertical:2,marginRight:8},tagNxT:{color:'#fff',fontSize:11,fontWeight:'800',letterSpacing:0.8},
  yh:{flexDirection:'row',alignItems:'center',marginHorizontal:16,marginTop:14,marginBottom:10},yhT:{color:'#fff',fontFamily:BB,fontSize:34,letterSpacing:1.5,marginRight:12},yhL:{flex:1,height:1,backgroundColor:'#2a2a2a'},
  scard:{backgroundColor:C1,borderRadius:18,padding:14,marginBottom:14,borderWidth:1,borderColor:'#222'},stT:{color:'#fff',fontFamily:BB,fontSize:28,letterSpacing:1},
  sBtn:{paddingHorizontal:14,paddingVertical:9,borderRadius:22,borderWidth:1,borderColor:R,backgroundColor:R,marginLeft:8},sBtnT:{color:'#fff',fontWeight:'800',fontSize:13},chev:{color:MU,fontSize:20,marginLeft:10},
  erow:{flexDirection:'row',alignItems:'center',backgroundColor:C2,borderRadius:14,padding:10,marginBottom:10,borderWidth:1,borderColor:'#262626'},erowNx:{borderColor:R,backgroundColor:'#1c1011'},
  ethumb:{width:104,height:64,borderRadius:8,backgroundColor:'#2a2a2a',overflow:'hidden'},enum:{position:'absolute',left:4,bottom:4,backgroundColor:'#000c',borderRadius:6,paddingHorizontal:7,paddingVertical:1},enumT:{color:'#fff',fontFamily:BB,fontSize:16},
  etitle:{color:'#fff',fontSize:15,fontWeight:'700',lineHeight:20},ecb:{width:34,height:34,borderRadius:17,borderWidth:2,borderColor:'#ffffff66',alignItems:'center',justifyContent:'center'},
  ov:{flex:1,backgroundColor:'#000c',justifyContent:'center',padding:24},dlg:{backgroundColor:C1,borderRadius:16,padding:16,borderWidth:1,borderColor:'#2a2a2a'}
});
