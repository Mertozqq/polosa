import express, { type Request, type Response, type NextFunction } from 'express'
export function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), {status})
}
export function serve(port: string | number) {
  const app = express()
  app.disable('x-powered-by')
  app.use((_req,res,next)=>{
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    next()
  })
  app.get('/health',(_req,res)=>res.json({ok:true}))
  app.use(express.json({limit:256000}))
  return {app, listen() {
    app.use((_req,res)=>res.status(404).json({error:'Нет маршрута'}))
    app.use((fault: Error & {status?:number}, _req: Request,res: Response,_next: NextFunction)=>{
      const status=fault.status ?? 500
      if(status===500) console.error(fault.message)
      res.status(status).json({error:status===500?'Ошибка сервиса':fault.message})
    })
    return app.listen(Number(port),process.env.BIND || '127.0.0.1')
  }}
}
export async function call<T=unknown>(base: string,path: string,values: object,timeout=5000): Promise<T> {
  const response = await fetch(base+'/'+path,{method:'POST',signal:AbortSignal.timeout(timeout),
    headers:{'content-type':'application/json','x-service-key':process.env.SERVICE_KEY ?? ''},body:JSON.stringify(values)})
  const data = await response.json()
  if (!response.ok) fail(data.error,response.status)
  return data
}
export function internal(req: Request,_res: Response,next: NextFunction) {
  if (!process.env.SERVICE_KEY || req.headers['x-service-key'] !== process.env.SERVICE_KEY) fail('Доступ закрыт',403)
  next()
}
export function requireEnv(name: string) {
  const value = process.env[name]
  if (!value) throw new Error('Задайте '+name)
  return value
}
