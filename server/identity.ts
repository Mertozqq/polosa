import { MongoClient } from 'mongodb'
import { requireEnv,serve } from './common.js'
import { accountModel } from './models/accounts.js'
import { accountRoutes } from './controllers/accounts.js'
const db=(await new MongoClient(requireEnv('MONGO_URI')).connect()).db('polosa_identity')
const server=serve(process.env.IDENTITY_PORT||4381)
accountRoutes(server.app,await accountModel(db))
server.listen()
