import {PUBLIC_CARD_ART} from './publicCardArt.js';
// One policy for existing public media. No uploads, resampling or image copies.
export const SHARED_ASSETS = Object.freeze({
  repository:'polgamero/polgamero.github.io',
  fallbackRevision:'906f0ffc7363639ec364c4804d539c8396b1578e',
  remoteExtensions:Object.freeze(['.png','.jpg','.jpeg','.webp','.gif','.mp3','.opus','.ogg','.wav','.mp4']),
  // These original images are required by the canonical cache refresh contract.
  localFiles:Object.freeze(['images/logros/soloWins_bronze.png','images/logros/soloWins_copper.png','images/logros/soloWins_diamond.png','images/logros/soloWins_gold.png','images/logros/soloWins_silver.png']),
  remotePrefixes:Object.freeze(['images/npcs/','images/truco/','images/logros/','images/evolutions/','sounds/music/']),
  remoteFiles:Object.freeze(['images/manual/manual2.webp','images/manual/manual3.webp','images/manual/manual5.webp']),
  cardArt:PUBLIC_CARD_ART
});

export function sharedAssetPath(value){
  if(typeof value!=='string')return null;
  const match=/^(?:\.\/|\/)?assets\/(.+)$/.exec(value);
  if(!match||/[\\%?#\u0000-\u001f\u007f]/.test(match[1])||match[1].split('/').some(p=>!p||p==='.'||p==='..'))return null;
  return match[1];
}
export function isSharedRemoteAsset(value){
  const path=sharedAssetPath(value);
  return !!path&&!SHARED_ASSETS.localFiles.includes(path)&&SHARED_ASSETS.remoteExtensions.some(ext=>path.toLowerCase().endsWith(ext))&&(Object.hasOwn(PUBLIC_CARD_ART.files,path)||SHARED_ASSETS.remoteFiles.includes(path)||SHARED_ASSETS.remotePrefixes.some(prefix=>path.startsWith(prefix)));
}
export function sharedAssetRemoteURL(value,revision=SHARED_ASSETS.fallbackRevision){
  const path=sharedAssetPath(value);
  if(!path||!isSharedRemoteAsset(value)||!/^[a-f0-9]{40}$/.test(revision))throw Error('INVALID_SHARED_ASSET_REFERENCE');
  const art=publicCardArtURL(value);if(art)return art;
  return `https://raw.githubusercontent.com/${SHARED_ASSETS.repository}/${revision}/argentinia/assets/`+path.split('/').map(encodeURIComponent).join('/');
}
export function sharedAssetURL(value,{hostname=globalThis.location?.hostname||'',revision=globalThis.document?.documentElement?.dataset?.sharedAssetRevision||SHARED_ASSETS.fallbackRevision}={}){
  const local=!hostname||['localhost','127.0.0.1','::1','[::1]'].includes(hostname);
  const preview=globalThis.document?.documentElement?.dataset?.publicArtPreview==='1'&&!!publicCardArtURL(value);
  if(!isSharedRemoteAsset(value)||(local&&!preview))return value;
  return sharedAssetRemoteURL(value,revision);
}

const encodeArtPath=value=>value.split('/').map(part=>encodeURIComponent(part).replace(/[!'()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase())).join('/');

export function publicCardArtURL(value,{provider=PUBLIC_CARD_ART.provider}={}){
  const path=sharedAssetPath(value),row=path&&Object.hasOwn(PUBLIC_CARD_ART.files,path)?PUBLIC_CARD_ART.files[path]:null;
  if(!row)return null;
  if(provider==='github-raw')return `https://raw.githubusercontent.com/${SHARED_ASSETS.repository}/${PUBLIC_CARD_ART.sourceCommit}/argentinia/assets/`+encodeArtPath(path);
  if(provider!=='r2')throw Error('INVALID_PUBLIC_ART_PROVIDER');
  const [directory,...name]=path.slice('images/'.length).split('/');
  return `${PUBLIC_CARD_ART.origin}/card-art/v1/${directory}/${row.sha256}/`+encodeArtPath(name.join('/'));
}

export function sharedAssetFallbackURL(value){
  if(typeof value!=='string'||!value.startsWith(PUBLIC_CARD_ART.origin+'/card-art/v1/'))return null;
  let url;try{url=new URL(value);}catch{return null;}
  if(url.origin!==PUBLIC_CARD_ART.origin||url.search||url.hash)return null;
  const match=/^\/card-art\/v1\/(cards|evolutions)\/([a-f0-9]{64})\/(.+)$/.exec(url.pathname);
  if(!match)return null;
  let name;try{name=decodeURIComponent(match[3]);}catch{return null;}
  const asset='./assets/images/'+match[1]+'/'+name,path=sharedAssetPath(asset);
  if(!path||!Object.hasOwn(PUBLIC_CARD_ART.files,path)||PUBLIC_CARD_ART.files[path].sha256!==match[2]||publicCardArtURL(asset,{provider:'r2'})!==value)return null;
  return publicCardArtURL(asset,{provider:'github-raw'});
}

export function bindSharedAssetFallback(image){
  if(!image||!sharedAssetFallbackURL(image.getAttribute('src')||image.src||''))return;
  image.addEventListener('error',()=>{
    const fallback=sharedAssetFallbackURL(image.getAttribute('src')||image.src||'');
    if(!fallback)return;
    image.crossOrigin='anonymous';image.style.display='';image.src=fallback;
  },{once:true});
}
