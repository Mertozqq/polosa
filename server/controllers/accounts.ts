import type { Express } from 'express'
import { internal } from '../common.js'
import type { accountModel } from '../models/accounts.js'

export function accountRoutes(app:Express,model:Awaited<ReturnType<typeof accountModel>>) {
  app.use(internal)
  app.post(['/register','/login'],async(req,res)=>{
    res.json(await model.authenticate(req.body?.email,req.body?.password,req.path==='/register'))
  })
  app.post('/check',async(req,res)=>res.json(await model.owner(req.body?.token)))
  app.post('/logout',async(req,res)=>{await model.logout(req.body?.token);res.json(true)})
}

