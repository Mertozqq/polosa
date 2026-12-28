import { fail } from '../common.js'
export function videoUrl(value:unknown) {
  if(typeof value!=='string'||value.length>2000)fail('Добавьте корректную ссылку')
  let url:URL
  try{url=new URL(value)}catch{fail('Добавьте корректную ссылку')}
  if(url.protocol!=='https:'||url.username||url.password)fail('Ссылка должна начинаться с https://')
  return url.toString()
}
export async function videoMetrics(source:string) {
  const url=new URL(source)
  const id=url.hostname==='youtu.be'?url.pathname.split('/')[1]:
    ['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)?
      url.searchParams.get('v')??(/^\/(shorts|live)\//.test(url.pathname)?url.pathname.split('/')[2]:null):null
  if(!id||!/^[\w-]{11}$/.test(id))return {state:'unsupported',source:null,views:null,likes:null,comments:null,checkedAt:null}
  const key=process.env.YOUTUBE_API_KEY
  if(!key)return {state:'key_required',source:'YouTube',views:null,likes:null,comments:null,checkedAt:null}
  const query=new URLSearchParams({part:'statistics',id,key})
  const response=await fetch('https://www.googleapis.com/youtube/v3/videos?'+query,{signal:AbortSignal.timeout(7000)}).catch(()=>null)
  if(!response?.ok)fail('YouTube не подтвердил статистику. Проверьте доступ API и повторите попытку.',502)
  const result=await response.json()
  const stats=result.items?.[0]?.statistics
  return {state:stats?'available':'unavailable',source:'YouTube',views:stats?.viewCount??null,likes:stats?.likeCount??null,comments:stats?.commentCount??null,checkedAt:new Date().toISOString()}
}

