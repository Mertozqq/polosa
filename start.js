import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createConnection } from 'node:net'
import { createInterface } from 'node:readline'
import { MongoClient } from 'mongodb'
import { setTimeout as pause } from 'node:timers/promises'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const dir = resolve(process.env.LOCAL_DIR || '.local')
await mkdir(dir,{recursive:true})
const env = {...process.env,BIND:'127.0.0.1',SERVICE_KEY:randomBytes(32).toString('hex')}
env.ALLOW_DEMO ??= '1'
if (!env.CHANNEL_KEY) {
  const path = resolve(dir,'channel-key.txt')
  try { await writeFile(path,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600}) }
  catch (err) { if (err.code !== 'EEXIST') throw err }
  env.CHANNEL_KEY = (await readFile(path,'utf8')).trim()
}
const children = []
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exitCode = code
}
function run(name,bin,args,stdio = 'inherit') {
  const child = spawn(bin,args,{env,stdio,windowsHide:true})
  children.push(child)
  child.on('error',err=>{console.error(`${name}: ${err.message}`);stop(1)})
  child.on('exit',(code,signal)=>{
    if (stopping) return
    console.error(`${name} завершился (${signal ?? code})`)
    stop(1)
  })
  return child
}
function checkPort(name,port) {
  return new Promise((done,reject)=>{
    const socket = createConnection({host:'127.0.0.1',port:Number(port),signal:AbortSignal.timeout(1000)})
    socket.once('connect',()=>{
      socket.destroy()
      reject(new Error(`${name}: порт ${port} уже занят. Если студия уже запущена, откройте её в браузере или остановите предыдущий запуск через Ctrl+C.`))
    })
    socket.once('error',err=>err.code==='ECONNREFUSED' ? done() : reject(err))
  })
}
async function waitForHealth(name,port) {
  const url = `http://127.0.0.1:${port}/health`
  for (let i=0;i<100 && !stopping;i++) {
    if (await fetch(url,{signal:AbortSignal.timeout(1000)}).then(r=>r.ok).catch(()=>false)) return
    await pause(100)
  }
  if (!stopping) throw new Error(`${name} не ответил на ${url}`)
}
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>stop(0))
try {
  const gatewayPort = env.PORT || 4380
  const identityPort = env.IDENTITY_PORT || 4381
  const contentPort = env.CONTENT_PORT || 4382
  await checkPort('Шлюз',gatewayPort)
  await checkPort('Identity',identityPort)
  await checkPort('Content',contentPort)
  if (!env.MONGO_URI) {
    const port = process.env.LOCAL_MONGO_PORT || '27381'
    await checkPort('MongoDB',port)
    env.MONGO_URI = 'mongodb://127.0.0.1:'+port
    const data = resolve(dir,'db')
    await mkdir(data,{recursive:true})
    const mongo = run('MongoDB','mongod',['--dbpath',data,'--port',port,'--bind_ip','127.0.0.1'],['ignore','pipe','inherit'])
    createInterface({input:mongo.stdout}).on('line',line=>{
      if (env.MONGO_VERBOSE === '1' || !/"s"\s*:\s*"(I|D[1-5]?)"/.test(line)) console.log(line)
    })
  }
  const db = new MongoClient(env.MONGO_URI,{serverSelectionTimeoutMS:10000})
  try { await db.connect() } finally { await db.close() }
  if (!stopping) {
    run('Identity',process.execPath,['dist/server/identity.js'])
    run('Content',process.execPath,['dist/server/content.js'])
    await Promise.all([waitForHealth('Identity',identityPort),waitForHealth('Content',contentPort)])
  }
  if (!stopping) {
    env.IDENTITY_URL = 'http://127.0.0.1:'+identityPort
    env.CONTENT_URL = 'http://127.0.0.1:'+contentPort
    run('Шлюз',process.execPath,['dist/server/gateway.js'])
    await waitForHealth('Шлюз',gatewayPort)
    if (!stopping) console.log('Полоса — http://127.0.0.1:'+gatewayPort)
  }
} catch (err) {
  if (!stopping) { console.error(err.message);stop(1) }
}
