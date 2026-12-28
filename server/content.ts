import { MongoClient } from 'mongodb'
import { requireEnv,serve } from './common.js'
import { workspaceModel } from './models/workspace.js'
import { publication } from './services/publication.js'
import { workspaceRoutes } from './controllers/workspace.js'
const db=(await new MongoClient(requireEnv('MONGO_URI')).connect()).db('polosa_content')
const model=await workspaceModel(db)
const publisher=publication(model)
const server=serve(process.env.CONTENT_PORT||4382)
workspaceRoutes(server.app,model,publisher)
server.listen()
async function processQueue(){
  try{
    await model.recover()
    for(let job=await model.claim();job;job=await model.claim())await publisher.deliver(job)
  }catch(e){console.error('Ошибка очереди:',(e as Error).message)}
  finally{setTimeout(processQueue,2000)}
}
void processQueue()
