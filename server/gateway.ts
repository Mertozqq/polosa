import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { buildSchema } from 'graphql'
import { serve } from './common.js'
import { gatewayRoutes } from './controllers/gateway.js'
const schema=buildSchema(await readFile(new URL('../../schema.graphql',import.meta.url),'utf8'))
const web=fileURLToPath(new URL('../web/',import.meta.url))
const server=serve(process.env.PORT||4380)
gatewayRoutes(server.app,schema,web)
server.listen()
