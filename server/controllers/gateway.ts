import express from 'express'
import { graphql,GraphQLError,type GraphQLSchema } from 'graphql'
import { call,fail } from '../common.js'

export function gatewayRoutes(app:express.Express,schema:GraphQLSchema,web:string){
  const identity=process.env.IDENTITY_URL||'http://127.0.0.1:4381'
  const content=process.env.CONTENT_URL||'http://127.0.0.1:4382'
  const cookie={httpOnly:true,sameSite:'strict' as const,secure:process.env.SECURE_COOKIE==='1',path:'/'}
  app.use((_req,res,next)=>{
    res.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    next()
  })
  app.use('/assets',express.static(web+'assets'))
  app.use('/fonts',express.static(web+'fonts'))
  app.get('/favicon.ico',(_req,res)=>res.sendFile(web+'favicon.ico'))
  app.get(['/','/studio'],(_req,res)=>res.sendFile(web+'index.html'))
  function tokenOf(header:string|undefined){
    return header?.match(/(?:^|; )polosa=([a-f0-9]{64})(?:;|$)/)?.[1]
  }
  const attempts=new Map<string,{count:number;expires:number}>()
  const authWindow=10*60000
  setInterval(()=>{for(const [id,value] of attempts)if(value.expires<=Date.now())attempts.delete(id)},authWindow).unref()
  app.post(['/register','/login'],async(req,res)=>{
    const id=req.ip??'local'
    const known=attempts.get(id)
    const next=known&&known.expires>Date.now()?known:{count:0,expires:Date.now()+authWindow}
    next.count++
    attempts.set(id,next)
    if(next.count>25)fail('Слишком много попыток входа. Повторите позже.',429)
    const value=await call<string>(identity,req.path.slice(1),{email:req.body?.email,password:req.body?.password})
    res.cookie('polosa',value,{...cookie,maxAge:8*3600000}).json({ok:true})
  })
  app.post('/logout',async(req,res)=>{
    await call(identity,'logout',{token:tokenOf(req.headers.cookie)})
    res.clearCookie('polosa',cookie).json({ok:true})
  })
  app.post('/upload/:id',express.raw({type:'video/mp4',limit:'20mb'}),async(req,res)=>{
    const owner=await call<string|null>(identity,'check',{token:tokenOf(req.headers.cookie)})
    if(!owner)fail('Войдите в рабочее пространство',401)
    if(!Buffer.isBuffer(req.body))fail('Нужен файл MP4')
    const response=await fetch(content+'/upload',{method:'POST',signal:AbortSignal.timeout(30000),headers:{
      'content-type':'video/mp4','x-service-key':process.env.SERVICE_KEY??'','x-owner':owner,'x-item':req.params.id,
      'x-file-name':req.get('x-file-name')??'video.mp4'
    },body:new Uint8Array(req.body)})
    const data=await response.json()
    if(!response.ok)fail(data.error,response.status)
    res.json(data)
  })
  app.post('/graphql',async(req,res)=>{
    const {query,operationName,variables}=req.body??{}
    if(typeof query!=='string'||query.length>16000)fail('Проверьте текст запроса')
    const token=tokenOf(req.headers.cookie)
    let owner:Promise<string|null>|undefined
    const me=()=>token?(owner??=call<string|null>(identity,'check',{token})):null
    const rootValue:Record<string,(args:object)=>unknown>={me,demoEnabled:()=>process.env.ALLOW_DEMO==='1'}
    for(const name of ['workspace','addTable','connect','create','save','schedule','cancel','editPublished','remove','metrics']){
      rootValue[name]=async args=>{
        const user=await me()
        if(!user)throw new GraphQLError('Войдите в рабочее пространство',{extensions:{code:'UNAUTHENTICATED'}})
        return call(content,name,{...args,owner:user},name==='connect'||name==='remove'||name==='editPublished'?155000:12000)
      }
    }
    res.json(await graphql({schema,source:query,operationName,variableValues:variables,rootValue}))
  })
  
}
